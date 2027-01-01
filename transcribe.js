// Live transcription into Turkish makam notation (Nota page).
// A JavaScript port of makam_tuner/transcribe.py from the Python app; same rules, same results.
//
//   pitch readings (every ~22 ms) -> Segmenter -> notes (start, end, perde)
//   notes + usul + tempo           -> quantize / quantizeFlex / freeLayout + layout -> measures
//   measures                       -> the staff on nota.html, or MusicXML (MuseScore, Finale…)
//
// Notation follows the Arel-Ezgi-Uzdilek convention: Rast is written as G4 (Sol) whatever the
// ahenk; accidentals are koma (1), bakiye (4), küçük mücenneb (5) and büyük mücenneb (8).

import { NATURALS } from './theory.js';

export const STEP_EN = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
const OCT_BASE = { sol: 4, la: 4, si: 4, do: 5, re: 5, mi: 5, fa: 5 };      // Rast = G4
const AEU_SIZES = [-8, -5, -4, -1, 1, 4, 5, 8];
export const FRAME_DT = 1 / 45;                                             // one analysis step

/** Python's round(): halves go to the even neighbour (keeps results identical to the app). */
export const pyRound = x => {
  const f = Math.floor(x), d = x - f;
  if (Math.abs(d - 0.5) < 1e-12) return f % 2 === 0 ? f : f + 1;
  return Math.round(x);
};
const mod = (a, n) => ((a % n) + n) % n;
const round2 = x => Math.round(x * 100) / 100;
const median = xs => {
  const s = [...xs].sort((a, b) => a - b), n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};

/** Written pitch of a perde: step (C–B), octave and accidental in komas. */
export function staffPitch(komaAbs, nota) {
  const [letter, acc] = nota;
  const n = pyRound((komaAbs - acc - NATURALS[letter]) / 53);
  return { step: STEP_EN[letter], octave: OCT_BASE[letter] + n, acc };
}

// ---- usuller -------------------------------------------------------------------------------
// beats/unit = time signature; groups = how the measure divides (in units), used for beaming,
// for splitting notes that cross a group and for the flexible tempo's preferred positions.
export const DEFAULT_USULLER = [
  { name: 'Nim Sofyan', beats: 2, unit: 4, groups: [1, 1] },
  { name: 'Sofyan', beats: 4, unit: 4, groups: [1, 1, 1, 1] },
  { name: 'Semai', beats: 3, unit: 4, groups: [1, 1, 1] },
  { name: 'Türk Aksağı', beats: 5, unit: 8, groups: [2, 3] },
  { name: 'Yürük Semai', beats: 6, unit: 8, groups: [3, 3] },
  { name: 'Devr-i Hindi', beats: 7, unit: 8, groups: [3, 2, 2] },
  { name: 'Düyek', beats: 8, unit: 8, groups: [2, 2, 2, 2] },
  { name: 'Aksak', beats: 9, unit: 8, groups: [2, 2, 2, 3] },
  { name: 'Aksak Semai', beats: 10, unit: 8, groups: [3, 2, 2, 3] },
  { name: 'Curcuna', beats: 10, unit: 16, groups: [3, 2, 2, 3] },
];
export const FREE = 'Serbest (taksim)';
const FREE_USUL = { name: FREE, beats: 0, unit: 8, groups: [], free: true };

/** Usuller from the data file's optional "usuller" list, else the built-in ones. */
export function loadUsuller(rawData) {
  const raw = rawData && rawData.usuller;
  if (!raw || !raw.length) return DEFAULT_USULLER.map(u => ({ ...u, groups: [...u.groups] }));
  return raw.map(u => {
    const { name, beats, unit } = u;
    const groups = u.groups || Array(beats || 0).fill(1);
    if (!name || !Number.isInteger(beats) || ![2, 4, 8, 16].includes(unit)) {
      throw new Error(`Usul ${JSON.stringify(name)}: needs a name, whole-number beats and unit 2, 4, 8 or 16`);
    }
    if (groups.reduce((a, b) => a + b, 0) !== beats || !groups.every(g => Number.isInteger(g) && g > 0)) {
      throw new Error(`Usul ${name}: groups ${JSON.stringify(groups)} must be whole numbers adding up to ${beats}`);
    }
    return { name, beats, unit, groups: [...groups] };
  });
}

// ---- segmentation -----------------------------------------------------------------------------
export class Note {
  constructor(start, end, perde, koma, nota, devs = []) {
    Object.assign(this, { start, end, perde, koma, nota, devs: [...devs] });
    this.id = null;          // stable number once the note has ended (for editing)
    this.dur = null;         // edited written length, as a fraction of a whole note (null = automatic)
    this.deleted = false;    // removed by an edit
    this.edited = false;     // perde changed by an edit
  }
  get dev() { return this.devs.length ? median(this.devs) : 0; }
}

/**
 * Turns a stream of perde readings into notes.
 *  - A new perde must last `minNote` s to count; shorter excursions (glides, çarpma) are absorbed.
 *  - Silence longer than `gap` s ends a note.
 *  - A level dip of `splitDb` that recovers within 0.3 s on the same perde (tonguing) starts a new note.
 */
export class Segmenter {
  constructor(minNote = 0.07, gap = 0.06, splitDb = 9) {
    Object.assign(this, { minNote, gap, splitDb });
    this.reset();
  }
  reset() {
    this.notes = []; this.nextId = 0; this.cur = null; this.curKey = null; this.last = 0;
    this.cand = null; this.peak = -120; this.dip = null;
  }
  _close(end) {
    if (this.cur) { this.cur.end = Math.max(end, this.cur.start + FRAME_DT); this.cur.id = this.nextId++; this.notes.push(this.cur); }
    this.cur = this.curKey = null; this.dip = null;
  }
  _open(key, start, devs, koma, nota, level) {
    this.cur = new Note(start, start, key[0], koma, nota, devs);
    this.curKey = key; this.peak = level; this.dip = null;
  }
  /** reading = [perde, octave, deviation, koma, nota] or null. Returns true if a note ended. */
  feed(t, reading, level) {
    const nBefore = this.notes.length;
    if (!reading) {
      this.cand = null;
      if (this.cur && t - this.last >= this.gap) this._close(this.last + FRAME_DT);
      return this.notes.length !== nBefore;
    }
    const [perde, octave, dev, koma, nota] = reading;
    const key = [perde, octave], same = k => k && k[0] === key[0] && k[1] === key[1];
    if (this.cur && same(this.curKey)) {
      this.last = t; this.cur.devs.push(dev); this.cand = null;
      this._dip(t, level, koma, nota);
      return this.notes.length !== nBefore;
    }
    if (!this.cand || !same(this.cand.key)) this.cand = { key, start: t, devs: [dev], koma, nota };
    else this.cand.devs.push(dev);
    if (t - this.cand.start >= this.minNote) {
      const c = this.cand;
      if (this.cur) this._close(c.start);
      this._open(c.key, c.start, c.devs, c.koma, c.nota, level);
      this.last = t; this.cand = null;
    } else if (this.cur && t - this.last >= this.gap + this.minNote) {
      this._close(this.last + FRAME_DT);        // long unconfirmed wobble: end where last heard
    }
    return this.notes.length !== nBefore;
  }
  _dip(t, level, koma, nota) {
    if (this.splitDb <= 0) return;
    this.peak = Math.max(level, this.peak - 0.06);            // slow decay, ~3 dB/s at 45 frames/s
    if (!this.dip) { if (level < this.peak - this.splitDb) this.dip = [t, level]; return; }
    if (t - this.dip[0] > 0.3) this.dip = null;
    else if (level < this.dip[1]) this.dip = [t, level];
    else if (level > this.dip[1] + 0.7 * this.splitDb) {      // recovered: re-articulated note
      const key = this.curKey, split = this.dip[0], devs = this.cur.devs.slice(-3);
      this._close(split);
      this._open(key, split, devs, koma, nota, level);
    }
  }
  finish() { this.cand = null; if (this.cur) this._close(this.last + FRAME_DT); }
  liveNote(now) {
    if (!this.cur) return null;
    const n = new Note(this.cur.start, this.cur.end, this.cur.perde, this.cur.koma, this.cur.nota, this.cur.devs);
    n.end = now - this.last < this.gap ? now : this.last + FRAME_DT;
    return n;
  }
}

// ---- rhythm ---------------------------------------------------------------------------------------
const TYPES = [[1, 'whole'], [2, 'half'], [4, 'quarter'], [8, 'eighth'], [16, '16th'], [32, '32nd']];

/** [length in quanta, type, dots], longest first, for a grid of 1/quantum notes. */
export function noteValues(quantum) {
  const out = [];
  for (const [div, name] of TYPES) {
    if (quantum % div) continue;
    const base = quantum / div;
    if (base % 2 === 0) out.push([base * 3 / 2, name, 1]);
    out.push([base, name, 0]);
  }
  return out.sort((a, b) => b[0] - a[0]);
}

/** Snap notes to a fixed grid. Returns [on, off, note] in quanta from t0, without overlaps. */
export function quantize(notes, t0, secPerQ, latency = 0, minFrac = 0.5, fillGap = 1, quantum = 16) {
  const events = [];
  for (const n of notes) {
    const s = (n.start - latency - t0) / secPerQ, e = (n.end - latency - t0) / secPerQ;
    if (e <= 0.5 || e - s < minFrac) continue;                 // before the downbeat, or an ornament
    const on = Math.max(0, pyRound(s));
    const off = n.dur ? on + Math.max(1, pyRound(n.dur * quantum)) : Math.max(on + 1, pyRound(e));   // edited length
    events.push([on, off, n]);
  }
  return resolve(events, fillGap);
}

// A note whose length was edited keeps it: when it reaches past the next note, everything after
// it moves later by the difference.
function resolve(events, fillGap) {
  const out = [];
  let shift = 0;
  for (const e0 of [...events].sort((a, b) => a[0] - b[0])) {
    const ev = [e0[0] + shift, e0[1] + shift, e0[2]];
    const prev = out[out.length - 1];
    if (prev && prev[2].dur && ev[0] < prev[1]) { const d = prev[1] - ev[0]; ev[0] += d; ev[1] += d; shift += d; }
    const last = out[out.length - 1];
    if (last && ev[0] <= last[0]) {                            // two notes on one grid point
      if (ev[1] - ev[0] > last[1] - last[0]) out[out.length - 1] = ev;
      continue;
    }
    if (last && ev[0] < last[1]) last[1] = ev[0];
    if (last && ev[0] - last[1] > 0 && ev[0] - last[1] <= fillGap && !last[2].dur) last[1] = ev[0];   // breath (not after an edited length)
    out.push(ev);
  }
  return out;
}

// ---- flexible tempo -------------------------------------------------------------------------------
/** Cost of a note starting at each grid position: usul strokes free, other beats a little, off-beats more. */
export function metricPenalty(usul, quantum) {
  const qpu = quantum / usul.unit, starts = new Set([0]);
  let acc = 0;
  for (const g of usul.groups) { acc += g * qpu; starts.add(acc); }
  const pen = [];
  for (let pos = 0; pos < usul.beats * qpu; pos++) {
    pen.push(starts.has(pos) ? 0 : pos % qpu === 0 ? 0.1 : (2 * pos) % qpu === 0 ? 0.2 : (4 * pos) % qpu === 0 ? 0.3 : 0.35);
  }
  return pen;
}

/** Piecewise-linear map from time (s) to grid position (quanta). */
export class TempoMap {
  constructor(t0, spq0) { this.anchors = [[t0, 0]]; this.spq0 = spq0; this.spq = spq0; this.tempi = []; }
  at(t) {
    const a = this.anchors;
    if (t <= a[0][0]) return (t - a[0][0]) / this.spq0;
    const L = a[a.length - 1];
    if (t >= L[0]) return L[1] + (t - L[0]) / this.spq;
    let lo = 0, hi = a.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (a[mid][0] <= t) lo = mid; else hi = mid; }
    const [t1, g1] = a[lo], [t2, g2] = a[hi];
    return g1 + (t - t1) * (g2 - g1) / (t2 - t1);
  }
}

/**
 * Fits a performance with a wandering tempo onto the usul's grid (Viterbi search).
 * State at each onset: position in the measure (quanta) × tempo (one of `levels` values within
 * −¾·maxDev … +maxDev of the set tempo). The best path over all onsets so far adds up, per note:
 * timing ((Δt − Δquanta·tempo)/(relSigma·Δt + absSigma))², tempo change (Δlog tempo / sigT)²
 * and wMetric × metric penalty. Earlier choices can change when later notes arrive.
 * Work is cached: each call only processes onsets it has not seen.
 */
export class GridTracker {
  constructor({ levels = 41, maxDev = 0.25, relSigma = 0.08, absSigma = 0.025, wMetric = 8 } = {}) {
    Object.assign(this, { levels, maxDev, relSigma, absSigma, wMetric });
    this.key = null; this.onsets = []; this.steps = [];
  }
  _setup(t0, spq0, penalty, follow) {
    const T = this.levels;
    this.mlen = penalty.length;
    this.pen = penalty.map(p => p * this.wMetric);
    const lo = Math.log(1 - 0.75 * this.maxDev), hi = Math.log(1 + this.maxDev);
    this.lf = Array.from({ length: T }, (_, i) => lo + (hi - lo) * i / (T - 1));
    this.spqs = this.lf.map(l => spq0 * Math.exp(-l));
    const sigT = 0.01 + 0.03 * follow, step = this.lf[1] - this.lf[0];
    this.shifts = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
    this.tcost = this.shifts.map(k => (k * step / sigT) ** 2);
    let center = 0;
    this.lf.forEach((l, i) => { if (Math.abs(l) < Math.abs(this.lf[center])) center = i; });
    this.cost0 = new Float64Array(this.mlen * T).fill(Infinity);
    for (let i = 0; i < T; i++) this.cost0[i] = ((this.lf[i] - this.lf[center]) / (2.5 * sigT)) ** 2;
    this.t0 = t0; this.spq0 = spq0;
    this.fast = Math.min(...this.spqs); this.slow = Math.max(...this.spqs);
  }
  _step(cost, dt) {
    const m = this.mlen, T = this.levels, N = m * T;
    const M = new Float64Array(N).fill(Infinity), arg = new Int16Array(N);
    this.shifts.forEach((k, si) => {                           // best previous tempo for each new tempo
      const tc = this.tcost[si];
      for (let P = 0; P < m; P++) {
        for (let t = 0; t < T; t++) {
          const src = t + k;
          if (src < 0 || src >= T) continue;
          const c = cost[P * T + src] + tc;
          if (c < M[P * T + t]) { M[P * T + t] = c; arg[P * T + t] = src; }
        }
      }
    });
    const dmin = dt < 0.5 * this.fast ? 0 : Math.max(1, Math.trunc(dt / this.slow) - 1);
    const dmax = Math.min(Math.max(dmin, Math.ceil(dt / this.fast) + 1), dmin + 4 * m);
    const next = new Float64Array(N).fill(Infinity), bdg = new Int16Array(N);
    const sigma = this.relSigma * Math.max(dt, 0) + this.absSigma;
    const tim = new Float64Array(T);
    for (let dg = dmin; dg <= dmax; dg++) {
      for (let t = 0; t < T; t++) tim[t] = ((dt - dg * this.spqs[t]) / sigma) ** 2 + (dg === 0 ? 4 : 0);
      for (let P = 0; P < m; P++) {
        const from = mod(P - dg, m) * T;
        for (let t = 0; t < T; t++) {
          const c = M[from + t] + tim[t];
          if (c < next[P * T + t]) { next[P * T + t] = c; bdg[P * T + t] = dg; }
        }
      }
    }
    const prevT = new Int16Array(N);
    let min = Infinity;
    for (let P = 0; P < m; P++) {
      for (let t = 0; t < T; t++) {
        const i = P * T + t;
        next[i] += this.pen[P];
        if (next[i] < min) min = next[i];
        prevT[i] = arg[mod(P - bdg[i], m) * T + t];
      }
    }
    for (let i = 0; i < N; i++) next[i] -= min;
    return [next, bdg, prevT];
  }
  /** Grid positions (null before the downbeat) and seconds per quantum at each onset. */
  track(onsets, t0, spq0, penalty, follow = 0.5) {
    const key = JSON.stringify([+t0.toFixed(6), +spq0.toFixed(9), penalty, +follow.toFixed(4)]);
    if (key !== this.key) { this._setup(t0, spq0, penalty, follow); this.key = key; this.onsets = []; this.steps = []; }
    let n = 0;
    while (n < this.onsets.length && n < onsets.length && this.onsets[n] === onsets[n]) n++;
    this.onsets.length = n; this.steps.length = n;
    for (const t of onsets.slice(n)) {
      let prev = null;
      for (let i = this.steps.length - 1; i >= 0; i--) if (this.steps[i]) { prev = i; break; }
      if (t < this.t0 - 0.5 * this.spq0) this.steps.push(null);
      else {
        const cost = prev === null ? this.cost0 : this.steps[prev][0];
        const prevT = prev === null ? this.t0 : this.onsets[prev];
        this.steps.push(this._step(cost, t - prevT));
      }
      this.onsets.push(t);
    }
    const kept = this.steps.filter(Boolean);
    if (!kept.length) return [onsets.map(() => null), onsets.map(() => null)];
    const T = this.levels, last = kept[kept.length - 1][0];
    let best = 0;
    for (let i = 1; i < last.length; i++) if (last[i] < last[best]) best = i;
    let P = Math.floor(best / T), Ti = best % T;
    const dgs = [], tis = [];
    for (let j = kept.length - 1; j >= 0; j--) {
      const [, bdg, prevT] = kept[j];
      const dg = bdg[P * T + Ti];
      dgs.push(dg); tis.push(Ti);
      const pT = prevT[P * T + Ti];
      P = mod(P - dg, this.mlen); Ti = pT;
    }
    dgs.reverse(); tis.reverse();
    const grid = [], spqs = [];
    let g = 0, j = 0;
    for (const st of this.steps) {
      if (!st) { grid.push(null); spqs.push(null); continue; }
      g += dgs[j]; grid.push(g); spqs.push(this.spqs[tis[j]]); j++;
    }
    return [grid, spqs];
  }
}

/** Assign onsets to grid positions with a tempo that follows the player. Returns [positions, TempoMap]. */
export function trackTempo(onsets, t0, spq, penalty, follow = 0.5, tracker = null) {
  tracker = tracker || new GridTracker();
  const [grid, spqs] = tracker.track(onsets, t0, spq, penalty, follow);
  const tm = new TempoMap(t0, spq);
  onsets.forEach((t, i) => {
    const g = grid[i];
    if (g === null) return;
    const L = tm.anchors[tm.anchors.length - 1];
    if (g > L[1]) tm.anchors.push([Math.max(t, L[0] + 1e-4), g]);
    tm.spq = spqs[i]; tm.tempi.push(spqs[i]);
  });
  return [grid, tm];
}

/** Like quantize(), on a grid that follows the player's tempo. Returns [events, TempoMap]. */
export function quantizeFlex(notes, t0, spq, penalty, latency = 0, minFrac = 0.5, fillGap = 1, follow = 0.5, tracker = null, quantum = 16) {
  notes = [...notes].sort((a, b) => a.start - b.start).filter(n => (n.end - n.start) / spq >= minFrac);
  const [grid, tm] = trackTempo(notes.map(n => n.start - latency), t0, spq, penalty, follow, tracker);
  const events = [];
  notes.forEach((n, i) => {
    const on = grid[i];
    if (on === null) return;
    const off = n.dur ? on + Math.max(1, pyRound(n.dur * quantum)) : Math.max(on + 1, pyRound(tm.at(n.end - latency)));
    events.push([on, off, n]);
  });
  return [resolve(events, fillGap), tm];
}

function splitInMeasure(pos, length, bounds, values) {
  const rep = new Map(values.map(v => [v[0], v]));
  const bset = new Set(bounds), pieces = [];
  while (length > 0) {
    const end = pos + length, nxt = bounds.find(b => b > pos);
    if (bset.has(pos) && rep.has(length) && (bset.has(end) || length > nxt - pos)) { pieces.push([pos, length]); break; }
    const span = Math.min(length, nxt - pos);
    let p = pos, rest = span;
    while (rest > 0) {
      const v = values.find(x => x[0] <= rest);
      pieces.push([p, v[0]]); p += v[0]; rest -= v[0];
    }
    pos += span; length -= span;
  }
  return pieces.map(([p, ln]) => [p, ln, rep.get(ln)[1], rep.get(ln)[2]]);
}

function beam(measures, groupOf, maxRun = Infinity, maxLen = Infinity) {
  let id = 0;
  for (const meas of measures) {
    let run = [], total = 0, group = null;
    const flush = () => {
      if (run.length > 1) {
        id++;
        run.forEach((e, k) => { e.beam = id; e.beam_pos = k === 0 ? 'begin' : k === run.length - 1 ? 'end' : 'continue'; });
      }
      run = []; total = 0;
    };
    for (const el of meas) {
      const flagged = el.kind === 'note' && ['eighth', '16th', '32nd'].includes(el.type);
      const g = groupOf(el);
      if (!flagged || g !== group || run.length === maxRun || total + el.len > maxLen) flush();
      if (flagged) { run.push(el); total += el.len; }
      group = g;
    }
    flush();
  }
}

/** Lay quantized events out in measures, with rests, ties and beam groups. */
export function layout(events, usul, quantum, liveUntil = null) {
  const qpu = quantum / usul.unit, mlen = usul.beats * qpu;
  const bounds = [0];
  let acc = 0;
  for (const g of usul.groups) { acc += g * qpu; bounds.push(acc); }
  const values = noteValues(quantum);
  const end = Math.max(...events.map(e => e[1]), liveUntil || 0, 1);
  const nMeas = Math.ceil(end / mlen);
  const items = [];
  let cursor = 0;
  for (const [on, off, note] of events) {
    if (on > cursor) items.push([cursor, on, null]);
    items.push([on, off, note]); cursor = off;
  }
  if (cursor < nMeas * mlen) items.push([cursor, nMeas * mlen, null]);
  const measures = Array.from({ length: nMeas }, () => []);
  for (let [on, off, note] of items) {
    const pieces = [];
    let m = Math.floor(on / mlen);
    while (on < off) {
      const mEnd = (m + 1) * mlen, segEnd = Math.min(off, mEnd);
      if (!note && on === m * mlen && segEnd === mEnd) pieces.push([m, { kind: 'rest', pos: 0, len: mlen, measure_rest: true }]);
      else {
        for (const [p, ln, type, dots] of splitInMeasure(on - m * mlen, segEnd - on, bounds, values)) {
          pieces.push([m, { kind: note ? 'note' : 'rest', pos: p, len: ln, type, dots }]);
        }
      }
      on = segEnd; m++;
    }
    pieces.forEach(([mi, el], i) => {
      if (note) {
        Object.assign(el, staffPitch(note.koma, note.nota), {
          perde: note.perde, dev: round2(note.dev), nid: note.id, dur_set: !!note.dur, edited: note.edited,
          tie_start: i < pieces.length - 1, tie_stop: i > 0, live: !!note.live,
        });
      }
      measures[mi].push(el);
    });
  }
  beam(measures, el => { let g = 0; bounds.forEach((b, i) => { if (b <= el.pos) g = i; }); return g; });
  return [measures, mlen, bounds];
}

/** Donanım as [[letter, komas]]: the makam's "donanim", or letters whose perdes all agree. */
export function keySignature(tuner, setting = 'auto') {
  if (setting === 'none') return [];
  if (tuner.mode === 'makam') {
    const m = tuner.data.makams.get(tuner.makam);
    if (m.donanim) return [...m.donanim];
    if (m.type === 'dizi') return [];
  } else if (tuner.mode !== 'cesni') return [];
  const seen = new Map();
  for (const [letter, acc] of tuner.notas.values()) {
    if (!seen.has(letter)) seen.set(letter, new Set());
    seen.get(letter).add(acc);
  }
  const key = [...seen].filter(([, a]) => a.size === 1 && AEU_SIZES.includes([...a][0])).map(([l, a]) => [l, [...a][0]]);
  const ob = ['si', 'mi', 'la', 're', 'sol', 'do', 'fa'], os = ['fa', 'do', 'sol', 're', 'la', 'mi', 'si'];
  return [...key.filter(k => k[1] < 0).sort((a, b) => ob.indexOf(a[0]) - ob.indexOf(b[0])),
          ...key.filter(k => k[1] > 0).sort((a, b) => os.indexOf(a[0]) - os.indexOf(b[0]))];
}

/** Set show_acc on notes whose accidental must be printed (null = none, 0 = natural). */
export function markAccidentals(measures, key, cont = null) {
  const kmap = Object.fromEntries(key.map(([l, a]) => [STEP_EN[l], a]));
  let state = new Map();
  measures.forEach((meas, i) => {
    if (!(cont && cont[i])) state = new Map();
    for (const el of meas) {
      if (el.kind !== 'note') continue;
      const k = el.step + el.octave;
      const current = state.has(k) ? state.get(k) : (kmap[el.step] ?? 0);
      el.show_acc = el.tie_stop || el.acc === current ? null : el.acc;
      state.set(k, el.acc);
    }
  });
}

// ---- taksim (unmetered) -----------------------------------------------------------------------------
const FREE_VALUES = [[0.25, '32nd', 0], [0.5, '16th', 0], [0.75, '16th', 1], [1, 'eighth', 0], [1.5, 'eighth', 1],
  [2, 'quarter', 0], [3, 'quarter', 1], [4, 'half', 0], [6, 'half', 1], [8, 'whole', 0]];
const FERMATA_EIGHTHS = 12;

/** Taksim notation: values relative to the player's pulse, phrases split at breaths, no time signature. */
export function freeLayout(notes, ref = null, breath = 0.25, quantum = 16, final = true, maxNotes = 10) {
  notes = [...notes].sort((a, b) => a.start - b.start);
  if (!notes.length) return [[], [], ref];
  const lens = [], breaks = [];
  notes.forEach((n, i) => {
    const nxt = notes[i + 1];
    const b = !nxt || nxt.start - n.end >= breath;
    lens.push(Math.max(0.02, b ? n.end - n.start : nxt.start - n.start)); breaks.push(b);
  });
  if (!ref) { const inner = lens.filter((_, i) => !breaks[i]); ref = median(inner.length ? inner : lens); }
  const per8 = quantum / 8;
  const allowed = FREE_VALUES.filter(v => Math.abs(v[0] * per8 - Math.round(v[0] * per8)) < 1e-9);
  const measures = [], info = [], chunkQ = 2 * quantum;
  let cur = [], pos = 0, cont = false;
  const close = bar => { measures.push(cur); info.push({ bar, cont }); cont = bar === 'none'; cur = []; pos = 0; };
  notes.forEach((n, i) => {
    const r = lens[i] / ref, want = n.dur ? n.dur * 8 : r;          // an edited length, in eighths
    let val = allowed[0];
    for (const v of allowed) if (Math.abs(Math.log2(want / v[0])) < Math.abs(Math.log2(want / val[0]))) val = v;
    const length = pyRound(val[0] * per8);
    if (cur.length && (pos + length > chunkQ || cur.length >= maxNotes)) close('none');
    const el = { kind: 'note', pos, len: length, type: val[1], dots: val[2], ...staffPitch(n.koma, n.nota),
      perde: n.perde, dev: round2(n.dev), tie_start: false, tie_stop: false, live: !!n.live,
      secs: Math.round(lens[i] * 1000) / 1000, nid: n.id, dur_set: !!n.dur, edited: n.edited };
    if (r > FERMATA_EIGHTHS && !n.dur) el.fermata = true;
    cur.push(el); pos += length;
    if (breaks[i]) {
      const last = i === notes.length - 1;
      if (!last) el.breath = true;
      close(last && final ? 'final' : last ? 'none' : 'dashed');
    }
  });
  if (cur.length) close(final ? 'final' : 'none');
  beam(measures, () => 0, 4, quantum / 2);
  return [measures, info, ref];
}

// ---- the live transcriber -------------------------------------------------------------------------
export const EDIT_DURS = [1 / 32, 1 / 16, 3 / 32, 1 / 8, 3 / 16, 1 / 4, 3 / 8, 1 / 2, 3 / 4, 1, 3 / 2];
export const NOTA_DEFAULTS = {
  usul: 'Sofyan', tempo: 80, quantum: 16, min_note_ms: 70, gap_ms: 60, split_db: 9, latency_ms: 35,
  offset_ms: 0, countin: 1, fill_gaps: true, donanim: 'auto', ref_ms: 0, breath_ms: 250, flex: true, follow: 0.5,
};

export class Transcriber {
  constructor(usuller) {
    this.setUsuller(usuller);
    this.settings = { ...NOTA_DEFAULTS };
    if (!this.usuller.has(this.settings.usul)) this.settings.usul = this.usulOrder[1] || FREE;
    this.seg = new Segmenter();
    this.tracker = new GridTracker();
    this.recording = false; this.t0 = null; this.undoStack = [];
    this._applySeg();
  }
  setUsuller(usuller) {
    const all = [FREE_USUL, ...usuller.filter(u => u.name !== FREE)];
    this.usuller = new Map(all.map(u => [u.name, u]));
    this.usulOrder = all.map(u => u.name);
    if (this.settings && !this.usuller.has(this.settings.usul)) this.settings.usul = this.usulOrder[1] || FREE;
  }
  get usul() { return this.usuller.get(this.settings.usul); }
  get free() { return !!this.usul.free; }
  /** Change settings (same names as the Python app). Throws on invalid input. */
  configure(kw) {
    const s = { ...this.settings };
    for (const [k, v] of Object.entries(kw)) {
      if (!(k in s) || v === null || v === undefined) continue;
      if (k === 'usul') { if (!this.usuller.has(v)) throw new Error(`Unknown usul "${v}"`); s[k] = v; }
      else if (k === 'quantum') { if (![8, 16, 32].includes(+v)) throw new Error('Shortest note must be 8, 16 or 32'); s[k] = +v; }
      else if (k === 'donanim') { if (v !== 'auto' && v !== 'none') throw new Error('donanim must be "auto" or "none"'); s[k] = v; }
      else if (k === 'fill_gaps' || k === 'flex') s[k] = !!v;
      else if (k === 'countin') s[k] = Math.max(0, Math.min(4, Math.trunc(+v)));
      else { if (!Number.isFinite(+v)) throw new Error(`${k} must be a number`); s[k] = +v; }
    }
    if (!(s.tempo >= 20 && s.tempo <= 400)) throw new Error('Tempo must be between 20 and 400');
    if (!(s.ref_ms === 0 || (s.ref_ms >= 30 && s.ref_ms <= 3000))) throw new Error('Reference must be 0 (automatic) or 30–3000 ms');
    s.breath_ms = Math.max(60, Math.min(2000, s.breath_ms));
    s.follow = Math.max(0.05, Math.min(1, s.follow));
    this.settings = s;
    this._applySeg();
  }
  _applySeg() {
    const s = this.settings;
    this.seg.minNote = s.min_note_ms / 1000; this.seg.gap = s.gap_ms / 1000; this.seg.splitDb = s.split_db;
  }
  quantum() { return Math.max(this.settings.quantum, this.usul.unit); }
  secPerQ() { return 60 / this.settings.tempo / (this.quantum() / this.usul.unit); }
  measureSeconds() { return this.usul.beats * 60 / this.settings.tempo; }
  start(now) {
    this.seg.reset();
    this.undoStack = [];
    this.t0 = now + (this.free ? 0 : this.settings.countin) * this.measureSeconds();
    this.recording = true;
    return this.t0;
  }
  stop() { this.seg.finish(); this.recording = false; }
  clear() { this.seg.reset(); this.recording = false; this.t0 = null; this.undoStack = []; }
  /** Change one recorded note: { perde: "Nevâ" } or { dur: 0.125 } (null = automatic) or { delete: true }. */
  edit(tuner, id, kw) {
    if (this.recording) throw new Error('Stop recording before editing');
    const note = this.seg.notes.find(n => n.id === id);
    if (!note) throw new Error(`No note ${id}`);
    const before = { perde: note.perde, koma: note.koma, nota: note.nota, devs: note.devs, dur: note.dur, deleted: note.deleted, edited: note.edited };
    if (kw.perde !== undefined && kw.perde !== null) {
      if (!tuner.komas.has(kw.perde)) throw new Error(`Perde "${kw.perde}" is not in the current makam`);
      Object.assign(note, { perde: kw.perde, koma: tuner.komas.get(kw.perde), nota: tuner.notas.get(kw.perde), devs: [], edited: true });
    }
    if ('dur' in kw) {
      if (kw.dur !== null && !EDIT_DURS.some(x => Math.abs(kw.dur - x) < 1e-9)) throw new Error(`Length ${kw.dur} is not a note value`);
      note.dur = kw.dur === null ? null : +kw.dur;
    }
    if (kw.delete) note.deleted = true;
    this.undoStack.push([note, before]);
  }
  undo() { if (this.undoStack.length) { const [note, before] = this.undoStack.pop(); Object.assign(note, before); } }
  feed(t, freq, level, tuner) {
    if (!this.recording) return;
    let reading = null;
    if (freq !== null && tuner.candidates.length) {
      const r = tuner.analyze(freq);
      if (r.voiced && tuner.komas.has(r.perde)) {
        reading = [r.perde, r.octave, r.koma, tuner.komas.get(r.perde) + 53 * r.octave, tuner.notas.get(r.perde)];
      }
    }
    this.seg.feed(t, reading, level);
  }
  score(tuner, now) {
    const s = this.settings, usul = this.usul, q = this.quantum();
    const notes = this.seg.notes.filter(n => !n.deleted);
    const live = this.recording ? this.seg.liveNote(now) : null;
    if (live) { live.live = true; notes.push(live); }
    let measures = [], mlen = usul.beats * (q / usul.unit), info = null, ref = null, nowQ = null, tempoInfo = null;
    if (this.free) {
      if (this.t0 !== null) [measures, info, ref] = freeLayout(notes, s.ref_ms / 1000 || null, s.breath_ms / 1000, q, !this.recording);
    } else if (this.t0 !== null) {
      let t0 = this.t0 + s.offset_ms / 1000;
      const lat = s.latency_ms / 1000, fill = s.fill_gaps ? 1 : 0;
      let events, tm;
      if (s.flex) {
        if (s.countin === 0 && notes.length) t0 = notes[0].start - lat + s.offset_ms / 1000;   // first note = downbeat
        [events, tm] = quantizeFlex(notes, t0, this.secPerQ(), metricPenalty(usul, q), lat, 0.5, fill, s.follow, this.tracker, q);
      } else {
        events = quantize(notes, t0, this.secPerQ(), lat, 0.5, fill, q);
        tm = new TempoMap(t0, this.secPerQ());
      }
      let until = null;
      if (this.recording && now > t0) { nowQ = tm.at(now - lat); until = Math.trunc(nowQ) + 1; }
      if (events.length || until) [measures, mlen] = layout(events, usul, q, until);
      if (s.flex && tm.tempi.length) {
        const qpu = q / usul.unit, tempi = tm.tempi.map(sp => 60 / sp / qpu);
        tempoInfo = { now: pyRound(60 / tm.spq / qpu), min: pyRound(Math.min(...tempi)),
                      max: pyRound(Math.max(...tempi)), median: pyRound(median(tempi)) };
      }
    }
    const key = keySignature(tuner, s.donanim);
    markAccidentals(measures, key, info ? info.map(i => i.cont) : null);
    return {
      settings: { ...s }, usuller: this.usulOrder, usul, quantum: q, measure_len: mlen,
      divisions: q >= 4 ? q / 4 : 1, key: key.map(([l, a]) => ({ step: STEP_EN[l], acc: a })),
      measures, recording: this.recording, t0: this.t0, now, sec_per_q: this.secPerQ(),
      now_q: this.recording && !this.free ? nowQ : null, tempo_track: tempoInfo, free: this.free,
      bars: info ? info.map(i => i.bar) : null, cont: info ? info.map(i => i.cont) : null,
      ref_ms: ref ? pyRound(ref * 1000) : null, notes_heard: notes.length,
      title: tuner.makam || (tuner.cesni ? `${tuner.cesni} (${tuner.cesniPerde})` : ''), ahenk: tuner.ahenk,
      perdes: tuner.candidates.map(c => c[0]), can_undo: this.undoStack.length > 0,
    };
  }
}

// ---- MusicXML -------------------------------------------------------------------------------------------
// AEU accidental -> [MusicXML value, SMuFL glyph]; the values draw the right shape even without SMuFL.
const XML_ACC = {
  '-8': ['double-slash-flat', 'accidentalBuyukMucennebFlat'], '-5': ['flat', 'accidentalKucukMucennebFlat'],
  '-4': ['slash-flat', 'accidentalBakiyeFlat'], '-1': ['quarter-flat', 'accidentalKomaFlat'], '0': ['natural', null],
  '1': ['quarter-sharp', 'accidentalKomaSharp'], '4': ['sharp', 'accidentalBakiyeSharp'],
  '5': ['slash-quarter-sharp', 'accidentalKucukMucennebSharp'], '8': ['slash-sharp', 'accidentalBuyukMucennebSharp'],
};
const UNIT_NAME = { 2: 'half', 4: 'quarter', 8: 'eighth', 16: '16th' };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtNum = x => String(+x.toFixed(3));
function xmlAcc(acc) {
  if (XML_ACC[acc]) return XML_ACC[acc];
  const opts = Object.keys(XML_ACC).map(Number).filter(a => a && (a > 0) === (acc > 0));
  return XML_ACC[opts.reduce((b, a) => (Math.abs(a - acc) < Math.abs(b - acc) ? a : b))];
}
const accTag = acc => { const [v, g] = xmlAcc(acc); return g ? `<accidental smufl="${g}">${v}</accidental>` : `<accidental>${v}</accidental>`; };
const alter = acc => fmtNum(acc * 12 / 53);

export function toMusicXML(score, partName = 'Ney') {
  const usul = score.usul, div = score.divisions, free = score.free;
  const title = [score.title, usul.name].filter(Boolean).join(' — ');
  const tempo = score.tempo_track ? score.tempo_track.median : score.settings.tempo;
  const out = ['<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
    '<score-partwise version="4.0">',
    `  <work><work-title>${esc(title)}</work-title></work>`,
    '  <identification><encoding><software>Makam Tuner (Nota)</software></encoding></identification>',
    `  <part-list><score-part id="P1"><part-name>${esc(partName)}</part-name></score-part></part-list>`,
    '  <part id="P1">'];
  const measures = score.measures.length ? score.measures
    : [[{ kind: 'rest', pos: 0, len: score.measure_len || score.quantum, measure_rest: true }]];
  const bars = score.bars || [], cont = score.cont || [];
  measures.forEach((meas, i) => {
    const mi = i + 1;
    out.push(`    <measure number="${mi}"${cont[i] ? ' implicit="yes"' : ''}>`);
    if (mi === 1) {
      out.push(`      <attributes><divisions>${div}</divisions>`);
      if (score.key.length) {
        out.push('        <key>' + score.key.map(e => {
          const [v, g] = xmlAcc(e.acc);
          return `<key-step>${e.step}</key-step><key-alter>${alter(e.acc)}</key-alter><key-accidental smufl="${g}">${v}</key-accidental>`;
        }).join('') + '</key>');
      } else out.push('        <key><fifths>0</fifths></key>');
      out.push(free ? '        <time><senza-misura/></time>'
        : `        <time><beats>${usul.beats}</beats><beat-type>${usul.unit}</beat-type></time>`);
      out.push('        <clef><sign>G</sign><line>2</line></clef></attributes>');
      out.push(`      <direction placement="above"><direction-type><words>${esc(usul.name)}</words></direction-type></direction>`);
      if (!free) {
        out.push(`      <direction placement="above"><direction-type><metronome><beat-unit>${UNIT_NAME[usul.unit]}</beat-unit>` +
          `<per-minute>${fmtNum(tempo)}</per-minute></metronome></direction-type><sound tempo="${fmtNum(tempo * 4 / usul.unit)}"/></direction>`);
      }
    }
    for (const el of meas) {
      const dur = Math.floor(el.len * div * 4 / score.quantum);
      if (el.kind === 'rest') {
        out.push(el.measure_rest ? `      <note><rest measure="yes"/><duration>${dur}</duration></note>`
          : `      <note><rest/><duration>${dur}</duration><type>${el.type}</type>${'<dot/>'.repeat(el.dots)}</note>`);
        continue;
      }
      if (el.show_acc !== null && el.show_acc !== undefined && !XML_ACC[el.show_acc]) {
        out.push(`      <direction placement="above"><direction-type><words>${el.show_acc > 0 ? '+' : '−'}${Math.abs(el.show_acc)}</words></direction-type></direction>`);
      }
      const parts = [`<pitch><step>${el.step}</step>${el.acc ? `<alter>${alter(el.acc)}</alter>` : ''}<octave>${el.octave}</octave></pitch>`,
        `<duration>${dur}</duration>`];
      if (el.tie_stop) parts.push('<tie type="stop"/>');
      if (el.tie_start) parts.push('<tie type="start"/>');
      parts.push(`<type>${el.type}</type>` + '<dot/>'.repeat(el.dots));
      if (el.show_acc !== null && el.show_acc !== undefined) parts.push(accTag(el.show_acc));
      if (el.beam) parts.push(`<beam number="1">${el.beam_pos}</beam>`);
      const nots = [];
      if (el.tie_stop) nots.push('<tied type="stop"/>');
      if (el.tie_start) nots.push('<tied type="start"/>');
      if (el.fermata) nots.push('<fermata type="upright"/>');
      if (el.breath) nots.push('<articulations><breath-mark/></articulations>');
      if (nots.length) parts.push('<notations>' + nots.join('') + '</notations>');
      out.push('      <note>' + parts.join('') + '</note>');
    }
    const bar = i < bars.length ? bars[i] : (mi === measures.length ? 'final' : null);
    const style = { final: 'light-heavy', dashed: 'dashed', none: 'none' }[bar];
    if (style) out.push(`      <barline location="right"><bar-style>${style}</bar-style></barline>`);
    out.push('    </measure>');
  });
  out.push('  </part>', '</score-partwise>', '');
  return out.join('\n');
}
