/**
 * Heart rate and time-domain HRV from detected beats.
 *
 * SDNN is the standard deviation of normal-to-normal (NN) intervals; RMSSD is the root mean
 * square of successive NN differences (Shaffer & Ginsberg 2017, see SOURCES.md). A 30 s
 * watch recording is "ultra-short-term", and norms from longer recordings do not apply.
 * Intervals that differ from the recording's median RR by more than 20% (likely ectopic beats
 * or detection errors) are left out of SDNN and RMSSD, and the count is reported.
 */
export interface EcgMetrics {
  beats: number
  durationS: number
  /** Mean heart rate from all RR intervals, beats per minute. */
  hrBpm: number | null
  meanRrMs: number | null
  sdnnMs: number | null
  rmssdMs: number | null
  rrMs: number[]
  /** RR intervals left out of SDNN/RMSSD. */
  excluded: number
}

export const NN_TOLERANCE = 0.2

export function ecgMetrics(peaks: number[], fs: number, n: number): EcgMetrics {
  const rr = peaks.slice(1).map((p, i) => ((p - peaks[i]) / fs) * 1000)
  const base = { beats: peaks.length, durationS: n / fs, rrMs: rr }
  if (rr.length < 2) return { ...base, hrBpm: null, meanRrMs: null, sdnnMs: null, rmssdMs: null, excluded: 0 }
  const sorted = [...rr].sort((a, b) => a - b)
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
  const ok = rr.map((v) => Math.abs(v - median) <= NN_TOLERANCE * median)
  const nn = rr.filter((_, i) => ok[i])
  const meanRr = rr.reduce((a, b) => a + b, 0) / rr.length
  const meanNn = nn.reduce((a, b) => a + b, 0) / (nn.length || 1)
  const sdnn = nn.length >= 2 ? Math.sqrt(nn.reduce((a, b) => a + (b - meanNn) ** 2, 0) / (nn.length - 1)) : null
  // Successive differences only between neighbouring intervals that are both NN.
  const diffs: number[] = []
  for (let i = 1; i < rr.length; i++) if (ok[i] && ok[i - 1]) diffs.push(rr[i] - rr[i - 1])
  const rmssd = diffs.length ? Math.sqrt(diffs.reduce((a, b) => a + b * b, 0) / diffs.length) : null
  return { ...base, hrBpm: 60000 / meanRr, meanRrMs: meanRr, sdnnMs: sdnn, rmssdMs: rmssd, excluded: rr.length - nn.length }
}
