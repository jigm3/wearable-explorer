// Experiment design: randomized pairs of alternating blocks, washout days, and a duration
// estimate from the person's own day-to-day variability.
//
// The plan is a run of PAIRS. Each pair is one block of plan A (the change) and one block of
// plan B (your usual), in an order a coin flip decides (AB or BA), independently for each pair.
// The first `washoutDays` of every block are lived on that block's plan but left out of the
// analysis, so a previous block's lingering effect does not blur the comparison. Pairing and
// randomizing the order is the multiple-crossover n-of-1 design (see the n-of-1 sources in
// SOURCES.md), and it is what makes the randomization test in analysis.ts valid.
import { addDays, daysBetween } from '../lib/time'
import { tCdf, tQuantile } from '../stats/stats'
import { mulberry32 } from '../lib/random'
import type { Dataset } from '../model/types'
import type { OutcomeId } from './templates'

export type Condition = 'A' | 'B'
export type PairOrder = 'AB' | 'BA'

export interface Design {
  /** Days in each block, 3–7. */
  blockDays: number
  /** Days at the start of each block lived on the plan but left out of the analysis. */
  washoutDays: number
  /** Number of AB/BA pairs. */
  pairs: number
  /** First day of the first block (YYYY-MM-DD). */
  startDate: string
  /** Seed the pair orders were drawn from, kept so anyone can re-derive them. */
  seed: number
  /** Randomized order of each pair. */
  order: PairOrder[]
}

export const BLOCK_DAYS = [3, 4, 5, 6, 7] as const
export const WASHOUT_DAYS = [0, 1, 2] as const
/**
 * Fewest pairs that can ever give p < 0.05: an exact sign-flip test over n pairs has a smallest
 * two-sided p-value of 2 / 2^n, which first drops below 0.05 at n = 6 (2/64 = 0.031).
 */
export const MIN_PAIRS = 6
/**
 * With a second outcome (E4) the main one may be tested at α/2 = 0.025 (Holm), which an exact
 * test first reaches at n = 7 (2/128 = 0.016).
 */
export const MIN_PAIRS_WITH_SECONDARY = 7
export const MAX_PAIRS = 16
export const TARGET_POWER = 0.8

/** A fresh random seed from the browser's cryptographic random source. */
export function newSeed(): number {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0]
}

/** Derive each pair's order from the seed: a fair coin per pair. */
export function randomOrder(seed: number, pairs: number): PairOrder[] {
  const r = mulberry32(seed)
  return Array.from({ length: pairs }, () => (r() < 0.5 ? 'AB' : 'BA'))
}

export function makeDesign(opts: { blockDays: number; washoutDays: number; pairs: number; startDate: string; seed: number }): Design {
  return { ...opts, order: randomOrder(opts.seed, opts.pairs) }
}

export interface PlanDay {
  date: string
  /** 0-based day number in the experiment. */
  index: number
  pair: number
  /** 0-based block number (two per pair). */
  block: number
  dayInBlock: number
  condition: Condition
  washout: boolean
}

export const totalDays = (d: Design) => d.pairs * 2 * d.blockDays
export const endDate = (d: Design) => addDays(d.startDate, totalDays(d) - 1)

/** Every day of the plan, in order. */
export function schedule(d: Design): PlanDay[] {
  const out: PlanDay[] = []
  for (let p = 0; p < d.pairs; p++) {
    for (let half = 0; half < 2; half++) {
      const condition = d.order[p][half] as Condition
      const block = p * 2 + half
      for (let k = 0; k < d.blockDays; k++) {
        const index = block * d.blockDays + k
        out.push({ date: addDays(d.startDate, index), index, pair: p, block, dayInBlock: k, condition, washout: k < d.washoutDays })
      }
    }
  }
  return out
}

/** The plan for one date, or null outside the experiment. */
export function planFor(d: Design, date: string): PlanDay | null {
  const i = daysBetween(d.startDate, date)
  if (i < 0 || i >= totalDays(d)) return null
  const block = Math.floor(i / d.blockDays), pair = Math.floor(block / 2), half = block % 2
  const dayInBlock = i % d.blockDays
  return { date, index: i, pair, block, dayInBlock, condition: d.order[pair][half] as Condition, washout: dayInBlock < d.washoutDays }
}

// ---------- outcomes ----------

/**
 * How HRV and resting heart rate are measured for an experiment, fixed when the plan is locked.
 * - 'daily': the day's value as exported (Apple: the mean of the day's HRV samples and Apple's own
 *   resting-HR estimate, which HealthKit builds from sedentary samples throughout the day; WHOOP: as exported).
 * - 'overnight' (Apple Watch only): the mean of the HRV samples, or of the heart-rate samples, taken
 *   between sleep onset and wake. A night with too few samples falls back to that day's daily value,
 *   and the results say how many did.
 */
export type OutcomeMeasure = 'daily' | 'overnight'

/** Fewest samples inside the sleep window for an overnight value (Apple writes HRV only a few times a night). */
export const MIN_OVERNIGHT_HRV_SAMPLES = 1
export const MIN_OVERNIGHT_HR_SAMPLES = 10
/** Overnight is chosen when at least this share of recent nights have an overnight value. */
export const OVERNIGHT_COVERAGE = 0.7

function overnightValue(n: Dataset['nights'][number], outcome: OutcomeId): number | null {
  if (outcome === 'hrv') return n.hrvSleep != null && (n.hrvSleepN ?? 0) >= MIN_OVERNIGHT_HRV_SAMPLES ? n.hrvSleep : null
  if (outcome === 'rhr') return n.hrSleep != null && (n.hrSleepN ?? 0) >= MIN_OVERNIGHT_HR_SAMPLES ? n.hrSleep : null
  return null
}

export interface OutcomePoint { value: number; fallback: boolean }

/**
 * The outcome that belongs to a habit day: the measurement from the NEXT morning. A habit lived
 * on Tuesday is followed by Tuesday night's sleep (stored under Wednesday, the wake date) and by
 * Wednesday's resting HR, HRV and recovery. With the overnight measure, Tuesday night's HRV or
 * heart rate while asleep is used, falling back to Wednesday's daily value (marked `fallback`).
 */
export function outcomePoints(ds: Dataset, outcome: OutcomeId, measure: OutcomeMeasure = 'daily'): Map<string, OutcomePoint> {
  const m = new Map<string, OutcomePoint>()
  if (outcome === 'sleep') {
    for (const n of ds.nights) if (n.asleepMin > 0) m.set(addDays(n.date, -1), { value: n.asleepMin, fallback: false })
    return m
  }
  const useNights = measure === 'overnight' && (outcome === 'hrv' || outcome === 'rhr')
  for (const d of ds.days) {
    const v = outcome === 'hrv' ? d.hrv : outcome === 'rhr' ? d.restingHr : d.recovery
    if (v != null && Number.isFinite(v)) m.set(addDays(d.date, -1), { value: v, fallback: useNights })
  }
  if (useNights) for (const n of ds.nights) {
    const v = overnightValue(n, outcome)
    if (v !== null && Number.isFinite(v)) m.set(addDays(n.date, -1), { value: v, fallback: false })
  }
  return m
}

/** Habit day → next morning's value (see outcomePoints). */
export function outcomeByHabitDay(ds: Dataset, outcome: OutcomeId, measure: OutcomeMeasure = 'daily'): Map<string, number> {
  return new Map([...outcomePoints(ds, outcome, measure)].map(([k, p]) => [k, p.value]))
}

/** Share of the nights in the `days` before `lastDay` that have an overnight value for this outcome. */
export function overnightCoverage(ds: Dataset, outcome: OutcomeId, lastDay?: string, days = 120): number {
  if (ds.kind !== 'apple' || (outcome !== 'hrv' && outcome !== 'rhr') || !ds.nights.length) return 0
  const to = lastDay ?? ds.nights[ds.nights.length - 1].date
  const from = addDays(to, -(days - 1))
  const recent = ds.nights.filter((n) => n.date >= from && n.date <= to)
  if (recent.length < 21) return 0
  return recent.filter((n) => overnightValue(n, outcome) !== null).length / recent.length
}

/** The measure a new plan locks in: overnight for Apple Watch HRV or heart rate when most nights have it. */
export function chooseMeasure(ds: Dataset, outcome: OutcomeId, lastDay?: string): OutcomeMeasure {
  return overnightCoverage(ds, outcome, lastDay) >= OVERNIGHT_COVERAGE ? 'overnight' : 'daily'
}

export interface Variability {
  /** Day-to-day standard deviation. */
  sd: number
  /** Lag-1 autocorrelation (how much one day resembles the day before), clamped to 0–0.9. */
  rho: number
  /** Raw lag-1 autocorrelation before clamping. */
  rhoRaw: number
  /** Days with a value. */
  n: number
  mean: number
  from: string
  to: string
}

/** Lag-1 autocorrelation of a series with gaps (pairs of consecutive non-missing days). */
export function lag1(xs: (number | null)[]): number {
  const vals = xs.filter((x): x is number => x !== null)
  if (vals.length < 3) return 0
  const m = vals.reduce((a, b) => a + b, 0) / vals.length
  let num = 0, den = 0
  for (const x of vals) den += (x - m) ** 2
  for (let i = 1; i < xs.length; i++) {
    const a = xs[i - 1], b = xs[i]
    if (a !== null && b !== null) num += (a - m) * (b - m)
  }
  return den > 0 ? num / den : 0
}

/** Baseline variability of an outcome over the `days` habit days ending on `lastDay`. */
export function baselineVariability(ds: Dataset, outcome: OutcomeId, lastDay?: string, days = 120, measure: OutcomeMeasure = 'daily'): Variability | null {
  const byDay = outcomeByHabitDay(ds, outcome, measure)
  if (!byDay.size) return null
  const keys = [...byDay.keys()].sort()
  const to = lastDay ?? keys[keys.length - 1]
  const from = addDays(to, -(days - 1))
  const series: (number | null)[] = []
  for (let k = 0; k < days; k++) series.push(byDay.get(addDays(from, k)) ?? null)
  const vals = series.filter((x): x is number => x !== null)
  if (vals.length < 21) return null
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length - 1))
  const rhoRaw = lag1(series)
  return { sd, rho: Math.min(0.9, Math.max(0, rhoRaw)), rhoRaw, n: vals.length, mean, from, to }
}

// ---------- duration estimate ----------

/**
 * Variance of the mean of m consecutive days when days follow an AR(1) pattern with lag-1
 * autocorrelation rho: sd²/m · (1 + 2 Σ_{k=1}^{m−1} (1 − k/m) ρ^k). With rho = 0 this is the
 * familiar sd²/m; positive autocorrelation makes a block mean noisier than independent days.
 */
export function blockMeanVariance(sd: number, rho: number, m: number): number {
  let s = 1
  for (let k = 1; k < m; k++) s += 2 * (1 - k / m) * rho ** k
  return (sd * sd / m) * s
}

/** SD of one pair's difference (mean of its A block − mean of its B block). */
export function pairDiffSd(v: Pick<Variability, 'sd' | 'rho'>, blockDays: number, washoutDays: number): number {
  return Math.sqrt(2 * blockMeanVariance(v.sd, v.rho, Math.max(1, blockDays - washoutDays)))
}

/**
 * Approximate chance of a clear result (two-sided, alpha 0.05) with n pairs when the true effect
 * is `delta`, using the t-test the randomization test closely tracks for n ≥ 6 (power of a
 * one-sample t-test, with the noncentral t approximated by a shifted central t, so it is
 * exactly alpha when delta is 0).
 * docs/EXPERIMENT-VALIDATION.md compares this prediction with simulated power.
 */
export function powerFor(n: number, delta: number, sdDiff: number, alpha = 0.05): number {
  if (n < 2 || sdDiff <= 0) return 0
  const t = tQuantile(1 - alpha / 2, n - 1)
  const lambda = (Math.abs(delta) * Math.sqrt(n)) / sdDiff
  return 1 - tCdf(t - lambda, n - 1) + tCdf(-t - lambda, n - 1)
}

export interface Estimate {
  /** Recommended number of pairs (MIN_PAIRS–MAX_PAIRS). */
  pairs: number
  power: number
  days: number
  weeks: number
  sdDiff: number
  /** True when even MAX_PAIRS does not reach the target power. */
  underpowered: boolean
  /** Power for each possible number of pairs. */
  curve: { pairs: number; power: number; weeks: number }[]
}

/**
 * `alpha` is the level the main outcome is sized for: 0.05, or 0.025 when a second outcome is
 * declared (the Holm correction's first step; conservative, since it can end up tested at 0.05).
 */
export function estimateDuration(v: Pick<Variability, 'sd' | 'rho'>, delta: number, blockDays: number, washoutDays: number, alpha = 0.05): Estimate {
  const sdDiff = pairDiffSd(v, blockDays, washoutDays)
  const curve = []
  const min = alpha < 0.05 ? MIN_PAIRS_WITH_SECONDARY : MIN_PAIRS
  for (let n = min; n <= MAX_PAIRS; n++) curve.push({ pairs: n, power: powerFor(n, delta, sdDiff, alpha), weeks: (n * 2 * blockDays) / 7 })
  const hit = curve.find((c) => c.power >= TARGET_POWER)
  const pick = hit ?? curve[curve.length - 1]
  const days = pick.pairs * 2 * blockDays
  return { pairs: pick.pairs, power: pick.power, days, weeks: days / 7, sdDiff, underpowered: !hit, curve }
}

/** "about 6 weeks", "about 3 months". */
export function durationWords(days: number): string {
  const weeks = Math.round(days / 7)
  if (weeks <= 12) return `about ${weeks} week${weeks === 1 ? '' : 's'}`
  const months = Math.round(days / 30.4)
  return `about ${months} months`
}
