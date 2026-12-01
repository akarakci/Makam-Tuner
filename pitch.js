// Monophonic pitch detection (YIN) tuned for breathy wind instruments like the ney.
// A JavaScript port of makam_tuner/pitch.py from the Python app.

/**
 * Estimate the fundamental frequency of one frame (Float32Array).
 * Returns { freq: number|null, confidence: 0..1 }.
 * YIN (de Cheveigné & Kawahara, 2002) with parabolic interpolation.
 */
export function yin(frame, sr, fmin = 80, fmax = 2000, threshold = 0.15) {
  const n = frame.length;
  const w = n >> 1;
  const tauMin = Math.max(2, Math.floor(sr / fmax));
  const tauMax = Math.min(Math.floor(sr / fmin) + 1, w);
  if (tauMax <= tauMin + 2) return { freq: null, confidence: 0 };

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
    if (cmnd[tau] > 0.4) return { freq: null, confidence: Math.max(0, 1 - cmnd[tau]) };
  }
  const confidence = Math.max(0, 1 - cmnd[tau]);

  // Parabolic interpolation around the minimum
  let tauF = tau;
  if (tau >= 1 && tau < tauMax) {
    const a = cmnd[tau - 1], b = cmnd[tau], c = cmnd[tau + 1];
    const denom = a - 2 * b + c;
    const shift = denom !== 0 ? 0.5 * (a - c) / denom : 0;
    if (Math.abs(shift) < 1) tauF = tau + shift;
  }
  return { freq: sr / tauF, confidence };
}

export function rmsDb(frame) {
  let s = 0;
  for (let i = 0; i < frame.length; i++) s += frame[i] * frame[i];
  return 20 * Math.log10(Math.sqrt(s / frame.length) + 1e-12);
}

/** Median filter in the log-frequency domain; a big jump (new note) resets it. */
export class PitchSmoother {
  constructor(size = 5) { this.size = size; this.history = []; }
  static median(a) {
    const s = [...a].sort((p, q) => p - q), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  push(freq) {
    const lf = Math.log2(freq);
    if (this.history.length && Math.abs(lf - PitchSmoother.median(this.history)) > 0.3) this.history = [];
    this.history.push(lf);
    this.history = this.history.slice(-this.size);
    return 2 ** PitchSmoother.median(this.history);
  }
  reset() { this.history = []; }
}
