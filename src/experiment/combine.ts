// Combining repeated runs of the same experiment (E3).
//
// Each run gives one A − B difference per pair. The combined estimate weights each run's mean
// difference by the inverse of its variance (SE² from the pair differences), so a quieter or
// longer run counts more. The p-value and the 95% interval come from the same idea as a single
// run: a randomization test that re-flips every pair's coin in every run at once, on the same
// inverse-variance weighted mean, except that the variances are measured around the value being
// tested. A sign flip leaves those unchanged, so the test keeps its exact false-positive rate
// whatever the weights turn out to be.
// Cochran's Q (with the usual sample-SD standard errors) checks whether the runs disagree by more
// than chance would explain.
import { mulberry32 } from '../lib/random'
import { normCdf } from '../stats/stats'
import { verdictFor, type AnalysisResult, type TestResult, type VerdictKind } from './analysis'
import { resultsUnlocked, type Experiment, type Protocol } from './protocol'

export interface RunSummary {
  estimate: number
  /** Standard error from the sample SD of the pair differences (for the agreement check and the chart). */
  se: number
  n: number
  /** Share of the combined estimate (sums to 1). */
  weight: number
}

export interface Heterogeneity {
  q: number
  df: number
  p: number
  /** Runs disagree more than chance would explain (p < 0.10, the usual threshold for Q's low power). */
  disagree: boolean
  /** At least one run points each way. */
  opposite: boolean
}

export interface CombinedResult extends TestResult {
  runs: RunSummary[]
  heterogeneity: Heterogeneity | null
}

export const DISAGREE_BELOW = 0.1

/** Same question: same habit with the same settings, same outcome measured the same way. */
export function questionKey(p: Protocol): string {
  const settings = Object.keys(p.habit.settings).sort().map((k) => `${k}=${p.habit.settings[k]}`).join('&')
  return `${p.habit.id}?${settings}|${p.outcome.id}|${p.outcome.measure ?? 'daily'}`
}

interface Flips {
  /** Per run, per pattern: Σ s·x and Σ s over that run's pairs. */
  a: Float64Array[]
  b: Float64Array[]
  count: number
  exact: boolean
}

function flips(runs: number[][], exactUpTo: number, draws: number, seed: number): Flips {
  const total = runs.reduce((s, r) => s + r.length, 0)
  const exact = total <= exactUpTo
  const count = exact ? 2 ** total : draws
  const a = runs.map(() => new Float64Array(count)), b = runs.map(() => new Float64Array(count))
  const r = mulberry32(seed)
  for (let k = 0; k < count; k++) {
    let bit = 0
    runs.forEach((xs, i) => {
      let sa = 0, sb = 0
      for (const x of xs) {
        const s = exact ? ((k >> bit) & 1 ? -1 : 1) : r() < 0.5 ? -1 : 1
        bit++
        sa += s * x; sb += s
      }
      a[i][k] = sa; b[i][k] = sb
    })
  }
  return { a, b, count, exact }
}

/** Per-run coefficients of the weighted mean, for the hypothesis "true difference = delta". */
function coefs(runs: number[][], delta: number): number[] {
  const w = runs.map((xs) => {
    const msq = xs.reduce((s, x) => s + (x - delta) ** 2, 0) / xs.length
    return xs.length / Math.max(msq, 1e-12)
  })
  const sw = w.reduce((s, x) => s + x, 0)
  return w.map((x, i) => x / sw / runs[i].length)
}

function pAt(runs: number[][], fl: Flips, delta: number): number {
  const c = coefs(runs, delta)
  const stat = (i: number, sa: number, sb: number) => c[i] * (sa - delta * sb)
  let obs = 0
  runs.forEach((xs, i) => { obs += stat(i, xs.reduce((s, x) => s + x, 0), xs.length) })
  obs = Math.abs(obs)
  const tol = 1e-9 * (1 + obs)
  let hits = 0
  for (let k = 0; k < fl.count; k++) {
    let t = 0
    for (let i = 0; i < runs.length; i++) t += stat(i, fl.a[i][k], fl.b[i][k])
    if (Math.abs(t) >= obs - tol) hits++
  }
  return fl.exact ? hits / fl.count : (hits + 1) / (fl.count + 1)
}

/** Upper tail of the chi-square distribution (series / continued fraction for the incomplete gamma). */
export function chiSquareSf(x: number, df: number): number {
  if (x <= 0) return 1
  if (df === 1) return 2 * (1 - normCdf(Math.sqrt(x)))
  if (df === 2) return Math.exp(-x / 2)
  const a = df / 2, z = x / 2
  const lg = lnGamma(a)
  if (z < a + 1) {
    let sum = 1 / a, term = sum
    for (let n = 1; n < 500; n++) { term *= z / (a + n); sum += term; if (term < sum * 1e-14) break }
    return Math.max(0, 1 - sum * Math.exp(-z + a * Math.log(z) - lg))
  }
  let b = z + 1 - a, c = 1e300, d = 1 / b, h = d
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a)
    b += 2
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < 1e-14) break
  }
  return Math.min(1, Math.exp(-z + a * Math.log(z) - lg) * h)
}

function lnGamma(x: number): number {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]
  let y = x
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5)
  let ser = 1.000000000190015
  for (const k of g) ser += k / ++y
  return -tmp + Math.log((2.5066282746310005 * ser) / x)
}

export function heterogeneity(runs: number[][]): Heterogeneity | null {
  const ok = runs.filter((xs) => xs.length >= 2)
  if (ok.length < 2) return null
  const m = ok.map((xs) => xs.reduce((s, x) => s + x, 0) / xs.length)
  const v = ok.map((xs, i) => Math.max(xs.reduce((s, x) => s + (x - m[i]) ** 2, 0) / (xs.length - 1), 1e-12) / xs.length)
  const w = v.map((x) => 1 / x)
  const fe = w.reduce((s, x, i) => s + x * m[i], 0) / w.reduce((s, x) => s + x, 0)
  const q = w.reduce((s, x, i) => s + x * (m[i] - fe) ** 2, 0)
  const df = ok.length - 1
  const p = chiSquareSf(q, df)
  return { q, df, p, disagree: p < DISAGREE_BELOW, opposite: m.some((x) => x > 0) && m.some((x) => x < 0) }
}

/** Combine the pair differences of several runs. `withCi: false` skips the interval (simulation). */
export function combineRuns(runs: number[][], opts: { alpha?: number; exactUpTo?: number; draws?: number; seed?: number; withCi?: boolean } = {}): CombinedResult | null {
  const { alpha = 0.05, exactUpTo = 14, draws = 20000, seed = 1, withCi = true } = opts
  const used = runs.filter((xs) => xs.length >= 1)
  const n = used.reduce((s, r) => s + r.length, 0)
  if (used.length === 0 || n < 2) return null
  const fl = flips(used, exactUpTo, draws, seed)
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
  const m = used.map(mean)
  const se = used.map((xs, i) => (xs.length >= 2 ? Math.sqrt(xs.reduce((s, x) => s + (x - m[i]) ** 2, 0) / (xs.length - 1) / xs.length) : NaN))
  // The reported estimate: each run's mean weighted by the inverse of its variance (SE²). If a run
  // has too few pairs for a variance, runs are weighted by their number of pairs instead.
  const ivw = se.every((x) => Number.isFinite(x) && x > 0) ? se.map((x) => 1 / (x * x)) : used.map((xs) => xs.length)
  const sw = ivw.reduce((s, x) => s + x, 0)
  const weights = ivw.map((x) => x / sw)
  const estimate = weights.reduce((s, w, i) => s + w * m[i], 0)
  // Where the test is centred (its statistic is zero there, so p = 1): the start for inverting it.
  const wAt = (d: number) => used.map((xs) => xs.length / Math.max(xs.reduce((s, x) => s + (x - d) ** 2, 0) / xs.length, 1e-12))
  const f = (d: number) => wAt(d).reduce((s, w, i) => s + w * (m[i] - d), 0)
  let lo = Math.min(...m), hi = Math.max(...m)
  for (let k = 0; k < 60 && hi - lo > 1e-12; k++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid }
  const centre = pAt(used, fl, estimate) > alpha ? estimate : (lo + hi) / 2
  const p = pAt(used, fl, 0)
  let ci: [number, number] | null = null
  const pMin = fl.exact ? 2 / fl.count : 1 / (fl.count + 1)
  if (withCi && pMin <= alpha) {
    const all = used.flat()
    const spread = Math.max(...all) - Math.min(...all) || Math.abs(estimate) || 1
    const bound = (dir: 1 | -1) => {
      let inside = centre, outside = centre + dir * spread
      for (let k = 0; k < 40 && pAt(used, fl, outside) > alpha; k++) outside += dir * spread
      for (let k = 0; k < 40; k++) {
        const mid = (inside + outside) / 2
        if (pAt(used, fl, mid) > alpha) inside = mid
        else outside = mid
      }
      return inside
    }
    ci = [bound(-1), bound(1)]
  }
  return {
    estimate, ci, p, n, exact: fl.exact, patterns: fl.count, diffs: used.flat(),
    runs: used.map((xs, i) => ({ estimate: m[i], se: se[i], n: xs.length, weight: weights[i] })),
    heterogeneity: heterogeneity(used),
  }
}

/** p-value of "true combined difference = delta" (for simulations of coverage). */
export function combinedPAt(runs: number[][], delta: number, opts: { exactUpTo?: number; draws?: number; seed?: number } = {}): number {
  const { exactUpTo = 14, draws = 20000, seed = 1 } = opts
  const used = runs.filter((xs) => xs.length >= 1)
  return pAt(used, flips(used, exactUpTo, draws, seed), delta)
}

export interface CombinedRuns {
  /** Runs in date order, with the ones that could be analyzed first-class and the rest listed. */
  used: { e: Experiment; r: AnalysisResult }[]
  skipped: { e: Experiment; reason: string }[]
  combined: CombinedResult
  verdict: VerdictKind
}

/** Runs of the same question as `e` that have finished as planned and can be combined. */
export function siblingRuns(e: Experiment, all: Experiment[], today: string): Experiment[] {
  const key = questionKey(e.protocol)
  return all
    .filter((x) => questionKey(x.protocol) === key && !!x.demo === !!e.demo && !x.endedEarlyAt && resultsUnlocked(x, today))
    .sort((a, b) => a.protocol.design.startDate.localeCompare(b.protocol.design.startDate))
}

/** Combine analyzed runs; null unless at least two have a primary result. */
export function combineAnalyzed(items: { e: Experiment; r: AnalysisResult }[], plan: { smallest: number; alpha: number; hintBelow: number }): CombinedRuns | null {
  const used = items.filter((x) => x.r.primary && x.r.primary.n >= 2)
  const skipped = items.filter((x) => !used.includes(x)).map((x) => ({ e: x.e, reason: 'not enough measured pairs in the imported data' }))
  if (used.length < 2) return null
  const combined = combineRuns(used.map((x) => x.r.primary!.diffs), { alpha: plan.alpha })
  if (!combined) return null
  return { used, skipped, combined, verdict: verdictFor(combined, plan.smallest, plan.alpha, plan.hintBelow) }
}
