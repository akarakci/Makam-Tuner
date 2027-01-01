// Turkish makam pitch theory: ahenk, perde düzeni, makam, çeşni, koma mapping.
// A JavaScript port of makam_tuner/theory.py from the Python app; same data file, same results.

const POWER = /^\s*([\d.]+(?:\/[\d.]+)?)\s*\^\s*\(?\s*(-?[\d.]+(?:\/[\d.]+)?)\s*\)?\s*$/;
const FRACTION = /^\s*(-?[\d.]+)\s*(?:\/\s*([\d.]+))?\s*$/;

function fraction(text) {
  const m = FRACTION.exec(text);
  if (!m) return NaN;
  return m[2] === undefined ? Number(m[1]) : Number(m[1]) / Number(m[2]);
}

/** A number (1.5), a fraction string ("3/2") or a power ("2^(9/53)"). Returns a float > 0. */
export function parseRatio(value, where = '') {
  let r = NaN;
  if (typeof value === 'number') r = value;
  else if (typeof value === 'string') {
    const m = POWER.exec(value);
    r = m ? fraction(m[1]) ** fraction(m[2]) : fraction(value);
  }
  if (!Number.isFinite(r)) throw new Error(`Invalid ratio ${JSON.stringify(value)} ${where}`);
  if (r <= 0) throw new Error(`Ratio must be positive: ${JSON.stringify(value)} ${where}`);
  return r;
}

// ---- Solfège spelling (Rast = Sol, 53 komas per octave, AEU accidentals) ----------------
export const NATURALS = { sol: 0, la: 9, si: 18, do: 22, re: 31, mi: 40, fa: 44 };
const ACCIDENTALS = [-8, -5, -4, -1, 0, 1, 4, 5, 8];
const SPELLING = {
  0: ['sol', 0], 4: ['sol', 4], 5: ['sol', 5], 8: ['la', -1], 9: ['la', 0],
  13: ['si', -5], 14: ['si', -4], 17: ['si', -1], 18: ['si', 0],
  21: ['do', -1], 22: ['do', 0], 26: ['do', 4], 27: ['re', -4], 30: ['re', -1], 31: ['re', 0],
  35: ['re', 4], 36: ['re', 5], 39: ['mi', -1], 40: ['mi', 0],
  44: ['fa', 0], 45: ['fa', 1], 48: ['fa', 4], 49: ['fa', 5], 52: ['sol', -1],
};
const LETTERS_EN = { c: 'do', d: 're', e: 'mi', f: 'fa', g: 'sol', a: 'la', b: 'si' };
const NOTA = /^\s*([A-Za-z]+)\s*([+-]\s*\d+)?\s*$/;

/** Explicit spelling such as "Si-4", "Fa+1", "Sol" (or "B-4", "F+1", "G"). */
export function parseNota(value, where = '') {
  if (value === undefined || value === null) return null;
  const m = NOTA.exec(String(value));
  let letter = m ? m[1].toLowerCase() : '';
  letter = LETTERS_EN[letter] || letter;
  if (!m || !(letter in NATURALS)) {
    throw new Error(`Invalid nota ${JSON.stringify(value)} ${where}: use e.g. "Si-4", "Fa+1" or "Sol"`);
  }
  return [letter, m[2] ? parseInt(m[2].replace(/\s/g, ''), 10) : 0];
}

const pyRound = x => {               // Python's round(): halves go to the even neighbour
  const f = Math.floor(x), d = x - f;
  if (Math.abs(d - 0.5) < 1e-12) return f % 2 === 0 ? f : f + 1;
  return Math.round(x);
};
const mod = (a, n) => ((a % n) + n) % n;

/** Solfège letter and accidental (in komas) for a position in komas from Rast. */
export function spell(koma, komasPerOctave = 53) {
  if (komasPerOctave !== 53) return null;
  const k = mod(pyRound(koma), 53);
  if (SPELLING[k]) return SPELLING[k];
  const options = [...Object.entries(NATURALS), ['sol', 53]].map(([letter, n]) => {
    const off = k - n;
    return [ACCIDENTALS.includes(off) ? 0 : 1, Math.abs(off), off > 0 ? 1 : 0, letter, off];
  });
  options.sort((a, b) => {
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0;
  });
  return [options[0][3], options[0][4]];
}

// ---- Data loading -------------------------------------------------------------------------
export const ALL_PERDES = 'Tüm perdeler';   // built-in "makam" made of every perde of the düzen

export const DEFAULT_SETTINGS = {
  ahenk: null, makam: null, diapason: 440, tolerance: 0.33, threshold_db: -50,
  hold_ms: 250, microphone: '', needle_tau: 0.12, needle_spring: 9,
  cesni: null, cesni_perde: null, octave_guard: 'normal', instrument: 'ney',
};

function parseKomas(raw, where) {
  const komas = new Map();
  for (const [k, v] of Object.entries(raw)) komas.set(parseInt(k, 10), parseRatio(v, where));
  komas.set(0, 1);
  const ks = [...komas.keys()].sort((a, b) => a - b);
  for (let i = 1; i < ks.length; i++) {
    if (komas.get(ks[i]) <= komas.get(ks[i - 1])) {
      throw new Error(`koma_positions must increase with koma index ${where}`);
    }
  }
  return komas;
}

/** Parse and validate makam_data.json (already decoded from JSON). */
export function loadData(raw) {
  const ahenks = new Map();
  for (const a of raw.ahenks) ahenks.set(a.name, parseRatio(a.ratio, `(ahenk ${a.name})`));
  if (!ahenks.size) throw new Error('No ahenks defined');

  const komaPositions = parseKomas(raw.koma_positions, '(koma_positions)');
  const kpo = parseInt(raw.komas_per_octave ?? 53, 10);
  const exactKoma = r => kpo * Math.log2(r);

  const duzenler = new Map();
  for (const [dname, plist] of Object.entries(raw.perde_duzenleri)) {
    const d = new Map(), taken = new Map();
    for (const p of plist) {
      const r = parseRatio(p.ratio, `(perde ${p.name} in ${dname})`);
      const exact = exactKoma(r);
      let k;
      if (p.koma !== undefined) {
        k = parseInt(p.koma, 10);
        if (Math.abs(k - exact) > 0.5) {
          throw new Error(`Perde ${p.name} in ${dname}: koma ${k} does not match its ratio ${p.ratio} (≈ ${exact.toFixed(2)} komas)`);
        }
      } else k = pyRound(exact);
      if (taken.has(k)) throw new Error(`Perdes "${taken.get(k)}" and "${p.name}" in ${dname} are both at koma ${k}`);
      taken.set(k, p.name);
      d.set(p.name, { name: p.name, ratio: r, koma: k, nota: parseNota(p.nota, `(perde ${p.name})`) });
    }
    duzenler.set(dname, d);
  }

  const makams = new Map();
  const firstDuzen = duzenler.keys().next().value;
  for (const m of raw.makams) {
    const dname = m.duzen || firstDuzen;
    if (!duzenler.has(dname)) throw new Error(`Makam ${m.name}: unknown perde düzeni "${dname}"`);
    const duzen = duzenler.get(dname);
    const perdes = [];
    for (const pname of m.perdes || []) {
      if (!duzen.has(pname)) throw new Error(`Makam ${m.name}: perde "${pname}" not in düzen "${dname}"`);
      perdes.push(duzen.get(pname));
    }
    for (const e of m.extra_perdes || []) {
      const r = parseRatio(e.ratio, `(extra perde ${e.name} in ${m.name})`);
      perdes.push({ name: e.name, ratio: r, koma: exactKoma(r), nota: parseNota(e.nota, `(extra perde ${e.name})`) });
    }
    if (!perdes.length) throw new Error(`Makam ${m.name} has no perdes`);
    const mk = m.koma_positions ? parseKomas(m.koma_positions, `(makam ${m.name})`) : null;
    const type = m.type ?? 'makam';
    if (type !== 'makam' && type !== 'dizi') throw new Error(`Makam ${m.name}: type must be "makam" or "dizi", got "${type}"`);
    if (m.name === ALL_PERDES) throw new Error(`"${ALL_PERDES}" is built in; please use another name for your makam`);
    if (m.donanim !== undefined && !Array.isArray(m.donanim)) {
      throw new Error(`Makam ${m.name}: donanim must be a list such as ["Si-1", "Fa+4"]`);
    }
    const donanim = m.donanim ? m.donanim.map(x => parseNota(x, `(donanim of ${m.name})`)) : null;
    makams.set(m.name, { name: m.name, duzen: dname, perdes, komaPositions: mk, type, nameEn: m.name_en || null, builtin: false, donanim });
  }
  // Built-in pitch set: every perde of the (first) perde düzeni
  makams.set(ALL_PERDES, { name: ALL_PERDES, duzen: firstDuzen, perdes: [...duzenler.get(firstDuzen).values()],
                           komaPositions: null, type: 'dizi', nameEn: 'All perdes', builtin: true, donanim: null });

  const cesniler = new Map();
  for (const c of raw.cesniler || []) {
    const steps = c.komas;
    if (!Array.isArray(steps) || !steps.length || !steps.every(s => Number.isInteger(s) && s > 0)) {
      throw new Error(`Çeşni "${c.name}": 'komas' must be a list of positive whole numbers`);
    }
    cesniler.set(c.name, { name: c.name, steps: [...steps] });
  }

  const allPerdes = new Set([...duzenler.values()].flatMap(d => [...d.keys()]));
  const rawDefaults = raw.defaults || {};
  const defaults = parseDefaults(rawDefaults, ahenks, makams, cesniler, allPerdes);
  const defaultDiapason = Number(rawDefaults.diapason ?? raw.default_diapason ?? 440);

  return {
    ahenks, duzenler, makams, komaPositions, cesniler, defaults, defaultDiapason,
    komasPerOctave: kpo,
    order: { ahenks: [...ahenks.keys()], makams: [ALL_PERDES, ...[...makams.keys()].filter(n => n !== ALL_PERDES)],
             cesniler: [...cesniler.keys()] },
  };
}

function parseDefaults(raw, ahenks, makams, cesniler, perdes) {
  const keys = Object.keys(raw).filter(k => !k.startsWith('_'));
  const unknown = keys.filter(k => !(k in DEFAULT_SETTINGS));
  if (unknown.length) {
    throw new Error(`Unknown key(s) in defaults: ${unknown.sort().join(', ')}. Allowed: ${Object.keys(DEFAULT_SETTINGS).join(', ')}`);
  }
  const d = { ...DEFAULT_SETTINGS };
  for (const k of keys) d[k] = raw[k];
  if (d.ahenk != null && !ahenks.has(d.ahenk)) throw new Error(`defaults.ahenk "${d.ahenk}" is not one of the ahenks`);
  if (d.makam != null && d.makam !== '' && !makams.has(d.makam)) throw new Error(`defaults.makam "${d.makam}" is not one of the makams`);
  if (d.cesni && !cesniler.has(d.cesni)) throw new Error(`defaults.cesni "${d.cesni}" is not one of the çeşniler`);
  if (d.cesni_perde && !perdes.has(d.cesni_perde)) throw new Error(`defaults.cesni_perde "${d.cesni_perde}" is not a perde of the perde düzeni`);
  if (d.instrument !== 'ney' && d.instrument !== 'strings') {
    throw new Error(`defaults.instrument must be "ney" or "strings", got ${JSON.stringify(d.instrument)}`);
  }
  if (d.octave_guard !== 'normal' && d.octave_guard !== 'strict') {
    throw new Error(`defaults.octave_guard must be "normal" or "strict", got ${JSON.stringify(d.octave_guard)}`);
  }
  for (const k of ['diapason', 'tolerance', 'threshold_db', 'hold_ms', 'needle_tau', 'needle_spring']) {
    const v = Number(d[k]);
    if (!Number.isFinite(v)) throw new Error(`defaults.${k} must be a number, got ${JSON.stringify(d[k])}`);
    d[k] = v;
  }
  return d;
}

// ---- Tuner ----------------------------------------------------------------------------------
/**
 * Maps a detected frequency onto the nearest perde of the active pitch set.
 * Two modes, never both at once: makam mode (the makam's perdes) and çeşni mode
 * (only the perdes of a çeşni built on a chosen perde).
 */
export class Tuner {
  constructor(data) {
    this.data = data;
    const d = data.defaults;
    this.ahenk = d.ahenk || data.order.ahenks[0];
    this.diapason = data.defaultDiapason;
    this.tolerance = Number(d.tolerance ?? 0.33);
    this.notice = null;
    this.makam = null;
    // Without a default, start with the first makam/dizi of the data file (not the built-in set)
    this.lastMakam = d.makam || data.order.makams.find(n => !data.makams.get(n).builtin) || ALL_PERDES;
    this.duzen = data.makams.get(this.lastMakam).duzen;
    this.cesni = null;
    this.cesniPerde = null;
    if (d.cesni && d.cesni_perde && this.cesniPerdeOptions(d.cesni).includes(d.cesni_perde)) {
      this.cesni = d.cesni; this.cesniPerde = d.cesni_perde;
    } else if (d.makam !== '') {
      this.makam = this.lastMakam;
    }
    this.rebuild();
  }

  /** Change settings. undefined = leave unchanged; "" = set to none. Throws on invalid input. */
  configure({ ahenk, makam, diapason, tolerance, cesni, cesniPerde } = {}) {
    const saved = [this.ahenk, this.makam, this.diapason, this.tolerance,
      this.cesni, this.cesniPerde, this.duzen, this.lastMakam];
    this.notice = null;
    try {
      this._configure(ahenk, makam, diapason, tolerance, cesni, cesniPerde);
      this.rebuild();
    } catch (e) {
      [this.ahenk, this.makam, this.diapason, this.tolerance,
        this.cesni, this.cesniPerde, this.duzen, this.lastMakam] = saved;
      this.rebuild();
      throw e;
    }
  }

  _configure(ahenk, makam, diapason, tolerance, cesni, cesniPerde) {
    if (ahenk !== undefined && ahenk !== null) {
      if (!this.data.ahenks.has(ahenk)) throw new Error(`Unknown ahenk "${ahenk}"`);
      this.ahenk = ahenk;
    }
    if (diapason !== undefined && diapason !== null) {
      diapason = Number(diapason);
      if (!(diapason >= 300 && diapason <= 600)) throw new Error('Diapason must be between 300 and 600 Hz');
      this.diapason = diapason;
    }
    if (tolerance !== undefined && tolerance !== null) {
      this.tolerance = Math.max(0.05, Math.min(3, Number(tolerance)));
    }
    if (makam !== undefined && makam !== null) {
      if (makam) {
        if (!this.data.makams.has(makam)) throw new Error(`Unknown makam "${makam}"`);
        this.makam = this.lastMakam = makam;             // makam mode: çeşni becomes none
        this.duzen = this.data.makams.get(makam).duzen;
        this.cesni = this.cesniPerde = null;
      } else {
        this.makam = null;
      }
      return;
    }
    if (cesni !== undefined && cesni !== null) {
      if (cesni && !this.data.cesniler.has(cesni)) throw new Error(`Unknown çeşni "${cesni}"`);
      this.cesni = cesni || null;
      if (this.cesni) {
        this.makam = null;                                 // çeşni mode: makam becomes none
        if (this.cesniPerde && !this.cesniPerdeOptions(this.cesni).includes(this.cesniPerde)) {
          this.notice = `${this.cesni} does not fit on ${this.cesniPerde}; choose a çeşni perdesi.`;
          this.cesniPerde = null;
        }
      } else {
        this.cesniPerde = null;                            // çeşni off: back to the last makam
        this.makam = this.lastMakam;
      }
    }
    if (cesniPerde !== undefined && cesniPerde !== null) {
      if (cesniPerde && this.cesni && !this.cesniPerdeOptions(this.cesni).includes(cesniPerde)) {
        throw new Error(this._walkError(this.cesni, cesniPerde));
      }
      this.cesniPerde = cesniPerde || null;
    }
  }

  // Perdes of `cesni` built on `perde`, or the first missing koma position.
  _walk(cesni, perde) {
    const duzen = this.data.duzenler.get(this.duzen);
    const byKoma = new Map([...duzen.values()].map(p => [Math.trunc(p.koma), p]));
    const start = duzen.get(perde);
    const out = [start];
    let pos = Math.trunc(start.koma);
    for (const step of this.data.cesniler.get(cesni).steps) {
      pos += step;
      if (!byKoma.has(pos)) return pos;
      out.push(byKoma.get(pos));
    }
    return out;
  }

  _walkError(cesni, perde) {
    const duzen = this.data.duzenler.get(this.duzen);
    if (!duzen.has(perde)) return `Perde "${perde}" is not in the perde düzeni "${this.duzen}"`;
    const pos = this._walk(cesni, perde);
    const byKoma = new Map([...duzen.values()].map(p => [Math.trunc(p.koma), p.name]));
    const ks = [...byKoma.keys()];
    const below = ks.filter(k => k < pos).reduce((a, b) => Math.max(a, b), -Infinity);
    const above = ks.filter(k => k > pos).reduce((a, b) => Math.min(a, b), Infinity);
    const near = [below, above].filter(Number.isFinite).map(k => `${byKoma.get(k)} (${k})`).join(', ');
    return `${cesni} on ${perde}: the perde düzeni has no perde at koma ${pos}` + (near ? ` (nearest: ${near})` : '');
  }

  /** Perdes of the düzen on which `cesni` can be built. */
  cesniPerdeOptions(cesni) {
    cesni = cesni || this.cesni;
    const duzen = this.data.duzenler.get(this.duzen);
    if (!cesni) return [...duzen.keys()];
    return [...duzen.keys()].filter(n => Array.isArray(this._walk(cesni, n)));
  }

  get mode() {
    if (this.makam) return 'makam';
    if (this.cesni && this.cesniPerde) return 'cesni';
    return 'none';
  }

  rebuild() {
    this.baseFreq = this.diapason * this.data.ahenks.get(this.ahenk);
    let perdes = [], komas = null;
    if (this.mode === 'makam') {
      const m = this.data.makams.get(this.makam);
      perdes = [...m.perdes];
      komas = m.komaPositions;
    } else if (this.mode === 'cesni') {
      const res = this._walk(this.cesni, this.cesniPerde);
      if (!Array.isArray(res)) throw new Error(this._walkError(this.cesni, this.cesniPerde));
      perdes = res;
    }
    this.notas = new Map(perdes.map(p => [p.name, p.nota || spell(p.koma, this.data.komasPerOctave)]));
    this.komas = new Map(perdes.map(p => [p.name, p.koma]));   // komas from Rast, for notation
    this.candidates = perdes.map(p => [p.name, this.baseFreq * p.ratio]).sort((a, b) => a[1] - b[1]);
    komas = komas || this.data.komaPositions;
    this.komaIdx = [...komas.keys()].sort((a, b) => a - b);
    this.komaLog = this.komaIdx.map(k => Math.log2(komas.get(k)));
    this.komaRange = [this.komaIdx[0], this.komaIdx[this.komaIdx.length - 1]];
  }

  /** Piecewise-linear (in log frequency) mapping of a ratio to koma units. */
  ratioToKoma(ratio) {
    const lr = Math.log2(ratio), xs = this.komaLog, ks = this.komaIdx;
    let i;
    if (lr <= xs[0]) i = 0;
    else if (lr >= xs[xs.length - 1]) i = xs.length - 2;
    else { i = 0; while (!(xs[i] <= lr && lr <= xs[i + 1])) i++; }
    return ks[i] + (lr - xs[i]) * (ks[i + 1] - ks[i]) / (xs[i + 1] - xs[i]);
  }

  analyze(freq) {
    const c = this.candidates;
    if (!c.length) return { voiced: false, freq, no_perdes: true };
    const lo = c[0][1] * 2 ** this.komaLog[0];
    const hi = c[c.length - 1][1] * 2 ** this.komaLog[this.komaLog.length - 1];
    let best = null;
    c.forEach(([, f], idx) => {
      let dist = Math.log2(freq / f);
      const octave = (lo <= freq && freq <= hi) ? 0 : pyRound(dist);
      dist -= octave;
      if (best === null || Math.abs(dist) < Math.abs(best[0]) - 1e-9 ||
          (Math.abs(Math.abs(dist) - Math.abs(best[0])) <= 1e-9 && Math.abs(octave) < Math.abs(best[2]))) {
        best = [dist, idx, octave];
      }
    });
    return this.measure(freq, best[1], best[2]);
  }

  /** Deviation of freq from a specific perde (candidate index + octave shift). */
  measure(freq, idx, octave) {
    const c = this.candidates;
    const [name, ref] = c[idx];
    const refOct = ref * 2 ** octave;
    const koma = this.ratioToKoma(freq / refOct);
    const [kmin, kmax] = this.komaRange;
    const n = this.notas.get(name);
    return {
      voiced: true, freq, perde: name, idx, pos: idx + octave * c.length,
      perde_freq: refOct, octave, koma, cents: 1200 * Math.log2(freq / refOct),
      in_tune: Math.abs(koma) <= this.tolerance, over_range: koma < kmin || koma > kmax,
      prev: idx > 0 ? c[idx - 1][0] : null,
      next: idx + 1 < c.length ? c[idx + 1][0] : null,
      nota: n ? { letter: n[0], acc: n[1] } : null,
    };
  }
}

/** Keeps the displayed perde steady until a new one has been held for `hold` seconds. */
export class PerdeStabilizer {
  constructor(hold = 0.25) { this.hold = hold; this.reset(); }
  reset() { this.shown = null; this.pending = null; this.since = 0; }
  update(tuner, freq, now) {
    const nearest = tuner.analyze(freq);
    if (!('idx' in nearest)) return nearest;
    const key = `${nearest.idx}:${nearest.octave}`;
    if (this.shown === null || key === this.shown) {
      this.shown = key; this.pending = null;
      return nearest;
    }
    if (key !== this.pending) { this.pending = key; this.since = now; }
    if (now - this.since >= this.hold) {
      this.shown = key; this.pending = null;
      return nearest;
    }
    const [idx, oct] = this.shown.split(':').map(Number);
    return tuner.measure(freq, idx, oct);
  }
}
