// Makam Tuner — browser version. Everything runs on the device: microphone, pitch
// detection and perde matching. Data comes from makam_data.json next to this file.
import { loadData, Tuner, PerdeStabilizer } from './theory.js';
import { yin, rmsDb, PitchSmoother } from './pitch.js';

const $ = id => document.getElementById(id);

// ---- Text ---------------------------------------------------------------------------------
const STR = {
  tr: { ahenk: 'Ahenk', diapason: 'Diyapazon (Hz)', makam: 'Makam', tolerance: 'Tolerans (± koma)',
        gate: 'Eşik (dB)', hold: 'Bekleme (ms)', lang: 'Dil', reset: 'Varsayılanlara dön',
        freq: 'Frekans', target: 'Perde', dev: 'Sapma', cents: 'Cent', level: 'Seviye',
        base: 'Ahenk taban frekansı', flat: 'pes ♭', sharp: 'tiz ♯', koma: 'KOMA', komaUnit: 'koma',
        up: n => `${n} oktav tiz`, down: n => `${n} oktav pes`, demoOn: 'Demo modu (mikrofon kapalı)',
        cesni: 'Çeşni', cesniPerde: 'Çeşni perdesi', none: '— yok —',
        pickMakam: 'Bir makam ya da çeşni seçin', pickPerde: 'Çeşni perdesini seçin',
        start: '🎤  Başlat', demo: 'Mikrofonsuz demo', startText: 'Mikrofonu kullanmak için dokunun.',
        micDenied: 'Mikrofon izni verilmedi. Tarayıcı ayarlarından bu siteye mikrofon izni verin.',
        micNone: 'Bu tarayıcıda mikrofon kullanılamıyor (sayfa https üzerinden açılmalı).',
        dataErr: 'makam_data.json okunamadı: ',
        letters: { do: 'Do', re: 'Re', mi: 'Mi', fa: 'Fa', sol: 'Sol', la: 'La', si: 'Si' } },
  en: { ahenk: 'Ahenk', diapason: 'Diapason (Hz)', makam: 'Makam', tolerance: 'Tolerance (± koma)',
        gate: 'Threshold (dB)', hold: 'Hold (ms)', lang: 'Language', reset: 'Reset to defaults',
        freq: 'Frequency', target: 'Target', dev: 'Deviation', cents: 'Cents', level: 'Level',
        base: 'Ahenk base frequency', flat: 'flat ♭', sharp: 'sharp ♯', koma: 'KOMA', komaUnit: 'koma',
        up: n => `${n} octave${n > 1 ? 's' : ''} up`, down: n => `${n} octave${n > 1 ? 's' : ''} down`,
        demoOn: 'Demo mode (microphone off)',
        cesni: 'Çeşni', cesniPerde: 'Çeşni starts on', none: '— none —',
        pickMakam: 'Choose a makam or a çeşni', pickPerde: 'Choose the perde the çeşni starts on',
        start: '🎤  Start', demo: 'Demo without microphone', startText: 'Tap to use the microphone.',
        micDenied: 'Microphone access was refused. Allow the microphone for this site in the browser settings.',
        micNone: 'This browser cannot use the microphone here (the page must be opened over https).',
        dataErr: 'Could not read makam_data.json: ',
        letters: { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' } },
};

// ---- Settings remembered on this device -----------------------------------------------------
const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ } },
  del(key) { try { localStorage.removeItem(key); } catch (e) { /* storage unavailable */ } },
};
let lang = store.get('makamTunerLang', 'tr');
if (!STR[lang]) lang = 'tr';
const T = k => STR[lang][k];

// ---- Engine state ---------------------------------------------------------------------------
let rawData = null, tuner = null, stabilizer = null;
let gateDb = -50, demo = false, errorText = '';
const smoother = new PitchSmoother(5);
let lastVoiced = 0;

function saveSettings() {
  store.set('makamTunerSettings', {
    ahenk: tuner.ahenk, diapason: tuner.diapason, tolerance: tuner.tolerance,
    gate_db: gateDb, hold_ms: Math.round(stabilizer.hold * 1000),
    makam: tuner.makam, cesni: tuner.cesni, cesni_perde: tuner.cesniPerde,
  });
}

function buildTuner(useSaved) {
  const data = loadData(rawData);
  tuner = new Tuner(data);
  stabilizer = new PerdeStabilizer(data.defaults.hold_ms / 1000);
  gateDb = data.defaults.threshold_db;
  const s = useSaved ? store.get('makamTunerSettings', null) : null;
  if (s) {
    const tryIt = kw => { try { tuner.configure(kw); } catch (e) { /* saved value no longer valid */ } };
    tryIt({ ahenk: s.ahenk, diapason: s.diapason, tolerance: s.tolerance });
    if (s.makam) tryIt({ makam: s.makam });
    else if (s.cesni) { tryIt({ cesni: s.cesni }); if (s.cesni_perde) tryIt({ cesniPerde: s.cesni_perde }); }
    if (Number.isFinite(s.gate_db)) gateDb = s.gate_db;
    if (Number.isFinite(s.hold_ms)) stabilizer.hold = Math.max(0, Math.min(2, s.hold_ms / 1000));
  }
}

function configDict() {
  const t = tuner, d = t.data.defaults;
  return {
    ahenks: t.data.order.ahenks, makams: t.data.order.makams, cesniler: t.data.order.cesniler,
    ahenk: t.ahenk, makam: t.makam, diapason: t.diapason, tolerance: t.tolerance,
    koma_range: t.komaRange, base_freq: Math.round(t.baseFreq * 100) / 100,
    gate_db: gateDb, hold_ms: Math.round(stabilizer.hold * 1000),
    needle_tau: d.needle_tau, needle_spring: d.needle_spring,
    mode: t.mode, cesni: t.cesni, cesni_perde: t.cesniPerde,
    cesni_perde_options: t.cesni ? t.cesniPerdeOptions() : [],
    notice: t.notice, error: errorText,
  };
}

/** Apply a settings change (same fields the Python server accepted). */
function apply(body) {
  let err = null;
  try {
    tuner.configure({ ahenk: body.ahenk, makam: body.makam, diapason: body.diapason,
                      tolerance: body.tolerance, cesni: body.cesni, cesniPerde: body.cesni_perde });
  } catch (e) { err = e.message; }
  if (body.gate_db !== undefined && Number.isFinite(body.gate_db)) gateDb = body.gate_db;
  if (body.hold_ms !== undefined && Number.isFinite(body.hold_ms)) stabilizer.hold = Math.max(0, Math.min(2, body.hold_ms / 1000));
  stabilizer.reset();
  saveSettings();
  applyConfig(configDict());
  if (err) { $('err').className = ''; $('err').textContent = err; }
}

/** One analysed frame (same logic as the Python app's State.on_pitch). */
function onPitch(freq, level) {
  const now = performance.now() / 1000;
  let res;
  if (freq !== null) {
    res = stabilizer.update(tuner, freq, now);
    lastVoiced = now;
  } else if (now - lastVoiced < 0.25) {
    return;                                    // hold the last reading briefly through breath gaps
  } else {
    res = { voiced: false };
  }
  res.level = level;
  onReading(res);
}

function analyse(frame, sampleRate) {
  const level = rmsDb(frame);
  if (level < gateDb) { smoother.reset(); onPitch(null, level); return; }
  const { freq, confidence } = yin(frame, sampleRate);
  if (freq === null || confidence < 0.7) { onPitch(null, level); return; }
  onPitch(smoother.push(freq), level);
}

// ---- Microphone -----------------------------------------------------------------------------
const FRAME = 2048;
let audioCtx = null, analyser = null, timer = null;

async function startMic() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error(T('micNone'));
  const stream = await navigator.mediaDevices.getUserMedia({
    // Raw signal: phone voice processing would distort the pitch
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  await audioCtx.resume();
  const src = audioCtx.createMediaStreamSource(stream);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = FRAME;
  analyser.smoothingTimeConstant = 0;
  src.connect(analyser);
  const buf = new Float32Array(FRAME);
  timer = setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    analyse(buf, audioCtx.sampleRate);
  }, 1000 / 45);
}

// Demo: a synthetic ney-like tone walking through the active perdes, slightly detuned
function startDemo() {
  demo = true;
  const sr = 48000, buf = new Float32Array(FRAME);
  let phase = 0, seed = 1;
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const t0 = performance.now() / 1000;
  timer = setInterval(() => {
    const t = performance.now() / 1000 - t0;
    const c = tuner.candidates;
    let f = null;
    if (c.length && (t % 1.5) <= 1.3) f = c[Math.floor(t / 1.5) % c.length][1] * 2 ** (2.5 * Math.sin(t * 1.3) * 22.64 / 1200);
    for (let i = 0; i < FRAME; i++) {
      buf[i] = 0.04 * noise();
      if (f) {
        const p = phase + 2 * Math.PI * f * i / sr;
        buf[i] += 0.3 * Math.sin(p) + 0.12 * Math.sin(2 * p);
      }
    }
    if (f) phase = (phase + 2 * Math.PI * f * (sr / 45) / sr) % (2 * Math.PI);
    analyse(buf, sr);
  }, 1000 / 45);
  applyConfig(configDict());
}

// Keep the screen on while tuning
let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen'); }
  catch (e) { /* not supported or refused */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && timer) {
    keepAwake();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  }
});

// ---- Display (same as the Python app's page) --------------------------------------------------
let lastConfig = null, lastReading = null;
function applyLang() {
  document.documentElement.lang = lang;
  $('lang').value = lang;
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = T(e.dataset.t); });
  document.querySelectorAll('#start [data-lang]').forEach(b => {
    b.classList.toggle('on', b.dataset.lang === lang);
    b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
  });
  if (lastConfig) applyConfig(lastConfig);
  if (lastReading) onReading(lastReading);
}
const CX = 360, CY = 350, R = 300, SPAN = 70;   // dial geometry, ±70°
let kmin = -3, kmax = 3, tol = 0.33;
let target = 0, shown = 0, voiced = false, shownPos = null, curColor = 'rgb(242,233,223)';

// Colour follows the pitch: green inside the tolerance, reddish when flat, bluish when sharp.
const INK = [242, 233, 223], FLAT = [235, 92, 72], SHARP = [84, 160, 255], OK = [111, 207, 142];
function pitchColor(k) {
  if (Math.abs(k) <= tol) return `rgb(${OK})`;
  const t = 0.4 + 0.6 * Math.min(1, (Math.abs(k) - tol) / 1.5);
  const c = k < 0 ? FLAT : SHARP;
  return `rgb(${INK.map((v, i) => Math.round(v + (c[i] - v) * t))})`;
}

// Turkish (AEU) accidentals, drawn as SVG. Keyed by size in komas:
// koma (1), bakiye (4), küçük mücenneb (5), büyük mücenneb (8).
const FLAT_BOWL = 'M6 2V36M6 36C17.5 31 19.5 20 12.2 19.3C9.2 19 7 20.8 6 23.5';
const SHARP_BARS = '<path d="M2 17.5L19 12.5M2 27.5L19 22.5" stroke-width="4.4"/>';
const THREE_BARS = '<path d="M2 15.5L19 10.5M2 30.5L19 25.5" stroke-width="3.8"/>' +
                   '<path d="M-2.5 24.32L23.5 16.68" stroke-width="3.8"/>';   // middle bar exactly midway
const ACC = {
  '-1': `<g transform="translate(21 0) scale(-1 1)"><path d="${FLAT_BOWL}"/></g>`,    // koma flat (reversed ♭)
  '-4': `<path d="${FLAT_BOWL}M1.5 15.5L12 9"/>`,                                     // bakiye flat
  '-5': `<path d="${FLAT_BOWL}"/>`,                                                    // küçük mücenneb flat (♭)
  '-8': `<path d="${FLAT_BOWL}M1.5 13L12 6.5M1.5 19L12 12.5"/>`,                      // büyük mücenneb flat
  '1':  `<path d="M10.5 5V36"/>${SHARP_BARS}`,                                         // koma sharp (one stem)
  '4':  `<path d="M7.5 6V37M13.5 4V35"/>${SHARP_BARS}`,                                // bakiye sharp (♯)
  '5':  `<path d="M10.5 3V39"/>${THREE_BARS}`,                                         // küçük mücenneb sharp
  '8':  `<path d="M7.5 4.5V39.5M13.5 2.5V37.5"/>${THREE_BARS}`,                        // büyük mücenneb sharp
};
const WIDE = { '5': true, '8': true };
function accSvg(acc) {
  if (!acc) return '';
  if (ACC[acc]) return `<svg viewBox="${WIDE[acc] ? '-4 0 29 40' : '0 0 21 40'}" fill="none" stroke="currentColor" stroke-width="3.1"
    stroke-linecap="round" stroke-linejoin="round" aria-label="${acc} koma">${ACC[acc]}</svg>`;
  return `<span class="off">${acc > 0 ? '+' : '−'}${Math.abs(acc)}</span>`;
}
function noteHtml(n) {
  if (!n) return '';
  return `<span>${STR[lang].letters[n.letter] || n.letter}</span>${accSvg(n.acc)}`;
}

let shownNote = null;
function currentNote() { return $('note').querySelector('.nname:not(.leaving)'); }
function setNote(n) {
  const key = n ? `${lang}:${n.letter}:${n.acc}` : '';
  const old = currentNote();
  if (key === shownNote && old) return old;
  const first = shownNote === null;
  shownNote = key;
  const el = document.createElement('div');
  el.className = 'nname';
  el.innerHTML = noteHtml(n);
  el.style.color = curColor;
  el.style.opacity = first ? 1 : 0;
  $('note').appendChild(el);
  el.getBoundingClientRect();
  el.style.opacity = 1;
  if (old) { old.classList.add('leaving'); old.style.opacity = 0; setTimeout(() => old.remove(), 380); }
  return el;
}

function currentName() { return $('stage').querySelector('.pname:not(.leaving)'); }
function fitName(el) {
  el.style.fontSize = '';
  const span = el.firstChild, w = $('stage').clientWidth * 0.86;
  const base = parseFloat(getComputedStyle(el).fontSize);
  if (span && span.offsetWidth > w) el.style.fontSize = Math.floor(base * w / span.offsetWidth) + 'px';
}
function setName(name, pos) {
  const old = currentName();
  if (pos === shownPos && old) { old.firstChild.textContent = name; return; }
  const first = shownPos === null;
  shownPos = pos;
  const el = document.createElement('div');
  el.className = 'pname';
  el.innerHTML = '<span></span>';
  el.firstChild.textContent = name;
  el.style.color = curColor;
  el.style.opacity = first ? 1 : 0;
  $('stage').appendChild(el);
  fitName(el);
  el.getBoundingClientRect();
  el.style.opacity = 1;
  if (old) { old.classList.add('leaving'); old.style.opacity = 0; setTimeout(() => old.remove(), 380); }
}

function ang(k) { return (k - (kmin + kmax) / 2) / ((kmax - kmin) / 2) * SPAN; }
function pt(deg, r) { const a = (deg - 90) * Math.PI / 180; return [CX + r * Math.cos(a), CY + r * Math.sin(a)]; }
function arc(d0, d1, r) {
  const [x0, y0] = pt(d0, r), [x1, y1] = pt(d1, r);
  return `M${x0},${y0} A${r},${r} 0 ${Math.abs(d1 - d0) > 180 ? 1 : 0} 1 ${x1},${y1}`;
}
function drawDial() {
  let s = `<path d="${arc(-SPAN, SPAN, R)}" stroke="var(--line)" stroke-width="2" fill="none"/>`;
  s += `<path d="${arc(ang(-tol), ang(tol), R)}" stroke="var(--ok)" stroke-opacity=".35" stroke-width="22" fill="none"/>`;
  for (let k = kmin; k <= kmax + 1e-9; k += 0.5) {
    const major = Math.abs(k - Math.round(k)) < 1e-9, d = ang(k);
    const [x0, y0] = pt(d, R - (major ? 26 : 13)), [x1, y1] = pt(d, R + (major ? 6 : 0));
    s += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${k === 0 ? 'var(--accent)' : 'var(--dim)'}" stroke-width="${major ? 2.5 : 1.2}"/>`;
    if (major) {
      const [tx, ty] = pt(d, R - 50);
      s += `<text x="${tx}" y="${ty + 6}" fill="${k === 0 ? 'var(--accent)' : 'var(--dim)'}" font-size="19" text-anchor="middle">${k > 0 ? '+' + k : k}</text>`;
    }
  }
  const [lx, ly] = pt(-SPAN - 4, R - 95), [rx, ry] = pt(SPAN + 4, R - 95);
  s += `<text x="${lx + 30}" y="${ly}" fill="var(--dim)" font-size="14" text-anchor="middle">${T('flat')}</text>`;
  s += `<text x="${rx - 30}" y="${ry}" fill="var(--dim)" font-size="14" text-anchor="middle">${T('sharp')}</text>`;
  s += `<text x="${CX}" y="${CY - R + 85}" fill="var(--dim)" font-size="13" text-anchor="middle" letter-spacing="2">${T('koma')}</text>`;
  s += `<g id="needle"><line x1="${CX}" y1="${CY}" x2="${CX}" y2="${CY - R + 8}" stroke="var(--ink)" stroke-width="4" stroke-linecap="round"/>`;
  s += `<circle cx="${CX}" cy="${CY}" r="12" fill="var(--ink)"/></g>`;
  $('dial').innerHTML = s;
}

// Needle: readings are low-pass filtered, then drive a critically damped spring.
let SMOOTH_TAU = 0.12, SPRING_W = 9;
let filtered = 0, vel = 0, lastT = null;
function animate(ts) {
  const dt = lastT === null ? 0 : Math.min(0.05, (ts - lastT) / 1000);
  lastT = ts;
  filtered += (target - filtered) * (1 - Math.exp(-dt / SMOOTH_TAU));
  const steps = Math.max(1, Math.ceil(dt * SPRING_W / 0.2));   // sub-steps keep the spring stable
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const acc = SPRING_W * SPRING_W * (filtered - shown) - 2 * SPRING_W * vel;
    vel += acc * h;
    shown += vel * h;
  }
  if (!isFinite(shown) || !isFinite(vel)) { shown = filtered; vel = 0; }
  const clamped = Math.max(kmin - 0.15, Math.min(kmax + 0.15, shown));
  const n = $('needle');
  if (n) {
    n.setAttribute('transform', `rotate(${ang(clamped)} ${CX} ${CY})`);
    n.style.opacity = voiced ? 1 : 0.25;
    n.querySelectorAll('line, circle').forEach(e => {
      e.setAttribute('stroke', voiced ? curColor : 'var(--ink)');
      if (e.tagName === 'circle') e.setAttribute('fill', voiced ? curColor : 'var(--ink)');
    });
  }
  requestAnimationFrame(animate);
}

function applyConfig(c) {
  lastConfig = c;
  if (c.needle_tau > 0) SMOOTH_TAU = c.needle_tau;
  if (c.needle_spring > 0) SPRING_W = c.needle_spring;
  const fill = (sel, items, cur) => {
    sel.innerHTML = items.map(v => `<option ${v === cur ? 'selected' : ''}>${v}</option>`).join('');
  };
  const fillNone = (sel, items, cur) => {
    sel.innerHTML = `<option value="" ${cur ? '' : 'selected'}>${T('none')}</option>` +
      items.map(v => `<option ${v === cur ? 'selected' : ''}>${v}</option>`).join('');
  };
  fill($('ahenk'), c.ahenks, c.ahenk);
  fillNone($('makam'), c.makams, c.makam);       // makam and çeşni are separate modes
  fillNone($('cesni'), c.cesniler, c.cesni);
  fillNone($('cesniPerde'), c.cesni_perde_options, c.cesni_perde);   // only perdes where the çeşni fits
  $('cesniPerde').disabled = !c.cesni;
  $('diapason').value = c.diapason;
  $('tolerance').value = c.tolerance;
  $('gate').value = c.gate_db;
  $('hold').value = c.hold_ms;
  shownPos = null;
  [kmin, kmax] = c.koma_range; tol = c.tolerance;
  // Compact summary in the top bar, so the settings panel can stay closed on a phone
  $('modeLabel').textContent = [c.ahenk, c.makam || (c.cesni ? `${c.cesni}${c.cesni_perde ? ' · ' + c.cesni_perde : ''}` : '')]
    .filter(Boolean).join(' · ');
  $('base').textContent = `${T('base')}: ${c.base_freq} Hz`;
  $('err').className = c.notice && !c.error ? 'note' : '';
  $('err').textContent = c.error || c.notice || (demo ? T('demoOn') : '');
  drawDial();
  showHint();
}

// Shown when there is nothing to tune to (no makam, or a çeşni without its perde)
function showHint() {
  const c = lastConfig;
  if (!c || c.mode !== 'none') { $('octave').classList.remove('hint'); return false; }
  setName('—', -1e9);
  setNote(null);
  currentName().classList.add('idle');
  $('prev').textContent = ''; $('next').textContent = '';
  voiced = false; target = 0;
  ['freq', 'pfreq', 'koma', 'cents'].forEach(id => { $(id).textContent = '—'; $(id).style.color = ''; });
  $('octave').classList.add('hint');
  $('octave').textContent = c.cesni ? T('pickPerde') : T('pickMakam');
  return true;
}

const fmt = (v, d = 1) => (v > 0 ? '+' : '') + v.toFixed(d);

function onReading(d) {
  lastReading = d;
  if (Number.isFinite(d.level)) $('level').firstChild.style.width = Math.max(0, Math.min(100, (d.level + 70) / 60 * 100)) + '%';
  voiced = d.voiced;
  const cur = currentName();
  if (showHint()) return;
  if (!d.voiced) {
    if (cur) cur.classList.add('idle');
    const cn = currentNote(); if (cn) cn.classList.add('idle');
    return;
  }
  target = d.koma;
  curColor = pitchColor(d.koma);
  setName(d.perde, d.pos);
  const now = currentName();
  now.classList.remove('idle');
  now.style.color = curColor;
  const note = setNote(d.nota);
  note.classList.remove('idle');
  note.style.color = curColor;
  $('koma').style.color = curColor;
  $('prev').textContent = d.prev || '';
  $('next').textContent = d.next || '';
  $('octave').textContent = d.octave ? (d.octave > 0 ? T('up')(d.octave) : T('down')(-d.octave)) : '';
  $('freq').textContent = d.freq.toFixed(1) + ' Hz';
  $('pfreq').textContent = d.perde_freq.toFixed(1) + ' Hz';
  $('koma').textContent = fmt(d.koma, 2) + ' ' + T('komaUnit') + (d.over_range ? ' ⟂' : '');
  $('cents').textContent = fmt(d.cents);
}

// ---- Controls -----------------------------------------------------------------------------------
const num = id => parseFloat($(id).value);
$('ahenk').onchange = e => apply({ ahenk: e.target.value });
$('makam').onchange = e => apply({ makam: e.target.value });
$('cesni').onchange = e => apply({ cesni: e.target.value });
$('cesniPerde').onchange = e => apply({ cesni_perde: e.target.value });
$('diapason').onchange = () => apply({ diapason: num('diapason') });
$('tolerance').onchange = () => apply({ tolerance: num('tolerance') });
$('gate').onchange = () => apply({ gate_db: num('gate') });
$('hold').onchange = () => apply({ hold_ms: num('hold') });
const setLang = l => { if (!STR[l]) return; lang = l; store.set('makamTunerLang', lang); applyLang(); };
$('lang').onchange = e => setLang(e.target.value);
document.querySelectorAll('#start [data-lang]').forEach(b => { b.onclick = () => setLang(b.dataset.lang); });
$('reset').onclick = () => {
  store.del('makamTunerSettings');
  buildTuner(false);
  saveSettings();
  applyConfig(configDict());
};
const setPanel = open => {
  $('settings').hidden = !open;
  $('gear').setAttribute('aria-expanded', String(open));
  store.set('makamTunerPanel', open);
  if (lastReading) onReading(lastReading);          // refit the name to the new space
};
$('gear').onclick = () => setPanel($('settings').hidden);

$('go').onclick = async () => {
  $('startMsg').textContent = '';
  try {
    await startMic();
    $('start').hidden = true;
    keepAwake();
  } catch (e) {
    $('startMsg').textContent = (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) ? T('micDenied')
      : (e && e.message) || T('micNone');
  }
};
$('demo').onclick = () => { $('start').hidden = true; startDemo(); keepAwake(); };

// ---- Start-up -------------------------------------------------------------------------------------
(async () => {
  applyLang();
  // Settings panel: open by default on wide screens, closed on phones
  setPanel(store.get('makamTunerPanel', window.innerWidth >= 900));
  try {
    const r = await fetch('makam_data.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    rawData = await r.json();
    buildTuner(true);
  } catch (e) {
    $('startMsg').textContent = T('dataErr') + e.message;
    $('go').disabled = $('demo').disabled = true;
    return;
  }
  applyConfig(configDict());
  requestAnimationFrame(animate);
  if (new URLSearchParams(location.search).has('demo')) { $('start').hidden = true; startDemo(); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
