// Analysis of a finished (or ended-early) experiment, exactly as the locked protocol says.
//
//   1. Each habit day is matched with the next morning's measurement (design.outcomeByHabitDay).
//   2. Washout days are dropped; each block is summarized by the mean of its remaining days.
//      A block with fewer than `minDaysPerBlock` measured days is missing, and so is its pair.
//   3. Each pair gives one difference: mean of its A block − mean of its B block.
//   4. The estimate is the mean of the pair differences.
//   5. p-value: an exact sign-flip randomization test. Under "the habit makes no difference",
//      the coin flip that ordered each pair is the only thing that decided which block was A, so
//      flipping any pair's order is as likely as what happened, and flips that pair's difference.
//      The p-value is the share of all 2^n equally likely orders whose mean difference is at
//      least as far from zero as the observed one. Because the unit of analysis is the block,
//      not the day, day-to-day autocorrelation inside blocks cannot make the test overconfident
//      (it would if each day were treated as an independent observation; see validation.ts).
//   6. 95% confidence interval: every shift δ the same test would NOT reject at 5% when
//      applied to (difference − δ), found by bisection (inverting the test).
import { addDays } from '../lib/time'
import { mulberry32 } from '../lib/random'
import { welch } from '../stats/stats'
import type { Dataset } from '../model/types'
import { MIN_PAIRS, lag1, outcomePoints, schedule, type Condition, type PlanDay } from './design'
import type { CheckIn, Experiment, Protocol } from './protocol'
import { lastPlanDay } from './protocol'

export interface DayValue extends PlanDay {
  value: number | null
  stuck: boolean | null
  /** Overnight measure only: this day's value is the daily value because the night had too few samples. */
  fallback?: boolean
}

export interface BlockSummary {
  pair: number
  block: number
  condition: Condition
  start: string
  end: string
  /** Analyzed (non-washout) days that have a measurement. */
  n: number
  mean: number | null
  /** Same, counting only days checked in as stuck to the plan. */
  nStuck: number
  meanStuck: number | null
}

export interface PairSummary { pair: number; order: 'AB' | 'BA'; a: number | null; b: number | null; diff: number | null }

export interface TestResult {
  /** Mean of pair differences (A − B). */
  estimate: number
  /** Confidence interval; null when no interval can be formed (too few pairs). */
  ci: [number, number] | null
  p: number
  /** Complete pairs used. */
  n: number
  exact: boolean
  /** Number of sign patterns the p-value was computed over. */
  patterns: number
  /** Pair differences used. */
  diffs: number[]
}

export interface Adherence {
  /** Plan days up to today (or the end). */
  planned: number
  answered: number
  stuck: number
  /** stuck / planned: unanswered days count as not confirmed. */
  rate: number
  byCondition: Record<Condition, { planned: number; stuck: number; rate: number }>
}

export type VerdictKind = 'clear' | 'clear-small' | 'no-meaningful' | 'hint' | 'inconclusive' | 'not-enough-data'

export interface AnalysisResult {
  days: DayValue[]
  blocks: BlockSummary[]
  pairs: PairSummary[]
  primary: TestResult | null
  perProtocol: TestResult | null
  /** Day-level Welch t-test treating every day as independent, shown only for contrast. */
  naive: { diff: number; p: number; ci: [number, number]; nA: number; nB: number } | null
  /** Lag-1 autocorrelation of day values around their block means, and the equivalent number of independent days. */
  autocorrelation: { rho: number; days: number; effectiveDays: number } | null
  adherence: Adherence
  verdict: VerdictKind
  lowAdherence: boolean
  exploratory: boolean
  /** Last habit day that has a measurement, and planned analyzed days still without one. */
  coverage: { lastMeasured: string | null; analyzedDays: number; measuredDays: number; fallbackDays: number }
}

const meanOf = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

// ---------- the randomization test ----------

interface Patterns { sd: Float64Array; s1: Float64Array; count: number; exact: boolean }

/** Every sign pattern (exact) or a seeded sample of them, as Σ s_i d_i and Σ s_i. */
function patterns(diffs: number[], exactUpTo: number, draws: number, seed = 1): Patterns {
  const n = diffs.length
  if (n <= exactUpTo) {
    const count = 1 << n
    const sd = new Float64Array(count), s1 = new Float64Array(count)
    for (let k = 0; k < count; k++) {
      let a = 0, b = 0
      for (let i = 0; i < n; i++) { const s = (k >> i) & 1 ? -1 : 1; a += s * diffs[i]; b += s }
      sd[k] = a; s1[k] = b
    }
    return { sd, s1, count, exact: true }
  }
  const r = mulberry32(seed)
  const sd = new Float64Array(draws), s1 = new Float64Array(draws)
  for (let k = 0; k < draws; k++) {
    let a = 0, b = 0
    for (let i = 0; i < n; i++) { const s = r() < 0.5 ? -1 : 1; a += s * diffs[i]; b += s }
    sd[k] = a; s1[k] = b
  }
  return { sd, s1, count: draws, exact: false }
}

/** Two-sided p-value of the shift-δ hypothesis: differences minus δ are symmetric around zero. */
function pAt(pt: Patterns, sum: number, n: number, delta: number): number {
  const obs = Math.abs(sum - n * delta)
  const tol = 1e-9 * (1 + obs)
  let c = 0
  for (let k = 0; k < pt.count; k++) if (Math.abs(pt.sd[k] - delta * pt.s1[k]) >= obs - tol) c++
  return pt.exact ? c / pt.count : (c + 1) / (pt.count + 1)
}

export function signFlipTest(diffs: number[], opts: { alpha?: number; exactUpTo?: number; draws?: number; seed?: number; withCi?: boolean } = {}): TestResult {
  const { alpha = 0.05, exactUpTo = 14, draws = 20000, seed = 1, withCi = true } = opts
  const n = diffs.length
  const sum = diffs.reduce((a, b) => a + b, 0)
  const estimate = sum / n
  const pt = patterns(diffs, exactUpTo, draws, seed)
  const p = pAt(pt, sum, n, 0)
  let ci: [number, number] | null = null
  // The smallest p-value any shift can reach: 2/2^n exactly. Below alpha only from 6 pairs.
  const pMin = pt.exact ? 2 / pt.count : 1 / (pt.count + 1)
  if (withCi && n >= 2 && pMin <= alpha) {
    const spread = Math.max(...diffs) - Math.min(...diffs) || Math.abs(estimate) || 1
    const bound = (dir: 1 | -1) => {
      let inside = estimate, outside = estimate + dir * spread
      for (let k = 0; k < 60 && pAt(pt, sum, n, outside) > alpha; k++) outside += dir * spread
      for (let k = 0; k < 60; k++) {
        const mid = (inside + outside) / 2
        if (pAt(pt, sum, n, mid) > alpha) inside = mid
        else outside = mid
      }
      return inside
    }
    ci = [bound(-1), bound(1)]
  }
  return { estimate, ci, p, n, exact: pt.exact, patterns: pt.count, diffs }
}

/** The randomization distribution of the mean pair difference (for the histogram on the report). */
export function nullDistribution(diffs: number[], exactUpTo = 14, draws = 20000): number[] {
  const pt = patterns(diffs, exactUpTo, draws)
  return Array.from(pt.sd, (x) => x / diffs.length)
}

// ---------- the whole analysis ----------

export function dayValues(p: Protocol, ds: Dataset | Map<string, number>, checkins: Map<string, CheckIn>): DayValue[] {
  if (ds instanceof Map) return schedule(p.design).map((d) => ({ ...d, value: ds.get(d.date) ?? null, stuck: checkins.get(d.date)?.stuck ?? null }))
  const points = outcomePoints(ds, p.outcome.id, p.outcome.measure ?? 'daily')
  return schedule(p.design).map((d) => {
    const pt = points.get(d.date)
    return { ...d, value: pt?.value ?? null, stuck: checkins.get(d.date)?.stuck ?? null, ...(pt?.fallback ? { fallback: true } : {}) }
  })
}

export function summarizeBlocks(p: Protocol, days: DayValue[]): BlockSummary[] {
  const min = p.analysis.minDaysPerBlock
  const out: BlockSummary[] = []
  for (let b = 0; b < p.design.pairs * 2; b++) {
    const ds = days.filter((d) => d.block === b)
    const used = ds.filter((d) => !d.washout && d.value !== null)
    const stuck = used.filter((d) => d.stuck === true)
    out.push({
      pair: Math.floor(b / 2), block: b, condition: ds[0].condition, start: ds[0].date, end: ds[ds.length - 1].date,
      n: used.length, mean: used.length >= min ? meanOf(used.map((d) => d.value!)) : null,
      nStuck: stuck.length, meanStuck: stuck.length >= min ? meanOf(stuck.map((d) => d.value!)) : null,
    })
  }
  return out
}

function pairDiffs(p: Protocol, blocks: BlockSummary[], key: 'mean' | 'meanStuck'): PairSummary[] {
  return p.design.order.map((order, pair) => {
    const bl = blocks.filter((b) => b.pair === pair)
    const a = bl.find((b) => b.condition === 'A')?.[key] ?? null
    const b = bl.find((b) => b.condition === 'B')?.[key] ?? null
    return { pair, order, a, b, diff: a !== null && b !== null ? a - b : null }
  })
}

export function adherenceOf(days: DayValue[], upTo: string): Adherence {
  const planned = days.filter((d) => d.date <= upTo)
  const by = (c: Condition) => {
    const xs = planned.filter((d) => d.condition === c)
    const stuck = xs.filter((d) => d.stuck === true).length
    return { planned: xs.length, stuck, rate: xs.length ? stuck / xs.length : 0 }
  }
  const stuck = planned.filter((d) => d.stuck === true).length
  return {
    planned: planned.length, answered: planned.filter((d) => d.stuck !== null).length, stuck,
    rate: planned.length ? stuck / planned.length : 0, byCondition: { A: by('A'), B: by('B') },
  }
}

export function verdictFor(t: TestResult | null, smallest: number, alpha: number, hintBelow: number): VerdictKind {
  if (!t || t.n < MIN_PAIRS || !t.ci) return 'not-enough-data'
  const [lo, hi] = t.ci
  if (t.p < alpha) return Math.max(Math.abs(lo), Math.abs(hi)) < smallest ? 'clear-small' : 'clear'
  if (lo > -smallest && hi < smallest) return 'no-meaningful'
  if (t.p < hintBelow) return 'hint'
  return 'inconclusive'
}

/**
 * Analyze an experiment. `ds` is the imported dataset, or (for simulations) a map from habit day
 * to the next morning's value.
 */
export function analyze(e: Experiment, ds: Dataset | Map<string, number>, checkins: Map<string, CheckIn>, today: string): AnalysisResult {
  const p = e.protocol
  const a = p.analysis
  const days = dayValues(p, ds, checkins)
  const blocks = summarizeBlocks(p, days)
  const pairs = pairDiffs(p, blocks, 'mean')
  const ppPairs = pairDiffs(p, blocks, 'meanStuck')
  const opts = { alpha: 1 - a.level, exactUpTo: a.exactUpTo, draws: a.monteCarloDraws }
  const diffs = pairs.map((x) => x.diff).filter((x): x is number => x !== null)
  const ppDiffs = ppPairs.map((x) => x.diff).filter((x): x is number => x !== null)
  const primary = diffs.length >= 2 ? signFlipTest(diffs, opts) : null
  const perProtocol = ppDiffs.length >= 2 ? signFlipTest(ppDiffs, opts) : null

  const analyzed = days.filter((d) => !d.washout)
  const measured = analyzed.filter((d) => d.value !== null)
  const A = measured.filter((d) => d.condition === 'A').map((d) => d.value!)
  const B = measured.filter((d) => d.condition === 'B').map((d) => d.value!)
  let naive: AnalysisResult['naive'] = null
  if (A.length >= 3 && B.length >= 3) {
    const w = welch(A, B)
    naive = { diff: w.diff, p: w.p, ci: w.ci, nA: A.length, nB: B.length }
  }

  // Autocorrelation of what is left after taking out each block's own level.
  let autocorrelation: AnalysisResult['autocorrelation'] = null
  if (measured.length >= 10) {
    const blockMean = new Map(blocks.map((b) => [b.block, b.n ? meanOf(analyzed.filter((d) => d.block === b.block && d.value !== null).map((d) => d.value!)) : 0]))
    const resid = analyzed.map((d) => (d.value === null ? null : d.value - blockMean.get(d.block)!))
    const rho = lag1(resid)
    const r = Math.max(0, rho)
    autocorrelation = { rho, days: measured.length, effectiveDays: Math.max(1, Math.round((measured.length * (1 - r)) / (1 + r))) }
  }

  const end = lastPlanDay(e)
  const upTo = e.endedEarlyAt ? e.endedEarlyAt.slice(0, 10) : today < end ? addDays(today, -1) : end
  const adherence = adherenceOf(days, upTo)
  const lastMeasured = [...days].reverse().find((d) => d.value !== null)?.date ?? null

  return {
    days, blocks, pairs, primary, perProtocol, naive, autocorrelation, adherence,
    verdict: verdictFor(primary, p.outcome.smallestChange, a.alpha, a.hintBelow),
    lowAdherence: adherence.rate < a.adherenceFlag,
    exploratory: !!e.endedEarlyAt,
    coverage: { lastMeasured, analyzedDays: analyzed.length, measuredDays: measured.length, fallbackDays: measured.filter((d) => d.fallback).length },
  }
}
