// Monophonic pitch detection (YIN) tuned for breathy wind instruments like the ney.
// A JavaScript port of makam_tuner/pitch.py from the Python app.

/**
 * Estimate the fundamental frequency of one frame (Float32Array).
 * Returns { freq: number|null, confidence: 0..1 }.
 * YIN (de Cheveigné & Kawahara, 2002) with parabolic interpolation.
 */
// Octave-error guard (see yin): half the period is preferred when it fits this well...
const HALF_FIT_MAX = 0.45;
// ...or when it fits at most this much worse than the full period.
const SUBOCTAVE_TOLERANCE = 0.15;
// Measured on synthetic ney tones: with an undertone, half the period fits with a cmnd of
// about 0.1-0.5; for genuinely low notes it never fits better than ~0.55, usually above 1.

export function yin(frame, sr, fmin = 80, fmax = 2000, threshold = 0.15) {
  const n = frame.length;
  const w = n >> 1;
  const tauMin = Math.max(2, Math.floor(sr / fmax));
  const tauMax = Math.min(Math.floor(sr / fmin) + 1, w);
  if (tauMax <= tauMin + 2) return { freq: null, confidence: 0, halfFit: 9 };

  // Remove DC
  let mean = 0;
  for (let i = 0; i < n; i++) mean += frame[i];
  mean /= n;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = frame[i] - mean;

  // Difference function d(tau) = sum_{j<w} (x[j] - x[j+tau])^2, written as e0 + e_tau - 2 r(tau)
  const cs = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + x[i] * x[i];
  const e0 = cs[w];
  const d = new Float64Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let r = 0;
    for (let j = 0; j < w; j++) r += x[j] * x[j + tau];
    const v = e0 + (cs[tau + w] - cs[tau]) - 2 * r;
    d[tau] = v > 0 ? v : 0;
  }

  // Cumulative mean normalised difference
  const cmnd = new Float64Array(tauMax + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    running += d[tau];
    cmnd[tau] = running > 0 ? d[tau] * tau / running : 1;
  }

  // First dip below the threshold, then walk down to its local minimum
  let tau = -1;
  for (let t = tauMin; t < tauMax; t++) {
    if (cmnd[t] < threshold) {
      tau = t;
      while (tau + 1 < tauMax && cmnd[tau + 1] < cmnd[tau]) tau++;
      break;
    }
  }
  if (tau < 0) {
    tau = tauMin;
    for (let t = tauMin; t < tauMax; t++) if (cmnd[t] < cmnd[tau]) tau = t;
    if (cmnd[tau] > 0.4) return { freq: null, confidence: Math.max(0, 1 - cmnd[tau]), halfFit: 9 };
  }
  const confidence = Math.max(0, 1 - cmnd[tau]);   // how periodic the sound is

  // Octave-error guard: a breathy or unstable note (or an undertone) can make two periods
  // match better than one, reading an octave low. If half the period also fits well, take
  // it. A genuinely low note fits badly at half its period, so it is not affected.
  for (;;) {
    const half = tau / 2;
    const lo = Math.max(tauMin, Math.floor(half * 0.97) - 1), hi = Math.min(tauMax - 1, Math.floor(half * 1.03) + 1);
    if (hi <= lo) break;
    let cand = lo;
    for (let t = lo; t <= hi; t++) if (cmnd[t] < cmnd[cand]) cand = t;
    if (cmnd[cand] < HALF_FIT_MAX || cmnd[cand] < Math.min(cmnd[tau] + SUBOCTAVE_TOLERANCE, 0.5)) tau = cand;
    else break;
  }

  // Sub-sample position of the minimum at t (parabolic interpolation)
  const refine = t => {
    if (t >= 1 && t < tauMax) {
      const a = cmnd[t - 1], b = cmnd[t], c = cmnd[t + 1];
      const denom = a - 2 * b + c;
      const shift = denom !== 0 ? 0.5 * (a - c) / denom : 0;
      if (Math.abs(shift) < 1) return t + shift;
    }
    return t;
  };
  // Precise pitch: an undertone slightly distorts the match at one period, while the match at
  // two periods is the exact repeat. Measure at whichever of the two fits better (halving the
  // double one), as long as it fits in the analysis window.
  let bestT = tau, bestK = 1;
  const dbl = 2 * tau;
  if (dbl + 2 < tauMax) {
    const lo = Math.max(1, dbl - 3), hi = Math.min(tauMax - 1, dbl + 3);
    let t2 = lo;
    for (let t = lo; t <= hi; t++) if (cmnd[t] < cmnd[t2]) t2 = t;
    if (cmnd[t2] < cmnd[tau]) { bestT = t2; bestK = 2; }
  }
  const tauF = refine(bestT) / bestK;
  // How well the octave above the result fits (for the strict octave guard): small = the
  // result may be an undertone; large = a genuinely low note
  let halfFit = 9;
  {
    const h = tau / 2;
    const lo = Math.max(tauMin, Math.floor(h * 0.97) - 1), hi = Math.min(tauMax - 1, Math.floor(h * 1.03) + 1);
    if (hi > lo) { halfFit = Infinity; for (let t = lo; t <= hi; t++) halfFit = Math.min(halfFit, cmnd[t]); }
  }
  return { freq: sr / tauF, confidence, halfFit };
}

export function rmsDb(frame) {
  let s = 0;
  for (let i = 0; i < frame.length; i++) s += frame[i] * frame[i];
  return 20 * Math.log10(Math.sqrt(s / frame.length) + 1e-12);
}

/**
 * Median filter in the log-frequency domain, with an octave guard: while a note is held,
 * a reading an octave below or above it is treated as a detection slip and folded back,
 * unless the new octave persists for `octaveFrames` readings in a row (a real octave leap).
 */
export class PitchSmoother {
  constructor(size = 5, octaveFrames = 6, strict = false) {     // 6 readings ≈ 130 ms at 45 readings/s
    this.size = size; this.octaveFrames = octaveFrames; this.strict = strict; this.history = []; this.slips = [];
  }
  static median(a) {
    const s = [...a].sort((p, q) => p - q), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  // Strict mode: a reading an octave *below* the held note whose octave above still fits well
  // is an undertone of the held note, so it is folded back and never accepted as a new octave.
  push(freq, halfFit = null) {
    let lf = Math.log2(freq);
    if (this.history.length) {
      const d = lf - PitchSmoother.median(this.history);
      if (this.strict && halfFit !== null && Math.abs(d + 1) < 0.06 && halfFit < PitchSmoother.STRICT_HALF_FIT) {
        this.slips = [];
        lf += 1;                                            // undertone of the held note: keep its octave
      } else if (Math.abs(Math.abs(d) - 1) < 0.06) {        // about an octave away (±70 cents)
        this.slips.push(lf);
        if (this.slips.length < this.octaveFrames) {
          lf -= Math.round(d);                              // fold back to the held octave
        } else {
          this.history = this.slips.slice(-this.size);      // it persisted: accept the new octave
          this.slips = [];
          return 2 ** PitchSmoother.median(this.history);
        }
      } else {
        this.slips = [];
        if (Math.abs(d) > 0.3) this.history = [];           // any other big jump: new note
      }
    }
    this.history.push(lf);
    this.history = this.history.slice(-this.size);
    return 2 ** PitchSmoother.median(this.history);
  }
  reset() { this.history = []; this.slips = []; }
}
PitchSmoother.STRICT_HALF_FIT = 1.0;   // genuinely low notes: ~1.1 or more (very weak fundamental: ~0.55)
