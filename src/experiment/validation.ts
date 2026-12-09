// Simulation checks for the experiment analysis (docs/EXPERIMENT-VALIDATION.md, guarded by
// tests/experiment.validation.test.ts).
//
// Each simulated experiment draws a fresh randomized plan (new seed), then a day-level outcome
// series with the features that make real wearable data hard: AR(1) day-to-day autocorrelation,
// an optional weekly rhythm and slow drift, missing days, and imperfect adherence (a planted
// effect only acts on plan A days the person actually stuck to). The pre-registered analysis
// (analysis.ts, unchanged) is then run exactly as the app runs it.
//
// The full XML generator (src/synthetic/generator.ts, `planted` option) plants the same kind of
// effect end to end; it is too slow for thousands of runs, so it is used for the demo and for a
// smaller cross-check in scripts/validate-experiment.ts.
import { mulberry32 } from '../lib/random'
import { addDays } from '../lib/time'
import { tCdf, welch } from '../stats/stats'
import { analyze } from './analysis'
import { makeDesign, schedule, type Design } from './design'
import { combineRuns, combinedPAt } from './combine'
import { defaultAnalysisPlan, type CheckIn, type Experiment, type Protocol } from './protocol'

export interface Scenario {
  name: string
  /** Day-to-day SD of the outcome around its level. */
  sd: number
  /** Lag-1 autocorrelation of the day-to-day noise. */
  rho: number
  /** True effect of a stuck-to plan A day on the next morning (0 for the null). */
  effect: number
  blockDays: number
  washoutDays: number
  pairs: number
  /** Weekend bump (added on Sat/Sun habit days). */
  weekend?: number
  /** Linear drift over the whole experiment (start to end). */
  drift?: number
  /** Share of days with no measurement. */
  missing?: number
  /** Share of days the person sticks to the plan. */
  adherence?: number
  /** Share of the effect that carries over into the next block's first day. */
  carryover?: number
  /**
   * Disruptions (E2): each habit day starts one with probability `rate`; it lowers the next two
   * mornings by `size`. The person marks its first day as not a normal day with probability
   * `markProb`. `randomMarks` marks that share of days at random, unrelated to anything.
   */
  disruptions?: { rate: number; size: number; markProb: number }
  randomMarks?: number
  /** Analyze with the plan's exclusion rule switched off (to compare). */
  noExclusion?: boolean
  /**
   * E4: a declared second outcome whose day-to-day noise correlates `corr` with the main one's,
   * with its own true effect (same SD and autocorrelation).
   */
  secondary?: { corr: number; effect: number }
}

export interface SimResult {
  p: number
  estimate: number
  ci: [number, number] | null
  naiveP: number | null
  clear: boolean
  /** The pair differences (A − B) the test used. */
  diffs: number[]
  /** E4: the second outcome was clear after the Holm correction. */
  secondaryClear?: boolean
  /** E4: either outcome would have been "clear" without any correction. */
  anyClearUncorrected?: boolean
}

const START = '2026-01-05' // a Monday

function normal(r: () => number): number {
  let u = 0
  while (u === 0) u = r()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r())
}

/** One simulated experiment, analyzed exactly as the app does. */
export function simulateOnce(s: Scenario, seed: number): SimResult {
  const r = mulberry32(seed)
  const design: Design = makeDesign({ blockDays: s.blockDays, washoutDays: s.washoutDays, pairs: s.pairs, startDate: START, seed: Math.floor(r() * 2 ** 32) })
  const protocol: Protocol = {
    version: 1,
    habit: { id: 'evening-walk', settings: { minutes: '20' }, change: 'An easy 20-minute walk after dinner', usual: 'No planned evening walk' },
    outcome: { id: 'hrv', name: 'HRV', unit: 'ms', smallestChange: 5 },
    design, analysis: { ...defaultAnalysisPlan(design), ...(s.noExclusion ? { exclusion: undefined } : {}), ...(s.secondary ? { multiplicity: 'holm' as const } : {}) },
    ...(s.secondary ? { secondary: { id: 'rhr' as const, name: 'Resting heart rate', unit: 'bpm', smallestChange: 5 } } : {}),
    baseline: { sd: s.sd, rho: s.rho, rhoRaw: s.rho, n: 120, mean: 50, from: '', to: '', source: 'simulation' },
    estimate: { recommendedPairs: s.pairs, power: 0 },
  }
  const e: Experiment = { id: `sim-${seed}`, protocol, registeredAt: '2026-01-04T20:00:00.000Z', fingerprint: '' }
  const days = schedule(design)
  const values = new Map<string, number>()
  const checkins = new Map<string, CheckIn>()
  // Stationary AR(1) noise: x_t = rho·x_{t-1} + sqrt(1 − rho²)·sd·z_t.
  let x = normal(r) * s.sd
  const k = Math.sqrt(1 - s.rho * s.rho) * s.sd
  // Second outcome (E4 only): its own AR(1) noise, with innovations correlated with the first.
  const r2 = s.secondary ? mulberry32(Math.floor(r() * 2 ** 32)) : null
  let x2 = r2 ? normal(r2) * s.sd : 0
  const values2 = new Map<string, number>()
  let prevEffect = 0
  // Extra random draws only for the E2 scenarios, so every other scenario is unchanged.
  const hit = new Map<string, number>()
  const marks = new Set<string>()
  if (s.disruptions || s.randomMarks) for (const d of days) {
    if (s.disruptions && r() < s.disruptions.rate) {
      // The habit day's own outcome (next morning) and the next one are hit.
      hit.set(d.date, (hit.get(d.date) ?? 0) + s.disruptions.size)
      hit.set(addDays(d.date, 1), (hit.get(addDays(d.date, 1)) ?? 0) + s.disruptions.size)
      if (r() < s.disruptions.markProb) marks.add(d.date)
    }
    if (s.randomMarks && r() < s.randomMarks) marks.add(d.date)
  }
  for (const d of days) {
    const z = normal(r)
    x = s.rho * x + k * z
    const stuck = r() < (s.adherence ?? 1)
    if (r2 && s.secondary) {
      const c = s.secondary.corr
      x2 = s.rho * x2 + k * (c * z + Math.sqrt(1 - c * c) * normal(r2))
      values2.set(d.date, 60 + x2 + (d.condition === 'A' && stuck ? s.secondary.effect : 0))
    }
    checkins.set(d.date, { experimentId: e.id, date: d.date, stuck, at: '', ...(marks.has(d.date) ? { unusual: 'ill' as const } : {}) })
    let v = 50 + x + (s.drift ?? 0) * (d.index / days.length)
    const wd = new Date(`${d.date}T12:00:00Z`).getUTCDay()
    if (s.weekend && (wd === 0 || wd === 6)) v += s.weekend
    const thisEffect = d.condition === 'A' && stuck ? s.effect : 0
    v += thisEffect + (hit.get(d.date) ?? 0)
    // Carry-over: the first day of a block still feels part of the previous block's effect.
    if (s.carryover && d.dayInBlock === 0) v += s.carryover * prevEffect
    if (d.dayInBlock === s.blockDays - 1) prevEffect = d.condition === 'A' ? s.effect : 0
    if (r() >= (s.missing ?? 0)) values.set(d.date, v)
  }
  const res = analyze(e, values, checkins, addDays(days[days.length - 1].date, 2), s.secondary ? values2 : undefined)
  const A = res.days.filter((d) => !d.washout && d.value !== null && d.condition === 'A').map((d) => d.value!)
  const B = res.days.filter((d) => !d.washout && d.value !== null && d.condition === 'B').map((d) => d.value!)
  const t = res.primary
  return {
    p: t?.p ?? 1, estimate: t?.estimate ?? NaN, ci: t?.ci ?? null,
    naiveP: A.length > 2 && B.length > 2 ? welch(A, B).p : null,
    clear: !!t && t.p < 0.05,
    diffs: t?.diffs ?? [],
    ...(res.secondary ? {
      secondaryClear: !!res.secondary.test && res.secondary.test.p < 0.05,
      anyClearUncorrected: (t?.pUncorrected ?? 1) < 0.05 || (res.secondary.test?.pUncorrected ?? 1) < 0.05,
    } : {}),
  }
}

export interface Summary {
  scenario: Scenario
  runs: number
  /** Share of runs with p < 0.05 (the false-positive rate under the null, power otherwise). */
  rate: number
  /** 95% Wilson interval for that share. */
  rateCi: [number, number]
  /** Same for a naive day-level t-test that treats every day as independent. */
  naiveRate: number
  /** Share of runs whose 95% CI contains the true effect (times adherence). */
  coverage: number
  meanEstimate: number
}

export function wilson(k: number, n: number, z = 1.96): [number, number] {
  const p = k / n, d = 1 + (z * z) / n
  const c = p + (z * z) / (2 * n), h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))
  return [(c - h) / d, (c + h) / d]
}

export function runScenario(s: Scenario, runs: number, seed = 1): Summary {
  const r = mulberry32(seed)
  let clear = 0, naive = 0, naiveN = 0, covered = 0, withCi = 0, est = 0
  const truth = s.effect * (s.adherence ?? 1)
  for (let i = 0; i < runs; i++) {
    const out = simulateOnce(s, Math.floor(r() * 2 ** 32))
    if (out.clear) clear++
    if (out.naiveP !== null) { naiveN++; if (out.naiveP < 0.05) naive++ }
    if (out.ci) { withCi++; if (out.ci[0] <= truth && truth <= out.ci[1]) covered++ }
    est += out.estimate
  }
  return { scenario: s, runs, rate: clear / runs, rateCi: wilson(clear, runs), naiveRate: naiveN ? naive / naiveN : NaN, coverage: withCi ? covered / withCi : NaN, meanEstimate: est / runs }
}

export interface CombinedSummary {
  scenario: Scenario
  /** Runs combined per simulated person. */
  k: number
  sims: number
  /** Share with combined p < 0.05 (false-positive rate under the null, power otherwise). */
  rate: number
  rateCi: [number, number]
  /** Share where the combined 95% interval contains the truth (the test at the truth does not reject). */
  coverage: number
  /** Share with runs flagged as disagreeing (Q p < 0.10). */
  disagreeRate: number
  meanEstimate: number
}

/**
 * E3: `sims` simulated people, each running the same experiment `k` times (fresh coin flips),
 * combined as the app does. Coverage uses the test at the true value, which is what the
 * interval inverts, so no interval has to be searched for.
 */
export function runCombinedScenario(s: Scenario, k: number, sims: number, seed = 1, draws = 2000, runEffects?: number[]): CombinedSummary {
  const r = mulberry32(seed)
  const truth = s.effect * (s.adherence ?? 1)
  let clear = 0, covered = 0, disagree = 0, est = 0
  for (let i = 0; i < sims; i++) {
    // `runEffects` gives each run its own true effect (runs that really differ).
    const runs = Array.from({ length: k }, (_, j) => simulateOnce(runEffects ? { ...s, effect: runEffects[j] } : s, Math.floor(r() * 2 ** 32)).diffs)
    const c = combineRuns(runs, { withCi: false, draws, seed: i + 1 })
    if (!c) continue
    if (c.p < 0.05) clear++
    if (combinedPAt(runs, truth, { draws, seed: i + 1 }) > 0.05) covered++
    if (c.heterogeneity?.disagree) disagree++
    est += c.estimate
  }
  return { scenario: s, k, sims, rate: clear / sims, rateCi: wilson(clear, sims), coverage: covered / sims, disagreeRate: disagree / sims, meanEstimate: est / sims }
}

export interface FamilySummary {
  scenario: Scenario
  runs: number
  /** Main outcome clear (after the Holm correction). */
  primaryRate: number
  secondaryRate: number
  /** Either outcome clear after the correction: the family-wise rate under the null. */
  familyRate: number
  familyRateCi: [number, number]
  /** Either outcome clear with no correction, for contrast. */
  uncorrectedRate: number
}

/** E4: main + second outcome, Holm-corrected, as the app analyzes them. */
export function runFamilyScenario(s: Scenario, runs: number, seed = 1): FamilySummary {
  const r = mulberry32(seed)
  let prim = 0, sec = 0, any = 0, raw = 0
  for (let i = 0; i < runs; i++) {
    const out = simulateOnce(s, Math.floor(r() * 2 ** 32))
    if (out.clear) prim++
    if (out.secondaryClear) sec++
    if (out.clear || out.secondaryClear) any++
    if (out.anyClearUncorrected) raw++
  }
  return { scenario: s, runs, primaryRate: prim / runs, secondaryRate: sec / runs, familyRate: any / runs, familyRateCi: wilson(any, runs), uncorrectedRate: raw / runs }
}


/** E5 (not shipped): the flat-prior chance that the true difference is at least `delta`. */
export function chanceAtLeast(diffs: number[], delta: number): number | null {
  const n = diffs.length
  if (n < 2) return null
  const m = diffs.reduce((a, b) => a + b, 0) / n
  const s = Math.sqrt(diffs.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1))
  if (!(s > 0)) return m >= delta ? 1 : 0
  return 1 - tCdf((delta - m) / (s / Math.sqrt(n)), n - 1)
}

export interface CalibrationBin { lo: number; n: number; meanClaim: number; observed: number }
export interface Calibration { name: string; runs: number; ece: number; bins: CalibrationBin[]; worstGap: number; passes: boolean }

/**
 * E5: is "chance it helps by at least `delta`" calibrated? True effects are drawn from `draw`;
 * claims are binned in tenths. Passes when every bin with ≥ 50 runs is within 10 points and the
 * expected calibration error is ≤ 5 points (criterion fixed in DECISIONS.md before running).
 */
export function calibrationStudy(name: string, s: Scenario, delta: number, draw: (r: () => number) => number, runs: number, seed = 1): Calibration {
  const r = mulberry32(seed)
  const acc = Array.from({ length: 10 }, () => ({ n: 0, c: 0, t: 0 }))
  for (let i = 0; i < runs; i++) {
    const effect = draw(r)
    const claim = chanceAtLeast(simulateOnce({ ...s, effect }, Math.floor(r() * 2 ** 32)).diffs, delta)
    if (claim === null) continue
    const b = acc[Math.min(9, Math.floor(claim * 10))]
    b.n++; b.c += claim; b.t += effect >= delta ? 1 : 0
  }
  const total = acc.reduce((a, b) => a + b.n, 0)
  const bins = acc.map((b, i) => ({ lo: i / 10, n: b.n, meanClaim: b.n ? b.c / b.n : NaN, observed: b.n ? b.t / b.n : NaN }))
  const ece = bins.reduce((a, b) => a + (b.n ? (b.n / total) * Math.abs(b.meanClaim - b.observed) : 0), 0)
  const worstGap = Math.max(...bins.filter((b) => b.n >= 50).map((b) => Math.abs(b.meanClaim - b.observed)))
  return { name, runs: total, ece, bins, worstGap, passes: worstGap <= 0.1 && ece <= 0.05 }
}
