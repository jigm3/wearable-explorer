/**
 * QRS (heartbeat) detection after Pan & Tompkins.
 *
 * Pan J, Tompkins WJ. A real-time QRS detection algorithm. IEEE Trans Biomed Eng
 * 32(3):230–236 (1985). https://doi.org/10.1109/TBME.1985.325532
 *
 * Stages, as in the paper: band-pass 5–15 Hz → derivative → squaring → 150 ms
 * moving-window integration → two sets of adaptive thresholds (on the integrated and
 * on the filtered signal), 200 ms refractory period, search-back for missed beats when
 * no beat is found within 166% of the average RR interval, and T-wave discrimination
 * by slope for peaks within 360 ms of the previous beat.
 *
 * Differences from the 1985 real-time version (it was written for an integer-only
 * microprocessor at 200 Hz): this runs offline on a whole recording at any sampling
 * rate, so the filters are zero-phase Butterworth sections (no group-delay
 * bookkeeping) and the integration window is centred. Validation against MIT-BIH is in
 * docs/ECG-VALIDATION.md. This is a heartbeat detector, not a rhythm classifier.
 */

export interface QrsOptions {
  /** Band-pass corners in Hz (paper: about 5–15 Hz). */
  lowHz?: number
  highHz?: number
  /** Moving-window integration width in seconds (paper: 150 ms). */
  windowS?: number
  /** Refractory period in seconds (paper: 200 ms). */
  refractoryS?: number
}

export interface QrsResult {
  /** Sample index of each detected R peak (largest deflection of the filtered QRS). */
  peaks: number[]
  /** Intermediate signals, for plotting and tests. */
  bandpassed: Float64Array
  integrated: Float64Array
}

/** Biquad coefficients (RBJ audio-EQ cookbook, Q = 1/√2 → Butterworth). */
function biquad(kind: 'low' | 'high', fc: number, fs: number) {
  const w = (2 * Math.PI * fc) / fs
  const cos = Math.cos(w)
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2)
  const a0 = 1 + alpha
  const b = kind === 'low' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2]
  return { b0: b[0] / a0, b1: b[1] / a0, b2: b[2] / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 }
}

function runBiquad(x: Float64Array, c: ReturnType<typeof biquad>): Float64Array {
  const y = new Float64Array(x.length)
  // Start in steady state for the first sample to avoid a large edge transient.
  let x1 = x[0] ?? 0, x2 = x1
  const dc = c.b0 + c.b1 + c.b2
  const yInit = (dc * x1) / (1 + c.a1 + c.a2)
  let y1 = Number.isFinite(yInit) ? yInit : 0, y2 = y1
  for (let i = 0; i < x.length; i++) {
    const xi = x[i]
    const yi = c.b0 * xi + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2
    y[i] = yi
    x2 = x1; x1 = xi; y2 = y1; y1 = yi
  }
  return y
}

function reverse(x: Float64Array): Float64Array {
  const y = new Float64Array(x.length)
  for (let i = 0; i < x.length; i++) y[i] = x[x.length - 1 - i]
  return y
}

/** Zero-phase (forward–backward) filtering. */
function filtfilt(x: Float64Array, c: ReturnType<typeof biquad>): Float64Array {
  return reverse(runBiquad(reverse(runBiquad(x, c)), c))
}

export function bandpass(signal: ArrayLike<number>, fs: number, lowHz = 5, highHz = 15): Float64Array {
  const n = signal.length
  let mean = 0
  for (let i = 0; i < n; i++) mean += signal[i]
  mean /= n || 1
  let x: Float64Array = new Float64Array(n)
  for (let i = 0; i < n; i++) x[i] = signal[i] - mean
  x = filtfilt(x, biquad('high', lowHz, fs))
  x = filtfilt(x, biquad('low', Math.min(highHz, fs * 0.45), fs))
  return x
}

/** Five-point derivative (paper eq. 6), centred so it adds no delay, in units per second. */
export function derivative(x: Float64Array, fs: number): Float64Array {
  const n = x.length
  const y = new Float64Array(n)
  const at = (i: number) => x[Math.min(n - 1, Math.max(0, i))]
  for (let i = 0; i < n; i++) y[i] = ((2 * at(i + 2) + at(i + 1) - at(i - 1) - 2 * at(i - 2)) * fs) / 8
  return y
}

/** Centred moving average of width `w` samples. */
export function movingWindow(x: Float64Array, w: number): Float64Array {
  const n = x.length
  const y = new Float64Array(n)
  const half = Math.floor(w / 2)
  const prefix = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + x[i]
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half), b = Math.min(n, i - half + w)
    y[i] = (prefix[b] - prefix[a]) / w
  }
  return y
}

export function detectQrs(signal: ArrayLike<number>, fs: number, opts: QrsOptions = {}): QrsResult {
  const { lowHz = 5, highHz = 15, windowS = 0.15, refractoryS = 0.2 } = opts
  const n = signal.length
  const bp = bandpass(signal, fs, lowHz, highHz)
  const d = derivative(bp, fs)
  const sq = new Float64Array(n)
  for (let i = 0; i < n; i++) sq[i] = d[i] * d[i]
  const mwi = movingWindow(sq, Math.max(1, Math.round(windowS * fs)))
  const empty = { peaks: [], bandpassed: bp, integrated: mwi }
  if (n < fs * 2) return empty

  const refractory = Math.round(refractoryS * fs)
  const searchHalf = Math.round(0.1 * fs) // where to look for the R peak around an integrated peak
  const slopeWin = Math.round(0.075 * fs)

  // Candidate fiducial marks: local maxima of the integrated signal, at most one per 200 ms.
  const cand: number[] = []
  for (let i = 1; i < n - 1; i++) {
    if (mwi[i] > mwi[i - 1] && mwi[i] >= mwi[i + 1]) {
      const last = cand.length - 1
      if (last >= 0 && i - cand[last] < refractory) {
        if (mwi[i] > mwi[cand[last]]) cand[last] = i
      } else cand.push(i)
    }
  }

  const absBp = (i: number) => Math.abs(bp[i])
  /** R peak = largest absolute filtered value near the integrated peak. */
  const rPeak = (loc: number) => {
    let best = loc, bv = -1
    for (let j = Math.max(0, loc - searchHalf); j <= Math.min(n - 1, loc + searchHalf); j++) if (absBp(j) > bv) { bv = absBp(j); best = j }
    return best
  }
  const maxSlope = (loc: number) => {
    let m = 0
    for (let j = Math.max(0, loc - slopeWin); j <= loc; j++) m = Math.max(m, Math.abs(d[j]))
    return m
  }

  // Learning phase 1: initialise thresholds from the first 2 s.
  const learn = Math.round(2 * fs)
  let maxI = 0, meanI = 0, maxF = 0, meanF = 0
  for (let i = 0; i < learn; i++) { maxI = Math.max(maxI, mwi[i]); meanI += mwi[i]; maxF = Math.max(maxF, absBp(i)); meanF += absBp(i) }
  meanI /= learn; meanF /= learn
  let spki = maxI / 3, npki = meanI / 2
  let spkf = maxF / 3, npkf = meanF / 2
  let thrI1 = npki + 0.25 * (spki - npki), thrF1 = npkf + 0.25 * (spkf - npkf)

  const qrsLoc: number[] = [] // integrated-signal locations of accepted beats
  const peaks: number[] = [] // R-peak sample indices
  let lastSlope = 0
  const rr: number[] = [] // most recent RR intervals (samples), all beats
  const rrRegular: number[] = [] // most recent RR intervals that fell within 92–116% of the average
  let rrAvg2 = fs // ~60 bpm until we know better
  let regular = true

  const updateThresholds = () => {
    thrI1 = npki + 0.25 * (spki - npki)
    thrF1 = npkf + 0.25 * (spkf - npkf)
    if (!regular) { thrI1 *= 0.5; thrF1 *= 0.5 } // paper: halve thresholds for irregular rhythm
  }
  const accept = (loc: number, r: number) => {
    if (qrsLoc.length) {
      const interval = loc - qrsLoc[qrsLoc.length - 1]
      rr.push(interval); if (rr.length > 8) rr.shift()
      const avg1 = rr.reduce((a, b) => a + b, 0) / rr.length
      if (interval > 0.92 * rrAvg2 && interval < 1.16 * rrAvg2) {
        rrRegular.push(interval); if (rrRegular.length > 8) rrRegular.shift()
      }
      // Until 8 regular intervals exist, use the plain average (as the paper does at start-up).
      rrAvg2 = rrRegular.length >= 8 ? rrRegular.reduce((a, b) => a + b, 0) / rrRegular.length : avg1
      regular = Math.abs(avg1 - rrAvg2) <= 0.16 * rrAvg2 || rrRegular.length < 8
    }
    qrsLoc.push(loc)
    peaks.push(r)
    lastSlope = maxSlope(loc)
  }

  for (const loc of cand) {
    const pk = mwi[loc]
    const r = rPeak(loc)
    const pkF = absBp(r)

    // Search-back: no beat for 166% of the average RR → best candidate above the lower thresholds.
    if (qrsLoc.length) {
      const prev = qrsLoc[qrsLoc.length - 1]
      if (loc - prev > 1.66 * rrAvg2) {
        let best = -1, bv = 0
        for (const c of cand) {
          if (c <= prev + refractory) continue
          if (c >= loc - refractory) break
          if (mwi[c] > bv) { bv = mwi[c]; best = c }
        }
        if (best >= 0 && bv > 0.5 * thrI1) {
          const rb = rPeak(best)
          if (absBp(rb) > 0.5 * thrF1) {
            accept(best, rb)
            spki = 0.25 * bv + 0.75 * spki
            spkf = 0.25 * absBp(rb) + 0.75 * spkf
            updateThresholds()
          }
        }
      }
    }

    const prev = qrsLoc.length ? qrsLoc[qrsLoc.length - 1] : -Infinity
    if (loc - prev < refractory) continue

    if (pk >= thrI1 && pkF >= thrF1) {
      // T-wave discrimination: a peak soon after a beat with less than half its slope is a T wave.
      if (qrsLoc.length && loc - prev < 0.36 * fs && maxSlope(loc) < 0.5 * lastSlope) {
        npki = 0.125 * pk + 0.875 * npki
        npkf = 0.125 * pkF + 0.875 * npkf
      } else {
        accept(loc, r)
        spki = 0.125 * pk + 0.875 * spki
        spkf = 0.125 * pkF + 0.875 * spkf
      }
    } else {
      npki = 0.125 * pk + 0.875 * npki
      npkf = 0.125 * pkF + 0.875 * npkf
    }
    updateThresholds()
  }

  // Search-back can add a beat out of order relative to later peaks only in pathological
  // cases; keep the output sorted and unique.
  const sorted = [...new Set(peaks)].sort((a, b) => a - b)
  return { peaks: sorted, bandpassed: bp, integrated: mwi }
}
