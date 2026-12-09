import { describe, expect, it } from 'vitest'
import { analyze, adherenceOf, dayValues, nullDistribution, signFlipTest, summarizeBlocks, verdictFor, type TestResult } from '../src/experiment/analysis'
import { makeDesign, schedule } from '../src/experiment/design'
import { defaultAnalysisPlan, register, type CheckIn, type Experiment, type Protocol } from '../src/experiment/protocol'
import { VERDICT_TITLE, amount, caveats, direction, fmtP, oneIn, signedAmount, verdictText } from '../src/experiment/words'
import { addDays } from '../src/lib/time'
import { mulberry32 } from '../src/lib/random'
import type { Dataset, DayRecord } from '../src/model/types'

describe('sign-flip randomization test', () => {
  it('gives the exact p-value over all 2^n orders', () => {
    const all = signFlipTest([1, 2, 3, 4, 5, 6])
    expect(all.exact).toBe(true)
    expect(all.patterns).toBe(64)
    expect(all.p).toBeCloseTo(2 / 64) // only "all +" and "all −" are as extreme
    expect(signFlipTest([1, -1, 1, -1, 1, -1]).p).toBe(1)
    // one negative pair: patterns at least as extreme as {+1..+6 with one flip of the smallest}
    const one = signFlipTest([-1, 2, 3, 4, 5, 6])
    expect(one.p).toBeCloseTo(4 / 64)
  })

  it('cannot reach 5% with fewer than 6 pairs, so gives no interval', () => {
    const t = signFlipTest([3, 4, 5, 6, 7])
    expect(t.p).toBeCloseTo(2 / 32)
    expect(t.ci).toBeNull()
  })

  it('inverts the test into a confidence interval containing the estimate', () => {
    const d = [4.2, 1.1, 6.3, -0.8, 3.9, 5.5, 2.2, 0.4]
    const t = signFlipTest(d)
    const [lo, hi] = t.ci!
    expect(lo).toBeLessThan(t.estimate)
    expect(hi).toBeGreaterThan(t.estimate)
    // Just inside the bounds the shifted test does not reject; well outside it does.
    const pShift = (delta: number) => signFlipTest(d.map((x) => x - delta), { withCi: false }).p
    expect(pShift(lo + 0.01)).toBeGreaterThan(0.05)
    expect(pShift(hi - 0.01)).toBeGreaterThan(0.05)
    expect(pShift(lo - 0.3)).toBeLessThanOrEqual(0.05)
    expect(pShift(hi + 0.3)).toBeLessThanOrEqual(0.05)
    expect(t.p).toBeLessThan(0.05)
    expect(lo).toBeGreaterThan(0)
  })

  it('samples orders above the exact limit, reproducibly', () => {
    const r = mulberry32(3)
    const d = Array.from({ length: 16 }, () => r() * 4 - 1)
    const t = signFlipTest(d, { exactUpTo: 14, draws: 5000 })
    expect(t.exact).toBe(false)
    expect(t.patterns).toBe(5000)
    expect(signFlipTest(d, { exactUpTo: 14, draws: 5000 }).p).toBe(t.p)
    const exact = signFlipTest(d, { exactUpTo: 16 })
    expect(Math.abs(exact.p - t.p)).toBeLessThan(0.02)
    expect(nullDistribution(d, 14, 1000).length).toBe(1000)
    expect(nullDistribution([1, 2, 3]).sort((a, b) => a - b)[0]).toBeCloseTo(-2)
  })
})

describe('verdicts', () => {
  const t = (estimate: number, ci: [number, number] | null, p: number, n = 8): TestResult => ({ estimate, ci, p, n, exact: true, patterns: 256, diffs: [] })
  it('follow the evidence', () => {
    expect(verdictFor(t(6, [2, 10], 0.01), 5, 0.05, 0.15)).toBe('clear')
    expect(verdictFor(t(2, [0.5, 3.5], 0.02), 5, 0.05, 0.15)).toBe('clear-small')
    expect(verdictFor(t(0.3, [-2, 2.5], 0.7), 5, 0.05, 0.15)).toBe('no-meaningful')
    expect(verdictFor(t(4, [-1, 9], 0.1), 5, 0.05, 0.15)).toBe('hint')
    expect(verdictFor(t(2, [-6, 9], 0.5), 5, 0.05, 0.15)).toBe('inconclusive')
    expect(verdictFor(t(2, null, 0.06, 5), 5, 0.05, 0.15)).toBe('not-enough-data')
    expect(verdictFor(null, 5, 0.05, 0.15)).toBe('not-enough-data')
  })
})

// ---------- a whole experiment on a hand-built dataset ----------

const design = makeDesign({ blockDays: 7, washoutDays: 1, pairs: 8, startDate: '2026-03-02', seed: 42 })
const protocol: Protocol = {
  version: 1,
  habit: { id: 'caffeine-cutoff', settings: { time: '12:00' }, change: 'No caffeine after 12:00', usual: 'Caffeine at your usual times' },
  outcome: { id: 'hrv', name: 'HRV', unit: 'ms', smallestChange: 5 },
  design, analysis: defaultAnalysisPlan(design),
  baseline: { sd: 6, rho: 0.2, rhoRaw: 0.2, n: 120, mean: 50, from: '2025-11-01', to: '2026-02-28', source: 'test' },
  estimate: { recommendedPairs: 8, power: 0.8 },
}

/** HRV each morning = 50 + effect after plan A days (unless the day was not stuck to) + noise. Washout days get a big carry-over spike that must be ignored. */
function dataset(effect: number, opts: { noise?: number; drop?: (date: string) => boolean; notStuck?: Set<string> } = {}): Dataset {
  const r = mulberry32(7)
  const plan = new Map(schedule(design).map((d) => [d.date, d]))
  const days: DayRecord[] = []
  for (let i = -30; i < 130; i++) {
    const date = addDays(design.startDate, i)
    const prev = plan.get(addDays(date, -1))
    let v = 50 + (r() - 0.5) * 2 * (opts.noise ?? 3)
    if (prev?.condition === 'A' && !opts.notStuck?.has(prev.date)) v += effect
    if (prev?.washout) v += 40
    if (opts.drop?.(addDays(date, -1))) continue
    days.push({ date, hrv: v, workoutMin: 0, workoutCount: 0 })
  }
  return { days, nights: [], hrvMethod: 'sdnn', label: 'test', synthetic: true } as unknown as Dataset
}

const allStuck = (e: Experiment, except = new Set<string>()) => new Map<string, CheckIn>(schedule(design).map((d) => [d.date, { experimentId: e.id, date: d.date, stuck: !except.has(d.date), at: '' }]))

describe('analyze', () => {
  it('recovers a planted effect and ignores washout days', async () => {
    const e = await register(protocol, new Date('2026-03-01T20:00:00Z'))
    const r = analyze(e, dataset(6), allStuck(e), '2026-07-01')
    expect(r.primary!.n).toBe(8)
    expect(r.primary!.estimate).toBeGreaterThan(4.5)
    expect(r.primary!.estimate).toBeLessThan(7.5)
    expect(r.primary!.ci![0]).toBeLessThan(6)
    expect(r.primary!.ci![1]).toBeGreaterThan(6)
    expect(r.verdict).toBe('clear')
    expect(r.adherence.rate).toBe(1)
    expect(r.lowAdherence).toBe(false)
    expect(r.exploratory).toBe(false)
    expect(r.coverage.measuredDays).toBe(r.coverage.analyzedDays)
    expect(r.naive!.p).toBeLessThan(0.05)
    expect(r.autocorrelation!.days).toBe(96)
    expect(verdictText(e.protocol, r)).toMatch(/clearly higher/)
  })

  it('says "no meaningful difference" when there is none and the data is precise', async () => {
    const e = await register(protocol, new Date('2026-03-01T20:00:00Z'))
    const r = analyze(e, dataset(0, { noise: 2 }), allStuck(e), '2026-07-01')
    expect(r.verdict).toBe('no-meaningful')
    expect(verdictText(e.protocol, r)).toMatch(/did not move HRV enough to matter/)
  })

  it('calls noisy data inconclusive rather than guessing', async () => {
    const e = await register(protocol, new Date('2026-03-01T20:00:00Z'))
    const r = analyze(e, dataset(1, { noise: 40 }), allStuck(e), '2026-07-01')
    expect(['inconclusive', 'hint']).toContain(r.verdict)
    expect(verdictText(e.protocol, r)).toMatch(/cannot tell|weak/)
  })

  it('drops pairs with missing blocks and reports not-enough-data', async () => {
    const e = await register(protocol, new Date('2026-03-01T20:00:00Z'))
    const blocksToDrop = new Set(schedule(design).filter((d) => d.pair < 3 && d.condition === 'A').map((d) => d.date))
    const r = analyze(e, dataset(6, { drop: (d) => blocksToDrop.has(d) }), allStuck(e), '2026-07-01')
    expect(r.pairs.filter((p) => p.diff === null).length).toBe(3)
    expect(r.primary!.n).toBe(5)
    expect(r.verdict).toBe('not-enough-data')
    expect(verdictText(e.protocol, r)).toMatch(/Only 5 of 8 pairs/)
  })

  it('keeps every planned day in the main analysis and reports adherence and the per-protocol check', async () => {
    const e = await register(protocol, new Date('2026-03-01T20:00:00Z'))
    const missed = new Set(schedule(design).filter((d) => (d.condition === 'A' ? [2, 4, 6] : [2, 4]).includes(d.dayInBlock)).map((d) => d.date))
    const ds = dataset(6, { notStuck: missed })
    const r = analyze(e, ds, allStuck(e, missed), '2026-07-01')
    expect(r.adherence.byCondition.A.rate).toBeCloseTo(4 / 7)
    expect(r.adherence.byCondition.B.rate).toBeCloseTo(5 / 7)
    expect(r.lowAdherence).toBe(true)
    // Intention to treat is diluted; per protocol (only stuck-to days) sees the full effect.
    expect(r.primary!.estimate).toBeLessThan(r.perProtocol!.estimate)
    expect(r.perProtocol!.estimate).toBeGreaterThan(4.5)
    expect(caveats(e.protocol, r).join(' ')).toMatch(/only 64% of days/)
  })

  it('labels an early stop exploratory and counts adherence only up to the stop', async () => {
    const e = { ...(await register(protocol, new Date('2026-03-01T20:00:00Z'))), endedEarlyAt: '2026-04-12T10:00:00Z' }
    const r = analyze(e, dataset(6), new Map(), '2026-04-12')
    expect(r.exploratory).toBe(true)
    expect(r.adherence.planned).toBe(42)
    expect(r.adherence.answered).toBe(0)
    expect(caveats(e.protocol, r)[0]).toMatch(/exploratory/)
  })

  it('block summaries and adherence helpers', async () => {
    const e = await register(protocol, new Date('2026-03-01T20:00:00Z'))
    const days = dayValues(e.protocol, dataset(6), allStuck(e))
    const blocks = summarizeBlocks(e.protocol, days)
    expect(blocks.length).toBe(16)
    expect(blocks.every((b) => b.n === 6)).toBe(true)
    expect(adherenceOf(days, '2026-03-04').planned).toBe(3)
  })
})

describe('wording', () => {
  it('formats amounts, directions and odds plainly', () => {
    expect(amount(protocol, -3.14)).toBe('3.1 ms')
    expect(signedAmount(protocol, -3.14)).toBe('−3.1')
    expect(signedAmount(protocol, 0.01)).toBe('0.0')
    expect(direction(protocol, 2)).toBe('higher')
    expect(direction({ ...protocol, outcome: { ...protocol.outcome, id: 'sleep' } }, -2)).toBe('shorter')
    expect(oneIn(0.031)).toBe('about 1 in 30')
    expect(oneIn(0.004)).toBe('about 1 in 250')
    expect(oneIn(0)).toMatch(/fewer than/)
    expect(fmtP(0.0004)).toBe('< 0.001')
    expect(VERDICT_TITLE.inconclusive).toBe('Inconclusive')
  })
})

describe('strength-of-evidence meter', async () => {
  const { evidenceStrength } = await import('../src/experiment/words')
  const r = (verdict: string, p: number) => ({ verdict, primary: { p } }) as never
  it('calls a clear result strong only below p = 0.01', () => {
    expect(evidenceStrength(r('clear', 0.004))).toEqual({ level: 3, label: 'Strong evidence' })
    expect(evidenceStrength(r('clear', 0.031))).toEqual({ level: 2, label: 'Moderate evidence' })
    expect(evidenceStrength(r('clear-small', 0.02)).level).toBe(2)
  })
  it('keeps weak and inconclusive results modest', () => {
    expect(evidenceStrength(r('no-meaningful', 0.6)).level).toBe(2)
    expect(evidenceStrength(r('hint', 0.1))).toEqual({ level: 1, label: 'Weak evidence' })
    expect(evidenceStrength(r('inconclusive', 0.4)).level).toBe(0)
    expect(evidenceStrength(r('not-enough-data', 1)).level).toBe(0)
  })
})
