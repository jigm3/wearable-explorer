/**
 * Beat-by-beat comparison of detections with reference annotations, in the style of
 * ANSI/AAMI EC57: a detection within ±`windowS` (150 ms) of a reference beat is a true
 * positive; each reference and each detection can be matched once.
 * Sensitivity (Se) = TP / (TP + FN); positive predictive value (PPV) = TP / (TP + FP).
 */
export interface MatchResult { tp: number; fp: number; fn: number; se: number; ppv: number; missed: number[]; extra: number[] }

export function matchBeats(reference: number[], detected: number[], fs: number, windowS = 0.15): MatchResult {
  const w = windowS * fs
  let i = 0, j = 0, tp = 0
  const missed: number[] = [], extra: number[] = []
  while (i < reference.length && j < detected.length) {
    const r = reference[i], d = detected[j]
    if (Math.abs(r - d) <= w) {
      // If the next detection is even closer to this reference, the current one is extra.
      if (j + 1 < detected.length && Math.abs(detected[j + 1] - r) < Math.abs(d - r) && !(i + 1 < reference.length && Math.abs(reference[i + 1] - d) <= w && Math.abs(reference[i + 1] - d) < Math.abs(r - d))) {
        extra.push(d); j++; continue
      }
      tp++; i++; j++
    } else if (d < r) { extra.push(d); j++ } else { missed.push(r); i++ }
  }
  while (i < reference.length) missed.push(reference[i++])
  while (j < detected.length) extra.push(detected[j++])
  const fn = missed.length, fp = extra.length
  return { tp, fp, fn, se: tp + fn ? tp / (tp + fn) : 1, ppv: tp + fp ? tp / (tp + fp) : 1, missed, extra }
}

/** Drop sample indices that fall inside any [start, end) segment (e.g. ventricular flutter, which EC57 does not score). */
export function outsideSegments(samples: number[], segments: [number, number][]): number[] {
  if (!segments.length) return samples
  return samples.filter((s) => !segments.some(([a, b]) => s >= a && s < b))
}

/** Sensitivity per reference beat label (e.g. N, V, A), given which references were missed. */
export function sensitivityBySymbol(reference: number[], symbols: string, missed: number[]): Map<string, { total: number; found: number }> {
  const miss = new Set(missed)
  const out = new Map<string, { total: number; found: number }>()
  reference.forEach((s, i) => {
    const k = symbols[i]
    const e = out.get(k) ?? { total: 0, found: 0 }
    e.total++
    if (!miss.has(s)) e.found++
    out.set(k, e)
  })
  return out
}
