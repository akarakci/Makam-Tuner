// Nota page of the web app: live transcription into Turkish makam notation.
// Same engine as the Python app's /nota page (transcribe.js is a port of transcribe.py), running
// on this device's microphone, with the tuner's microphone, Çalgı, Eşik, ahenk and makam.

import { loadData, Tuner } from './theory.js';
import { yin, rmsDb, PitchSmoother } from './pitch.js';
import { Transcriber, loadUsuller, toMusicXML, FREE } from './transcribe.js';
import { G } from './glyphs.js';

const $ = id => document.getElementById(id);
const STR = {
  tr: { tuner: '← Akort', del: 'Sil', undo: '↶ Geri al', autoLen: 'Oto', editAuto: 'süre otomatik', editSet: 'süre elle', pdf: 'PDF', practiceOff: '▶ Metronom', practiceOn: '■ Metronom', freeName: 'Serbest (Taksim)', resetNota: 'Nota ayarlarını sıfırla', micDenied: 'Mikrofon izni verilmedi. Tarayıcı ayarlarından bu siteye mikrofon izni verin.', micNone: 'Mikrofon bulunamadı.', dataErr: 'makam_data.json okunamadı: ', demoOn: 'Deneme modu: sentetik ses', rec: '● Kaydet', stop: '■ Durdur', clear: 'Temizle', export: 'MusicXML indir',
        ahenk: 'Ahenk', makam: 'Makam', usul: 'Usul', tempo: 'Tempo', tap: 'Vur', quantum: 'En kısa nota',
        countin: 'Giriş ölçüsü', metro: 'Metronom', names: 'Perde adları', donanim: 'Donanım',
        donAuto: 'Makamdan', donNone: 'Yok', minNote: 'En kısa perde (ms)', gap: 'Sessizlik (ms)',
        split: 'Dil vuruşu (dB)', latency: 'Gecikme (ms)', offset: 'Izgara kaydır (ms)',
        fill: 'Nefes boşluklarını doldur', lang: 'Dil', diziler: 'Diziler', makamlar: 'Makamlar',
        cesniMode: 'Çeşni: ', none: '— yok —', countdown: 'Giriş', notes: 'nota',
        empty: 'Usulü ve tempoyu seçin, <b>Kaydet</b>\'e basın ve metronomun giriş ölçüsünden sonra çalmaya başlayın.<br>Çaldığınız perdeler, seçili makama göre Arel-Ezgi-Uzdilek nazariyatıyla yazılır.',
        hint: '<kbd>Boşluk</kbd> kaydı başlatır/durdurur, <kbd>T</kbd> tempo vurur, <kbd>M</kbd> metronomu kayıt olmadan çalar/durdurur. Kayıttan sonra tempo, usul, en kısa nota ve ızgara kaydırma değişirse nota yeniden yazılır. Kayıttan sonra bir notaya dokunarak perdesini, süresini değiştirebilir ya da silebilirsiniz (klavyede ↑ ↓ perde, ← → nota seçer, 1–8 süre, 0 otomatik süre, Sil, Ctrl/Cmd+Z geri al); düzeltmeler MusicXML ve PDF\'e de geçer. Metronomu kulaklıkla dinleyin; hoparlörden gelen tık mikrofona karışabilir. Rast her ahenkte Sol (G4) olarak yazılır. <b>Esnek tempo</b> açıkken metronom yalnızca giriş ölçüsünü çalar; sonra nota sizin hızlanıp yavaşlamanızı izler. Taksim için usul menüsünden <b>Serbest (taksim)</b>\'i seçin; kayıttan sonra <b>Referans</b> değiştirilerek nota değerleri hızlandırılıp yavaşlatılabilir.',
        letters: { do: 'Do', re: 'Re', mi: 'Mi', fa: 'Fa', sol: 'Sol', la: 'La', si: 'Si' },
        micErr: 'Mikrofon hatası',
        ref: 'Referans ♪ (ms)', breath: 'Nefes arası (ms)', auto: 'otomatik',
        flex: 'Esnek tempo', follow: 'Tempo takibi (0–1)',
        emptyFree: '<b>Serbest (Taksim)</b>: metronom ve usul yok. <b>Kaydet</b>\'e basın ve çalın.<br>En sık çaldığınız nota uzunluğu sekizlik (♪) olarak yazılır; nefesler cümleleri ayırır (virgül ve kesik çizgi), çok uzun tutulan perdelere durak (𝄐) konur.' },
  en: { tuner: '← Tuner', del: 'Delete', undo: '↶ Undo', autoLen: 'Auto', editAuto: 'automatic length', editSet: 'length set', pdf: 'PDF', practiceOff: '▶ Metronome', practiceOn: '■ Metronome', freeName: 'Serbest (Taksim)', resetNota: 'Reset Nota settings', micDenied: 'Microphone permission was denied. Allow the microphone for this site in the browser settings.', micNone: 'No microphone found.', dataErr: 'Could not read makam_data.json: ', demoOn: 'Demo mode: synthetic sound', rec: '● Record', stop: '■ Stop', clear: 'Clear', export: 'Download MusicXML',
        ahenk: 'Ahenk', makam: 'Makam', usul: 'Usul', tempo: 'Tempo', tap: 'Tap', quantum: 'Shortest note',
        countin: 'Count-in bars', metro: 'Metronome', names: 'Perde names', donanim: 'Key signature',
        donAuto: 'From makam', donNone: 'None', minNote: 'Shortest perde (ms)', gap: 'Silence (ms)',
        split: 'Tonguing (dB)', latency: 'Latency (ms)', offset: 'Shift grid (ms)',
        fill: 'Fill breath gaps', lang: 'Language', diziler: 'Scales', makamlar: 'Makams',
        cesniMode: 'Çeşni: ', none: '— none —', countdown: 'Count-in', notes: 'notes',
        empty: 'Choose the usul and tempo, press <b>Record</b>, and start playing after the metronome\'s count-in bar.<br>The perdes you play are written in Arel-Ezgi-Uzdilek notation for the chosen makam.',
        hint: '<kbd>Space</kbd> starts/stops recording, <kbd>T</kbd> taps the tempo, <kbd>M</kbd> starts/stops the metronome without recording. After recording, changing the tempo, usul, shortest note or grid shift rewrites the score. After recording, tap a note to change its perde or length, or delete it (keys: ↑ ↓ perde, ← → next/previous note, 1–8 length, 0 automatic length, Delete, Ctrl/Cmd+Z undo); edits go into the MusicXML and PDF too. Use headphones for the metronome; clicks from a speaker can leak into the microphone. Rast is written as Sol (G4) in every ahenk. With <b>Flexible tempo</b> on, the metronome plays only the count-in; after that the score follows you as you speed up and slow down. For a taksim, choose <b>Serbest (taksim)</b> in the usul menu; after recording, change the <b>Reference</b> to write the notes with longer or shorter values.',
        letters: { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' },
        micErr: 'Microphone error',
        ref: 'Reference ♪ (ms)', breath: 'Breath gap (ms)', auto: 'auto',
        flex: 'Flexible tempo', follow: 'Tempo following (0–1)',
        emptyFree: '<b>Serbest (Taksim)</b>: no metronome, no usul. Press <b>Record</b> and play.<br>Your most frequent note length is written as an eighth (♪); breaths separate the phrases (comma and dashed bar line), and very long notes get a fermata (𝄐).' },
};
// ---- settings remembered on this device (same storage as the tuner page) ---------------------
const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ } },
};
let lang = store.get('makamTunerLang', 'tr');
if (!STR[lang]) lang = 'tr';
const T = k => STR[lang][k];
const CHANGES = 'makamTunerChanges';        // the tuner's remembered changes (ahenk, makam, mic, Çalgı…)
const NOTA = 'makamNotaSettings';           // Nota settings changed on this device

let score = null, config = null, recording = false;
let metroOn = store.get('makamNotaMetro', true);
let showNames = store.get('makamNotaNames', false);

// ---- small helpers -----------------------------------------------------------------
const S = 10;                       // staff space in px
const K = S / 250;                  // font units -> px
function glyph(name, x, y, fill, scale = 1) {
  const g = G[name];
  return `<path d="${g.d}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(K * scale).toFixed(4)} ${(-K * scale).toFixed(4)})" fill="${fill}"/>`;
}
const ACC_GLYPH = { '-8': 'accidentalBuyukMucennebFlat', '-5': 'accidentalKucukMucennebFlat',
  '-4': 'accidentalBakiyeFlat', '-1': 'accidentalKomaFlat', '0': 'accidentalNatural',
  '1': 'accidentalKomaSharp', '4': 'accidentalBakiyeSharp', '5': 'accidentalKucukMucennebSharp',
  '8': 'accidentalBuyukMucennebSharp' };
const accWidth = a => ACC_GLYPH[a] ? G[ACC_GLYPH[a]].w * K + 0.35 * S : 2.0 * S;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function accInline(acc) {           // accidental next to a solfège name (header readout)
  if (!acc) return '';
  const g = G[ACC_GLYPH[acc]];
  if (!g) return `<span style="font-size:.8em">${acc > 0 ? '+' : '−'}${Math.abs(acc)}</span>`;
  return `<svg viewBox="-20 -420 ${g.w + 40} 840" fill="currentColor"><path d="${g.d}" transform="scale(1 -1)"/></svg>`;
}

// ---- staff geometry ------------------------------------------------------------------
const STEPS = 'CDEFGAB';
const diat = (step, oct) => oct * 7 + STEPS.indexOf(step);       // B4 = 34 (middle line)
const KEY_POS = { flat: { B: 34, E: 37, A: 33, D: 36, G: 32, C: 35, F: 31 },
                  sharp: { F: 38, C: 35, G: 39, D: 36, A: 33, E: 37, B: 34 } };
const SYS_TOP = 5 * S;
const sysH = () => (showNames ? 17 : 14) * S;     // perde names need room below the staff
let printWidth = null;                           // set while drawing the score for printing
const LEVELS = { eighth: 1, '16th': 2, '32nd': 3 };
const REST_GLYPH = { whole: 'restWhole', half: 'restHalf', quarter: 'restQuarter', eighth: 'rest8th',
                     '16th': 'rest16th', '32nd': 'rest32nd' };

function elWidth(el, qq) {
  if (el.measure_rest) return 5 * S;
  let w = S * (1.5 + 2.3 * Math.sqrt(el.len / qq));
  if (el.kind === 'note' && el.show_acc !== null && el.show_acc !== undefined) w += accWidth(el.show_acc);
  if (el.dots) w += 0.8 * S;
  return w;
}

function render() {
  const svg = $('score');
  const sc = score;
  $('title').textContent = sc ? (sc.title || '') : '';
  $('subtitle').innerHTML = !sc ? '' : sc.free
    ? esc(`${sc.usul.name}${sc.ref_ms ? `  ·  ♪ ≈ ${sc.ref_ms} ms` : ''}  ·  ${sc.ahenk}`)
    : esc(`${sc.usul.name} (${sc.usul.beats}/${sc.usul.unit})  ·  ${tempoMark(sc)}  ·  ${sc.ahenk}`);
  const hasNotes = sc && sc.measures.length;
  $('empty').style.display = hasNotes ? 'none' : '';
  $('empty').innerHTML = sc && sc.free ? T('emptyFree') : T('empty');
  if (!hasNotes) { svg.innerHTML = ''; svg.setAttribute('height', 0); return; }

  const CW = printWidth || svg.clientWidth || 1000;
  const W = Math.max(CW, 640);       // phones: draw at 640 px and scale down to fit
  const qq = sc.quantum / 4;                 // quanta per quarter
  const mlen = sc.measure_len;
  const nowQ = sc.now_q;
  // what to draw in each measure (future rests of the live measure are left out)
  const meas = sc.measures.map((m, mi) => m.filter(el =>
    !(nowQ !== null && el.kind === 'rest' && mi * mlen + el.pos >= nowQ)));

  const keyW = sc.key.length * 1.3 * S;
  const headerW = (first) => 4.2 * S + keyW + (first && !sc.free ? 3.2 * S : 0) + 0.8 * S;
  const mWidths = meas.map(m => 1.4 * S + m.reduce((a, el) => a + elWidth(el, qq), 0) + 0.4 * S);

  // pack measures into systems
  const systems = [];
  let cur = [], used = 0;
  meas.forEach((m, i) => {
    const avail = W - headerW(systems.length === 0) - 2;
    if (cur.length && used + mWidths[i] > avail) { systems.push(cur); cur = []; used = 0; }
    cur.push(i); used += mWidths[i];
  });
  if (cur.length) systems.push(cur);

  const ink = 'var(--paper-ink)', dim = 'var(--paper-dim)', live = 'var(--live)';
  let out = '';
  const heads = [];          // for ties: {mi, idx, x, y, sys, up}
  systems.forEach((sysM, si) => {
    const top = SYS_TOP + si * sysH();
    const y = d => top + (38 - d) * S / 2;
    const first = si === 0;
    const last = si === systems.length - 1;
    const hw = headerW(first);
    const natural = sysM.reduce((a, i) => a + mWidths[i], 0);
    const stretch = last ? 1 : Math.max(1, (W - hw - 2) / natural);
    const right = last ? hw + natural : W - 2;

    // staff lines
    for (let l = 0; l < 5; l++) out += `<line x1="0" x2="${right}" y1="${y(30 + 2 * l)}" y2="${y(30 + 2 * l)}" stroke="${ink}" stroke-width="1"/>`;
    out += `<line x1="0.5" x2="0.5" y1="${y(38)}" y2="${y(30)}" stroke="${ink}" stroke-width="1"/>`;
    out += glyph('gClef', 0.6 * S, y(32), ink);
    let x = 3.6 * S;
    sc.key.forEach(k => {
      const pos = (k.acc < 0 ? KEY_POS.flat : KEY_POS.sharp)[k.step];
      if (ACC_GLYPH[k.acc]) out += glyph(ACC_GLYPH[k.acc], x, y(pos), ink);
      x += 1.3 * S;
    });
    if (first && !sc.free) {
      x += 0.3 * S;
      const digits = (n, d) => String(n).split('').map((c, i, a) => glyph('timeSig' + c, x + (i - (a.length - 1) / 2) * 1.7 * S - 0.85 * S + 1.1 * S, y(d), ink)).join('');
      out += digits(sc.usul.beats, 36) + digits(sc.usul.unit, 32);
      x += 2.9 * S;
    }
    if (!sc.free) out += `<text x="2" y="${y(38) - 2.6 * S}" font-size="10" fill="${dim}" font-family="Georgia, serif">${sysM[0] + 1}</text>`;
    x = hw;

    sysM.forEach(mi => {
      const m = meas[mi];
      let ex = x + 1.4 * S * stretch;
      const placed = [];
      m.forEach(el => {
        const w = elWidth(el, qq) * stretch;
        placed.push({ el, x: ex, w });
        ex += w;
      });
      // noteheads, accidentals, ledgers, dots, rests
      placed.forEach(p => {
        const el = p.el, color = el.live ? live : (el.nid !== undefined && el.nid !== null && el.nid === selNid) ? SEL : ink;
        if (el.kind === 'rest') {
          if (el.measure_rest) {
            const mx = x + (mWidths[mi] * stretch) / 2 - 0.6 * S;
            out += glyph('restWhole', mx, y(36), dim);
          } else {
            const ry = el.type === 'whole' ? y(36) : y(34);
            out += glyph(REST_GLYPH[el.type], p.x, ry, ink);
            if (el.dots) out += glyph('augmentationDot', p.x + G[REST_GLYPH[el.type]].w * K + 0.4 * S, y(35), ink);
          }
          return;
        }
        const d = diat(el.step, el.octave);
        let hx = p.x;
        if (el.show_acc !== null && el.show_acc !== undefined) {
          if (ACC_GLYPH[el.show_acc]) out += glyph(ACC_GLYPH[el.show_acc], hx, y(d), color);
          else out += `<text x="${hx + 1.7 * S}" y="${y(d) + 4.5}" font-size="13" font-weight="600" text-anchor="end" fill="${color}" font-family="Georgia, serif">${el.show_acc > 0 ? '+' : '−'}${Math.abs(el.show_acc)}</text>`;
          hx += accWidth(el.show_acc);
        }
        const headName = el.type === 'whole' ? 'noteheadWhole' : el.type === 'half' ? 'noteheadHalf' : 'noteheadBlack';
        const headW = G[headName].w * K;
        for (let l = 28; l >= d; l -= 2) out += `<line x1="${hx - 0.4 * S}" x2="${hx + headW + 0.4 * S}" y1="${y(l)}" y2="${y(l)}" stroke="${ink}" stroke-width="1.2"/>`;
        for (let l = 40; l <= d; l += 2) out += `<line x1="${hx - 0.4 * S}" x2="${hx + headW + 0.4 * S}" y1="${y(l)}" y2="${y(l)}" stroke="${ink}" stroke-width="1.2"/>`;
        const tip = `${el.perde}${el.dev ? ` (${el.dev > 0 ? '+' : ''}${el.dev} koma)` : ''}${el.secs ? ` · ${el.secs} s` : ''}`;
        const hit = el.nid !== undefined && el.nid !== null && !recording
          ? ` class="nh" data-nid="${el.nid}"><rect x="${hx - 5}" y="${y(d) - 9}" width="${headW + 10}" height="18" fill="transparent"/` : '';
        out += `<g${hit}><title>${esc(tip)}</title>${glyph(headName, hx, y(d), color)}</g>`;
        if (el.dots) out += glyph('augmentationDot', hx + headW + 0.35 * S, y(d % 2 === 0 ? d + 1 : d), color);
        if (el.fermata) out += glyph('fermataAbove', hx + headW / 2 - G.fermataAbove.w * K / 2, Math.min(y(38) - 1.0 * S, y(d) - 4.4 * S), color);
        if (el.breath) out += glyph('breathMarkComma', p.x + p.w - 0.9 * S, y(38) - 0.6 * S, color);
        p.hx = hx; p.hw = headW; p.d = d; p.color = color;
        p.up = d < 34;
        if (showNames && !el.tie_stop) {
          const row = placed.filter(q => q.el.kind === 'note' && !q.el.tie_stop).indexOf(p) % 2;
          out += `<text x="${hx + headW / 2}" y="${top + 10 * S + row * 1.25 * S}" font-size="9.5" text-anchor="middle" fill="${el.live ? live : dim}">${esc(el.perde)}</text>`;
        }
        heads.push({ mi, el, x: hx, w: headW, y: y(d), si, p });
      });

      // beams: one stem direction for the group, from the average position
      const groups = {};
      placed.forEach(p => { if (p.el.beam) (groups[p.el.beam] = groups[p.el.beam] || []).push(p); });
      Object.values(groups).forEach(g => {
        const avg = g.reduce((a, p) => a + p.d, 0) / g.length;
        g.forEach(p => { p.up = avg < 34; p.beamed = true; });
      });
      // stems & flags (unbeamed)
      placed.forEach(p => {
        if (p.el.kind !== 'note' || p.el.type === 'whole' || p.beamed) return;
        const yy = y(p.d);
        const len = Math.max(3.5 * S, Math.abs(yy - y(34)));
        if (p.up) {
          const sx = p.hx + p.hw - 0.06 * S, y0 = yy - 0.17 * S, y1 = yy - len;
          out += `<line x1="${sx}" x2="${sx}" y1="${y0}" y2="${y1}" stroke="${p.color}" stroke-width="1.2"/>`;
          if (LEVELS[p.el.type]) out += glyph({ 1: 'flag8thUp', 2: 'flag16thUp', 3: 'flag32ndUp' }[LEVELS[p.el.type]], sx - 0.6, y1, p.color);
          p.stemEnd = y1;
        } else {
          const sx = p.hx + 0.06 * S, y0 = yy + 0.17 * S, y1 = yy + len;
          out += `<line x1="${sx}" x2="${sx}" y1="${y0}" y2="${y1}" stroke="${p.color}" stroke-width="1.2"/>`;
          if (LEVELS[p.el.type]) out += glyph({ 1: 'flag8thDown', 2: 'flag16thDown', 3: 'flag32ndDown' }[LEVELS[p.el.type]], sx - 0.6, y1, p.color);
          p.stemEnd = y1;
        }
      });
      // beamed groups
      Object.values(groups).forEach(g => {
        const up = g[0].up;
        const sxs = g.map(p => up ? p.hx + p.hw - 0.06 * S : p.hx + 0.06 * S);
        const ys = g.map(p => y(p.d));
        const x0 = sxs[0], xN = sxs[sxs.length - 1];
        let slope = xN > x0 ? 0.5 * (ys[ys.length - 1] - ys[0]) / (xN - x0) : 0;
        slope = Math.max(-0.18, Math.min(0.18, slope));
        const maxLv = Math.max(...g.map(p => LEVELS[p.el.type] || 1));
        const minStem = 3.2 * S + (maxLv - 1) * 0.5 * S;
        let b0 = up ? Math.min(...ys.map((yy, i) => yy - minStem - slope * (sxs[i] - x0)))
                    : Math.max(...ys.map((yy, i) => yy + minStem - slope * (sxs[i] - x0)));
        // keep beams near the staff for very high or low groups
        if (up) b0 = Math.min(b0, y(34) - slope * 0); else b0 = Math.max(b0, y(34));
        const by = xx => b0 + slope * (xx - x0);
        const color = g.some(p => p.el.live) ? live : ink;
        g.forEach((p, i) => out += `<line x1="${sxs[i]}" x2="${sxs[i]}" y1="${ys[i] + (up ? -0.17 : 0.17) * S}" y2="${by(sxs[i])}" stroke="${p.color}" stroke-width="1.2"/>`);
        const beam = (xa, xb, lv) => {
          const off = (up ? 1 : -1) * lv * 0.75 * S, th = (up ? 1 : -1) * 0.5 * S;
          const ya = by(xa) + off, yb = by(xb) + off;
          return `<path d="M${xa - 0.6} ${ya} L${xb + 0.6} ${yb} L${xb + 0.6} ${yb + th} L${xa - 0.6} ${ya + th} Z" fill="${color}"/>`;
        };
        out += beam(x0, xN, 0);
        for (let lv = 2; lv <= maxLv; lv++) {
          g.forEach((p, i) => {
            if ((LEVELS[p.el.type] || 1) < lv) return;
            const nxt = g[i + 1] && (LEVELS[g[i + 1].el.type] || 1) >= lv;
            const prv = g[i - 1] && (LEVELS[g[i - 1].el.type] || 1) >= lv;
            if (nxt) out += beam(sxs[i], sxs[i + 1], lv - 1);
            else if (!prv) {                       // partial beam (hook)
              const toLeft = i === g.length - 1;
              out += beam(toLeft ? sxs[i] - 0.9 * S : sxs[i], toLeft ? sxs[i] : sxs[i] + 0.9 * S, lv - 1);
            }
          });
        }
      });

      x += mWidths[mi] * stretch;
      const bar = sc.bars ? sc.bars[mi] : (!recording && mi === meas.length - 1 ? 'final' : 'single');
      if (bar === 'none') {
        // a taksim phrase continuing on the next piece: no bar line
      } else if (bar === 'dashed') {
        out += `<line x1="${x - 0.5}" x2="${x - 0.5}" y1="${y(38)}" y2="${y(30)}" stroke="${ink}" stroke-width="1" stroke-dasharray="4 3"/>`;
      } else if (bar === 'final') {
        out += `<line x1="${x - 4.5}" x2="${x - 4.5}" y1="${y(38)}" y2="${y(30)}" stroke="${ink}" stroke-width="1"/>`;
        out += `<line x1="${x - 1.5}" x2="${x - 1.5}" y1="${y(38)}" y2="${y(30)}" stroke="${ink}" stroke-width="3"/>`;
      } else {
        out += `<line x1="${x - 0.5}" x2="${x - 0.5}" y1="${y(38)}" y2="${y(30)}" stroke="${ink}" stroke-width="1"/>`;
      }
      // playhead in the live measure
      if (nowQ !== null && nowQ >= mi * mlen && nowQ < (mi + 1) * mlen) {
        const ph = placed.find(p => mi * mlen + p.el.pos + p.el.len > nowQ);
        const px = ph ? ph.x + ph.w * Math.min(1, (nowQ - mi * mlen - ph.el.pos) / ph.el.len) : ex;
        out += `<line x1="${px}" x2="${px}" y1="${y(40)}" y2="${y(28)}" stroke="var(--rec)" stroke-width="1.5" opacity=".7"/>`;
      }
    });
  });

  // ties: from a note to the next note, across measures and systems
  heads.forEach((h, i) => {
    if (!h.el.tie_start) return;
    const n = heads[i + 1];
    const below = h.p.up !== false;
    const dy = below ? 1 : -1;
    const arc = (x1, x2, yy) => {
      const mx = (x1 + x2) / 2, hgt = Math.min(1.4 * S, 0.3 * S + (x2 - x1) * 0.08);
      const y0 = yy + dy * 0.55 * S;
      return `<path d="M${x1} ${y0} Q${mx} ${y0 + dy * hgt} ${x2} ${y0} Q${mx} ${y0 + dy * (hgt - 0.22 * S)} ${x1} ${y0} Z" fill="${h.p.color}"/>`;
    };
    if (n && n.si === h.si) out += arc(h.x + h.w * 0.8, n.x + n.w * 0.2, h.y);
    else {
      out += arc(h.x + h.w * 0.8, h.x + h.w + 2.2 * S, h.y);
      if (n) out += arc(n.x - 2.2 * S, n.x + n.w * 0.2, n.y);
    }
  });

  const height = SYS_TOP + systems.length * sysH();
  svg.dataset.systems = systems.length;
  svg.dataset.w = W;
  svg.setAttribute('viewBox', `0 0 ${W} ${height}`);
  svg.setAttribute('height', Math.round(height * CW / W));
  svg.innerHTML = out;
}

function tempoMark(sc) {
  const sym = { 2: '𝅗𝅥', 4: '♩', 8: '♪', 16: '𝅘𝅥𝅯' }[sc.usul.unit] || '♩';
  const tt = sc.tempo_track;
  if (sc.settings.flex && tt) return `${sym} ≈ ${tt.median} (${tt.min}–${tt.max})`;
  return `${sym} = ${Math.round(sc.settings.tempo)}`;
}

// ---- engine: tuner + transcriber, no server ---------------------------------------------------
let rawData = null, tuner = null, tr = null, gateDb = -50, instrument = 'ney', errorText = '';
const smoother = new PitchSmoother(5);
const now = () => performance.now() / 1000;
const serverNow = now;                      // the drawing code's clock

function setInstrument(v) {
  instrument = v === 'strings' ? 'strings' : 'ney';
  smoother.undertoneRules = instrument === 'ney';
  smoother.reset();
}

function build() {
  const data = loadData(rawData);
  tuner = new Tuner(data);
  gateDb = data.defaults.threshold_db;
  smoother.strict = data.defaults.octave_guard === 'strict';
  setInstrument(data.defaults.instrument);
  const s = store.get(CHANGES, null) || {};
  const tryIt = kw => { try { tuner.configure(kw); } catch (e) { /* no longer valid in the data */ } };
  if (s.ahenk !== undefined) tryIt({ ahenk: s.ahenk });
  if (s.diapason !== undefined) tryIt({ diapason: s.diapason });
  if (Number.isFinite(s.gate_db)) gateDb = s.gate_db;
  if (s.octave_guard === 'normal' || s.octave_guard === 'strict') smoother.strict = s.octave_guard === 'strict';
  if (s.instrument === 'ney' || s.instrument === 'strings') setInstrument(s.instrument);
  const sel = s.selection;
  if (sel) {
    if (sel.makam) tryIt({ makam: sel.makam });
    else if (sel.cesni) { tryIt({ cesni: sel.cesni }); if (sel.cesni_perde) tryIt({ cesniPerde: sel.cesni_perde }); }
  }
  tr = new Transcriber(loadUsuller(rawData));
  try { tr.configure(store.get(NOTA, {}) || {}); } catch (e) { /* a saved value is no longer valid */ }
}

function configDict() {
  const t = tuner;
  return {
    ahenks: t.data.order.ahenks, ahenk: t.ahenk, makam: t.makam, cesni: t.cesni, cesni_perde: t.cesniPerde,
    diziler: t.data.order.makams.filter(n => t.data.makams.get(n).type === 'dizi'),
    makamlar: t.data.order.makams.filter(n => t.data.makams.get(n).type !== 'dizi'),
    labels_en: Object.fromEntries([...t.data.makams.values()].filter(m => m.nameEn).map(m => [m.name, m.nameEn])),
    error: errorText,
  };
}

/** Ahenk / makam: shared with the tuner page, as in the Python app. */
function configureTuner(kw) {
  try { tuner.configure(kw); } catch (e) { $('msg').textContent = e.message; return; }
  const o = store.get(CHANGES, {}) || {};
  if (kw.ahenk !== undefined) o.ahenk = tuner.ahenk;
  if (kw.makam !== undefined) o.selection = { makam: tuner.makam, cesni: tuner.cesni, cesni_perde: tuner.cesniPerde };
  store.set(CHANGES, o);
  applyConfig(configDict());
  refreshScore();
}

function setting(obj) {
  try { tr.configure(obj); } catch (e) { $('msg').textContent = e.message; applyScore(getScore()); return; }
  $('msg').textContent = '';
  store.set(NOTA, { ...(store.get(NOTA, {}) || {}), ...obj });
  applyScore(getScore());
}
const getScore = () => tr.score(tuner, now());
function refreshScore() { applyScore(getScore()); }

// ---- microphone (as on the tuner page) and the demo -----------------------------------------------
const FRAME = 2048;
let audio = null, analyser = null, frameTimer = null, micOn = false, lastVoiced = 0, lastShown = 0;
let demo = new URLSearchParams(location.search).has('demo');
// Opened from the tuner (inside its frame): use the tuner's running microphone and audio
const embedded = window.parent !== window && new URLSearchParams(location.search).has('embedded');
function shared() {
  try { return embedded && window.parent.makamShared ? window.parent.makamShared() : null; } catch (e) { return null; }
}
let sharedStream = null, source = null;
function connectShared(sh) {
  audio = sh.audioCtx;
  if (!analyser || analyser.context !== audio) {
    analyser = audio.createAnalyser();
    analyser.fftSize = FRAME;
    analyser.smoothingTimeConstant = 0;
  }
  if (source) { try { source.disconnect(); } catch (e) { /* already gone */ } }
  source = audio.createMediaStreamSource(sh.stream);
  source.connect(analyser);
  sharedStream = sh.stream;
}

async function openStream(deviceId) {
  const constraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
  if (deviceId) constraints.deviceId = { exact: deviceId };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: constraints });
  } catch (e) {
    if (deviceId && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) return openStream('');
    throw e;
  }
}

function ensureAudio() {
  if (!audio) { const sh = shared(); audio = sh ? sh.audioCtx : new (window.AudioContext || window.webkitAudioContext)(); }
  if (audio.state === 'suspended') audio.resume();
}

/** Start listening: the microphone (or the demo). Must run from a tap or click. */
async function startInput() {
  const sh = shared();
  if (sh && sh.demo) demo = true;
  if (sh && sh.stream && !demo) {                    // the tuner's microphone
    if (sh.stream !== sharedStream) connectShared(sh);
    if (!micOn) {
      const buf = new Float32Array(FRAME);
      frameTimer = setInterval(() => { analyser.getFloatTimeDomainData(buf); analyse(buf, audio.sampleRate); }, 1000 / 45);
      micOn = true;
    }
    return true;
  }
  ensureAudio();
  if (micOn) return true;
  if (demo) { startDemo(); micOn = true; return true; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $('msg').textContent = T('micNone'); return false; }
  try {
    const stream = await openStream((store.get(CHANGES, {}) || {}).device || '');
    analyser = audio.createAnalyser();
    analyser.fftSize = FRAME;
    analyser.smoothingTimeConstant = 0;
    audio.createMediaStreamSource(stream).connect(analyser);
  } catch (e) {
    $('msg').textContent = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? T('micDenied') : (e && e.message) || T('micNone');
    return false;
  }
  const buf = new Float32Array(FRAME);
  frameTimer = setInterval(() => { analyser.getFloatTimeDomainData(buf); analyse(buf, audio.sampleRate); }, 1000 / 45);
  micOn = true;
  return true;
}

function analyse(frame, sampleRate) {
  const t = now(), level = rmsDb(frame);
  if (level < gateDb) { smoother.reset(); onFrame(t, null, level); return; }
  const { freq, confidence, halfFit } = yin(frame, sampleRate, 80, 2000, 0.15, instrument === 'ney');
  if (freq === null || confidence < 0.7) { onFrame(t, null, level); return; }
  onFrame(t, smoother.push(freq, halfFit), level);
}

function onFrame(t, freq, level) {
  tr.feed(t, freq, level, tuner);
  if (freq !== null) lastVoiced = t;
  if (t - lastShown < 0.06) return;                       // the readout needs ~15 updates a second
  lastShown = t;
  if (freq !== null) liveReadout(tuner.analyze(freq));
  else if (t - lastVoiced > 0.25) liveReadout({ voiced: false });
}

// Demo (?demo): a synthetic ney playing a tune on the usul's beat, drifting a little, or a taksim
const SIM_TUNE = [[0, 1], [1, 1], [2, 2], [3, 0.5], [2, 0.5], [1, 1], [0, 2],
  [2, 1.5], [3, 0.5], [4, 1], [3, 1], [2, 1], [1, 1], [0, 2], [null, 2]];
const SIM_TAKSIM = [[0, .32], [1, .3], [2, .62], [1, .16], [2, .16], [3, .34], [2, 1.6], [null, .5],
  [2, .3], [3, .28], [4, .3], [5, .9], [4, .15], [3, .15], [4, .3], [3, .31], [2, .3], [1, 2.4],
  [null, .7], [3, .6], [2, .29], [1, .3], [0, 3.5], [null, 1.2]];
function demoFreq(t) {
  const c = tuner.candidates;
  if (!c.length || !tr.recording || tr.t0 === null) return null;
  let rel = t - tr.t0;
  if (rel < 0) return null;
  const mid = Math.floor(c.length / 2) - 3, pick = (deg, r) => c[((mid + deg) % c.length + c.length) % c.length][1] * 2 ** (0.4 * Math.sin(r * 20) * 22.64 / 1200);
  const walk = (seq, x, unit) => {
    x %= seq.reduce((a, [, d]) => a + d * unit, 0);
    for (const [deg, d] of seq) {
      if (x < d * unit) return deg === null || x > d * unit - 0.06 ? null : pick(deg, x);
      x -= d * unit;
    }
    return null;
  };
  if (tr.free) return walk(SIM_TAKSIM, rel, 1);
  if (tr.settings.flex) rel += 0.5 * Math.sin(rel / 4);       // a player drifting ±12% around the tempo
  return walk(SIM_TUNE, rel, 60 / tr.settings.tempo);
}
function startDemo() {
  const sr = 48000, buf = new Float32Array(FRAME);
  let phase = 0, seed = 1;
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  frameTimer = setInterval(() => {
    const f = demoFreq(now());
    for (let i = 0; i < FRAME; i++) {
      buf[i] = 0.02 * noise();
      if (f) { const p = phase + 2 * Math.PI * f * i / sr; buf[i] += 0.3 * Math.sin(p) + 0.12 * Math.sin(2 * p); }
    }
    if (f) phase = (phase + 2 * Math.PI * f * (sr / 45) / sr) % (2 * Math.PI);
    analyse(buf, sr);
  }, 1000 / 45);
}

// Keep the screen on while recording
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen');
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* not supported or refused */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && recording) { keepAwake(true); if (audio && audio.state === 'suspended') audio.resume(); }
});

function applyScore(j) {
  if (!j) return;
  score = j;
  recording = j.recording;
  const s = j.settings;
  const set = (id, v) => { const el = $(id); if (el && document.activeElement !== el) el.value = v; };
  $('usul').innerHTML = j.usuller.map(u => `<option value="${esc(u)}" ${u === s.usul ? 'selected' : ''}>${esc(u === FREE ? T('freeName') : u)}</option>`).join('');
  set('tempo', Math.round(s.tempo)); set('quantum', String(s.quantum)); set('countin', String(s.countin));
  set('donanim', s.donanim);
  ['min_note_ms', 'gap_ms', 'split_db', 'latency_ms', 'offset_ms'].forEach(k => set(k, s[k]));
  $('fill_gaps').checked = s.fill_gaps;
  $('flex').checked = s.flex;
  set('follow', s.follow);
  $('tempoLabel').textContent = j.free ? T('tempo') : `${T('tempo')} (${{ 2: '𝅗𝅥', 4: '♩', 8: '♪', 16: '𝅘𝅥𝅯' }[j.usul.unit]})`;
  [...$('quantum').options].forEach(o => { o.disabled = +o.value < j.usul.unit; });
  const free = !!j.free;
  $('tempo').disabled = $('tap').disabled = $('countin').disabled = free;
  $('tempo').closest('label').classList.toggle('off', free);
  $('countin').closest('label').classList.toggle('off', free);
  $('refWrap').hidden = !free;
  $('flexWrap').classList.toggle('off', free);
  $('flex').disabled = free;
  set('ref_ms', s.ref_ms ? Math.round(s.ref_ms) : '');
  $('ref_ms').placeholder = j.ref_ms ? `${T('auto')} (${j.ref_ms})` : T('auto');
  set('breath_ms', s.breath_ms);
  $('beat').style.visibility = free ? 'hidden' : '';
  $('rec').textContent = recording ? T('stop') : T('rec');
  $('rec').classList.toggle('on', recording);
  $('xml').disabled = !j.measures.length || recording;
  $('pdf').disabled = $('xml').disabled;
  $('clear').disabled = recording;
  if (practice && (j.free || recording)) stopPractice();
  updatePracticeBtn();
  buildBeats();
  if (recording) selNid = null;
  render();
  updateEditBar();
}

function applyConfig(c) {
  config = c;
  $('ahenk').innerHTML = c.ahenks.map(a => `<option ${a === c.ahenk ? 'selected' : ''}>${esc(a)}</option>`).join('');
  const label = n => (lang === 'en' && c.labels_en && c.labels_en[n]) || n;
  const opt = n => `<option value="${esc(n)}" ${n === c.makam ? 'selected' : ''}>${esc(label(n))}</option>`;
  let html = c.makam ? '' : `<option value="" selected>${c.cesni && c.cesni_perde ? esc(T('cesniMode') + c.cesni + ' (' + c.cesni_perde + ')') : T('none')}</option>`;
  html += (c.diziler.length ? `<optgroup label="${T('diziler')}">${c.diziler.map(opt).join('')}</optgroup>` : '') +
          (c.makamlar.length ? `<optgroup label="${T('makamlar')}">${c.makamlar.map(opt).join('')}</optgroup>` : '');
  $('makam').innerHTML = html;
}

// ---- recording + metronome -----------------------------------------------------------
let schedTimer = null, pollTimer = null, nextBeat = 0, metroT0 = 0;
function click(when, kind, force = false) {
  if (!audio || (!metroOn && !force)) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = kind === 2 ? 1760 : kind === 1 ? 1175 : 880;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(kind === 2 ? 0.5 : 0.3, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
  o.connect(g).connect(audio.destination);
  o.start(when); o.stop(when + 0.08);
}
function groupStarts(u) { const s = new Set([0]); let a = 0; u.groups.forEach(g => { a += g; s.add(a % u.beats); }); return s; }
function buildBeats() {
  if (!score) return;
  const u = score.usul, starts = groupStarts(u);
  const html = Array.from({ length: u.beats }, (_, i) => `<i class="${i === 0 ? 'down' : ''}" style="${starts.has(i) && i ? 'outline:1px solid var(--dim)' : ''}"></i>`).join('');
  if ($('beat').dataset.key !== `${u.name}`) { $('beat').innerHTML = html; $('beat').dataset.key = u.name; }
}
function schedule() {
  if (!score || score.t0 === null) return;
  const u = score.usul, beat = 60 / score.settings.tempo, starts = groupStarts(u);
  const ahead = 0.15;
  while (true) {
    if (score.settings.flex && nextBeat >= 0) {      // flexible tempo: only the count-in clicks
      clearInterval(schedTimer);
      setTimeout(() => { $('countdown').textContent = ''; }, Math.max(0, (metroT0 - serverNow()) * 1000 + 80));
      return;
    }
    const bt = metroT0 + nextBeat * beat;
    const dt = bt - serverNow();
    if (dt > ahead) break;
    const idx = ((nextBeat % u.beats) + u.beats) % u.beats;
    if (dt > -0.02) {
      if (audio) click(audio.currentTime + Math.max(0, dt), idx === 0 ? 2 : starts.has(idx) ? 1 : 0);
      setTimeout(() => flash(idx, nextBeatCount(bt)), Math.max(0, dt * 1000));
    }
    nextBeat++;
  }
}
function nextBeatCount(bt) {      // beats left in the count-in at time bt
  const beat = 60 / score.settings.tempo;
  return Math.round((score.t0 - bt) / beat);
}
function flash(idx, left) {
  const dots = $('beat').children;
  for (let i = 0; i < dots.length; i++) dots[i].classList.toggle('on', i === idx);
  setTimeout(() => dots[idx] && dots[idx].classList.remove('on'), 110);
  $('countdown').textContent = left > 0 ? `${T('countdown')} ${left}` : '';
}

// ---- practice metronome: the usul's clicks without recording ---------------------------
let practice = null;                 // { timer, next: audio-clock time of the next click, n: beat count, usul }
function practiceTick() {
  if (!practice || !score || !audio) return;
  const u = score.usul, starts = groupStarts(u), beat = 60 / score.settings.tempo;
  if (practice.usul !== u.name) { practice.usul = u.name; practice.n = 0; }   // new usul: start on its downbeat
  while (practice.next - audio.currentTime < 0.15) {        // clicks are timed on the audio clock: exact spacing
    const idx = practice.n % u.beats, dt = practice.next - audio.currentTime;
    if (dt > -0.05) {
      click(Math.max(audio.currentTime, practice.next), idx === 0 ? 2 : starts.has(idx) ? 1 : 0, true);
      setTimeout(() => flash(idx, 0), Math.max(0, dt * 1000));
    }
    practice.n++;
    practice.next += beat;           // tempo changes apply from the next click
  }
}
function startPractice() {
  if (!score || score.free || recording) return;
  ensureAudio();
  practice = { n: 0, next: audio.currentTime + 0.1, usul: score.usul.name, timer: setInterval(practiceTick, 25) };
  practiceTick();
  updatePracticeBtn();
}
function stopPractice() {
  if (practice) clearInterval(practice.timer);
  practice = null;
  updatePracticeBtn();
}
function updatePracticeBtn() {
  const b = $('metroBtn');
  b.textContent = practice ? T('practiceOn') : T('practiceOff');
  b.classList.toggle('on', !!practice);
  b.disabled = recording || !!(score && score.free);
}
$('metroBtn').onclick = () => (practice ? stopPractice() : startPractice());

// ---- editing the score after recording ---------------------------------------------------------
// Tap or click a note: change its perde or written length, or delete it. Edits belong to the played
// note, so they stay when the tempo, usul or shortest note is changed afterwards.
const SEL = '#2f6fd1';
let selNid = null;
const DUR_OPTS = [[1 / 32, '32nd', 0], [1 / 16, '16th', 0], [3 / 32, '16th', 1], [1 / 8, 'eighth', 0], [3 / 16, 'eighth', 1],
  [1 / 4, 'quarter', 0], [3 / 8, 'quarter', 1], [1 / 2, 'half', 0], [3 / 4, 'half', 1], [1, 'whole', 0]];
const KEY_DURS = { 1: 1 / 16, 2: 1 / 8, 3: 3 / 16, 4: 1 / 4, 5: 3 / 8, 6: 1 / 2, 7: 3 / 4, 8: 1 };
const durOk = d => score && Math.abs(d * score.quantum - Math.round(d * score.quantum)) < 1e-9;
function sendEdit(kw) {
  try { tr.edit(tuner, selNid, kw); $('msg').textContent = ''; } catch (e) { $('msg').textContent = e.message; }
  applyScore(getScore());
}
function sendUndo() { tr.undo(); applyScore(getScore()); }
function noteIcon(type, dots) {
  const head = type === 'whole' ? 'noteheadWhole' : type === 'half' ? 'noteheadHalf' : 'noteheadBlack';
  const hw = G[head].w * K, x = 3, yy = 31;
  let s = glyph(head, x, yy, 'currentColor');
  if (type !== 'whole') {
    const sx = x + hw - 0.6;
    s += `<line x1="${sx}" x2="${sx}" y1="${yy - 2}" y2="${yy - 29}" stroke="currentColor" stroke-width="1.3"/>`;
    const fl = { eighth: 'flag8thUp', '16th': 'flag16thUp', '32nd': 'flag32ndUp' }[type];
    if (fl) s += glyph(fl, sx - 0.6, yy - 29, 'currentColor');
  }
  if (dots) s += glyph('augmentationDot', x + hw + 3, yy - 3, 'currentColor');
  return `<svg viewBox="0 0 26 38" width="19" height="28" aria-hidden="true">${s}</svg>`;
}
function noteOrder() {
  const ids = [];
  if (score) for (const m of score.measures) for (const e of m) if (e.kind === 'note' && e.nid !== undefined && e.nid !== null && !ids.includes(e.nid)) ids.push(e.nid);
  return ids;
}
function selected() {                         // [first piece, total length as a fraction of a whole note]
  if (!score || selNid === null) return [null, 0];
  let first = null, len = 0;
  for (const m of score.measures) for (const e of m) if (e.kind === 'note' && e.nid === selNid) { first = first || e; len += e.len; }
  return [first, len / score.quantum];
}
function select(nid) {
  selNid = recording ? null : nid;
  render();
  updateEditBar();
}
function updateEditBar() {
  const [el, frac] = selected();
  const bar = $('editBar');
  if (!el || recording) {
    if (selNid !== null && !el) selNid = null;
    bar.hidden = true; document.body.classList.remove('editing');
    return;
  }
  bar.hidden = false; document.body.classList.add('editing');
  $('editLbl').textContent = el.perde;
  $('editLbl').title = el.dur_set ? T('editSet') : T('editAuto');
  const perdes = score.perdes.includes(el.perde) ? score.perdes : [el.perde, ...score.perdes];
  $('ePerde').innerHTML = perdes.map(p => `<option ${p === el.perde ? 'selected' : ''}>${esc(p)}</option>`).join('');
  const i = score.perdes.indexOf(el.perde);
  $('eDown').disabled = i <= 0;
  $('eUp').disabled = i < 0 || i >= score.perdes.length - 1;
  $('eDurs').innerHTML = DUR_OPTS.filter(([d]) => durOk(d)).map(([d, type, dots]) => {
    const key = Object.keys(KEY_DURS).find(k => KEY_DURS[k] === d);
    return `<button type="button" data-dur="${d}" class="${el.dur_set && Math.abs(frac - d) < 1e-9 ? 'on' : ''}" title="${key || ''}">${noteIcon(type, dots)}</button>`;
  }).join('') + `<button type="button" data-dur="auto" class="auto ${el.dur_set ? '' : 'on'}" title="0">${T('autoLen')}</button>`;
  const ids = noteOrder(), k = ids.indexOf(selNid);
  $('ePrev').disabled = k <= 0;
  $('eNext').disabled = k < 0 || k >= ids.length - 1;
  $('eUndo').disabled = !score.can_undo;
}
function stepNote(dir) {
  const ids = noteOrder(), k = ids.indexOf(selNid);
  if (k >= 0 && ids[k + dir] !== undefined) select(ids[k + dir]);
}
function stepPerde(dir) {
  const [el] = selected();
  if (!el) return;
  const i = score.perdes.indexOf(el.perde), p = score.perdes[i + dir];
  if (i >= 0 && p) sendEdit({ perde: p });
}
async function deleteSelected() {
  const ids = noteOrder(), k = ids.indexOf(selNid);
  const next = ids[k + 1] !== undefined ? ids[k + 1] : ids[k - 1] !== undefined ? ids[k - 1] : null;
  await sendEdit({ delete: true });
  select(next);
}
$('score').addEventListener('click', e => {
  if (recording) return;
  const g = e.target.closest('[data-nid]');
  select(g ? +g.dataset.nid : null);
});
$('ePerde').onchange = e => sendEdit({ perde: e.target.value });
$('eUp').onclick = () => stepPerde(1);
$('eDown').onclick = () => stepPerde(-1);
$('ePrev').onclick = () => stepNote(-1);
$('eNext').onclick = () => stepNote(1);
$('eDurs').onclick = e => {
  const b = e.target.closest('[data-dur]');
  if (b) sendEdit({ dur: b.dataset.dur === 'auto' ? null : +b.dataset.dur });
};
$('eDel').onclick = deleteSelected;
$('eUndo').onclick = () => sendUndo();
$('eClose').onclick = () => select(null);

async function startRec() {
  stopPractice();
  selNid = null;
  if (!(await startInput())) return;
  $('msg').textContent = demo ? T('demoOn') : '';
  tr.start(now());
  const j = getScore();
  applyScore(j);
  clearInterval(schedTimer);
  if (!j.free) {
    metroT0 = j.t0;
    nextBeat = -j.settings.countin * j.usul.beats;
    schedTimer = setInterval(schedule, 25); schedule();
  }
  clearInterval(pollTimer); pollTimer = setInterval(refreshScore, 160);
  keepAwake(true);
}
function stopRec() {
  clearInterval(schedTimer); clearInterval(pollTimer);
  $('countdown').textContent = '';
  tr.stop();
  applyScore(getScore());
  keepAwake(false);
}
$('rec').onclick = () => (recording ? stopRec() : startRec());
$('clear').onclick = () => { tr.clear(); applyScore(getScore()); };
$('xml').onclick = () => {
  const sc = getScore();
  const xml = toMusicXML(sc, instrument === 'ney' ? 'Ney' : 'Çalgı');
  const name = [sc.title, sc.usul.name].filter(Boolean).join(' - ') || 'nota';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' }));
  a.download = name.replace(/[\\/:*?"<>|]/g, '') + '.musicxml';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

// ---- PDF: print only the score, one line of music never split across two pages ----------------
const PRINT_W = 760;          // logical width of a printed line (A4 portrait)
function printScore() {
  if (!score || !score.measures.length || recording) return;
  const keepSel = selNid;
  selNid = null;
  printWidth = PRINT_W;
  render();                                       // redraw at a fixed width, the same on every screen
  const svg = $('score'), n = +svg.dataset.systems, W = +svg.dataset.w, LH = sysH(), body = svg.innerHTML;
  const lines = Array.from({ length: n }, (_, si) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${si * LH} ${W} ${LH}">${body}</svg>`).join('');
  $('printArea').innerHTML = `<div class="ptitle">${esc($('title').textContent)}</div>` +
    `<div class="psub">${esc($('subtitle').textContent)}</div>${lines}`;
  printWidth = null;
  selNid = keepSel;
  render();
  const oldTitle = document.title;                // the PDF's suggested file name
  document.title = [score.title, score.usul.name].filter(Boolean).join(' - ') || 'Nota';
  const restore = () => { document.title = oldTitle; window.removeEventListener('afterprint', restore); };
  window.addEventListener('afterprint', restore);
  window.print();
}
$('pdf').onclick = printScore;

// ---- controls -----------------------------------------------------------------------
$('ahenk').onchange = e => configureTuner({ ahenk: e.target.value });
$('makam').onchange = e => { if (e.target.value) configureTuner({ makam: e.target.value }); };
$('usul').onchange = e => setting({ usul: e.target.value });
$('quantum').onchange = e => setting({ quantum: +e.target.value });
$('countin').onchange = e => setting({ countin: +e.target.value });
$('donanim').onchange = e => setting({ donanim: e.target.value });
$('fill_gaps').onchange = e => setting({ fill_gaps: e.target.checked });
$('flex').onchange = e => setting({ flex: e.target.checked });
$('ref_ms').onchange = e => { const v = parseFloat(e.target.value); setting({ ref_ms: isNaN(v) ? 0 : v }); };
['tempo', 'min_note_ms', 'gap_ms', 'split_db', 'latency_ms', 'offset_ms', 'breath_ms', 'follow'].forEach(id => {
  $(id).onchange = e => { const v = parseFloat(e.target.value); if (!isNaN(v)) setting({ [id]: v }); };
});
$('metro').checked = metroOn;
$('metro').onchange = e => { metroOn = e.target.checked; store.set('makamNotaMetro', metroOn); };
$('names').checked = showNames;
$('names').onchange = e => { showNames = e.target.checked; store.set('makamNotaNames', showNames); render(); };
$('gear').onclick = () => {
  const open = $('adv').hidden;
  $('adv').hidden = !open; $('gear').setAttribute('aria-expanded', open);
  store.set('makamNotaAdv', open);
};
if (store.get('makamNotaAdv', false)) { $('adv').hidden = false; $('gear').setAttribute('aria-expanded', 'true'); }
$('reset').onclick = () => {
  if (recording) return;
  store.set(NOTA, {});
  tr = new Transcriber(loadUsuller(rawData));
  refreshScore();
};

let taps = [];
function tap() {
  const t = performance.now() / 1000;
  if (taps.length && t - taps[taps.length - 1] > 2) taps = [];
  taps.push(t); taps = taps.slice(-5);
  if (taps.length >= 2) {
    const iv = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
    const bpm = Math.round(60 / iv);
    $('tempo').value = bpm;
    setting({ tempo: Math.max(20, Math.min(400, bpm)) });
  }
}
$('tap').onclick = tap;
document.addEventListener('keydown', e => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && score && score.can_undo && !recording) { e.preventDefault(); sendUndo(); return; }
  if (selNid !== null && !recording) {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); stepPerde(e.key === 'ArrowUp' ? 1 : -1); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); stepNote(e.key === 'ArrowRight' ? 1 : -1); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); return; }
    if (e.key === 'Escape') { select(null); return; }
    if (e.key === '0') { sendEdit({ dur: null }); return; }
    if (KEY_DURS[e.key] && durOk(KEY_DURS[e.key])) { sendEdit({ dur: KEY_DURS[e.key] }); return; }
  }
  if (e.code === 'Space') { e.preventDefault(); recording ? stopRec() : startRec(); }
  else if (e.key === 't' || e.key === 'T') tap();
  else if (e.key === 'm' || e.key === 'M') (practice ? stopPractice() : startPractice());
});

function applyLang() {
  document.documentElement.lang = lang;
  $('lang').value = lang;
  document.querySelectorAll('[data-t]').forEach(el => { el.textContent = T(el.dataset.t); });
  $('hint').innerHTML = T('hint');
  if (config) applyConfig(config);
  if (score) applyScore(score); else render();
}
$('lang').onchange = e => { lang = e.target.value; store.set('makamTunerLang', lang); applyLang(); };
window.addEventListener('resize', () => render());

// live readout of the perde being played
function liveReadout(r) {
  if (!r.voiced || !r.perde) { $('now').innerHTML = ''; return; }
  const n = r.nota ? `<span class="sol">${STR[lang].letters[r.nota.letter] || r.nota.letter}${accInline(r.nota.acc)}</span>` : '';
  const oct = r.octave ? ` <span class="dev">${r.octave > 0 ? '↑' : '↓'}${Math.abs(r.octave)}</span>` : '';
  const k = r.koma > 0 ? '+' + r.koma.toFixed(1) : r.koma.toFixed(1);
  $('now').innerHTML = `<span class="perde">${esc(r.perde)}</span>${n}${oct}<span class="dev" style="color:${Math.abs(r.koma) <= 0.5 ? 'var(--ok)' : 'var(--dim)'}">${k}</span>`;
}

// Called by the tuner when the Nota layer is shown or hidden again
window.notaShown = () => {
  const l = store.get('makamTunerLang', lang);
  if (STR[l] && l !== lang) { lang = l; applyLang(); }
  if (tuner) {                                        // the tuner may have changed the makam, Çalgı, Eşik…
    const s = store.get(CHANGES, {}) || {};
    try {
      if (s.ahenk) tuner.configure({ ahenk: s.ahenk });
      if (s.selection && s.selection.makam) tuner.configure({ makam: s.selection.makam });
    } catch (e) { /* no longer valid */ }
    if (Number.isFinite(s.gate_db)) gateDb = s.gate_db;
    if (s.instrument === 'ney' || s.instrument === 'strings') setInstrument(s.instrument);
    if (s.octave_guard === 'normal' || s.octave_guard === 'strict') smoother.strict = s.octave_guard === 'strict';
    applyConfig(configDict());
    refreshScore();
  }
  const sh = shared();
  if (sh && (micOn || sh.stream !== sharedStream)) startInput();
};
window.notaHidden = () => { stopPractice(); };

// ---- start-up ------------------------------------------------------------------------------
(async () => {
  applyLang();
  try {
    const r = await fetch('makam_data.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    rawData = await r.json();
    build();
  } catch (e) {
    $('msg').textContent = T('dataErr') + e.message;
    $('rec').disabled = true;
    return;
  }
  applyConfig(configDict());
  refreshScore();
  if (embedded) {
    document.querySelector('a.back').onclick = e => { e.preventDefault(); window.parent.makamCloseNota(); };
    if (shared()) startInput();
  }
  if (demo || (shared() || {}).demo) $('msg').textContent = T('demoOn');
  if (!embedded && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
