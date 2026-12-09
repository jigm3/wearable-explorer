// E3: running an experiment again and combining the runs.
import { describe, expect, it } from 'vitest'
import { analyze, signFlipTest } from '../src/experiment/analysis'
import { chiSquareSf, combineAnalyzed, combineRuns, combinedPAt, heterogeneity, questionKey, siblingRuns } from '../src/experiment/combine'
import { makeDesign, schedule } from '../src/experiment/design'
import { againPrefill, prefillFromQuery } from '../src/experiment/prefill'
import { assertValidProtocol, defaultAnalysisPlan, type Experiment, type Protocol } from '../src/experiment/protocol'
import { runCombinedScenario } from '../src/experiment/validation'
import { addDays } from '../src/lib/time'
import { mulberry32 } from '../src/lib/random'

function protocol(start: string, seed: number, over: Partial<Protocol> = {}): Protocol {
  const design = makeDesign({ blockDays: 7, washoutDays: 1, pairs: 6, startDate: start, seed })
  return {
    version: 1,
    habit: { id: 'caffeine-cutoff', settings: { time: '12:00' }, change: 'No caffeine after 12:00', usual: 'Caffeine at your usual times' },
    outcome: { id: 'hrv', name: 'HRV', unit: 'ms', smallestChange: 5 },
    design, analysis: defaultAnalysisPlan(design),
    baseline: { sd: 6, rho: 0.3, rhoRaw: 0.3, n: 120, mean: 50, from: '', to: '', source: 'test' },
    estimate: { recommendedPairs: 6, power: 0.8 },
    ...over,
  }
}
const exp = (id: string, p: Protocol, extra: Partial<Experiment> = {}): Experiment => ({ id, protocol: p, registeredAt: `${addDays(p.design.startDate, -1)}T20:00:00.000Z`, fingerprint: '', ...extra })

describe('same question', () => {
  it('means the same habit, settings, outcome and measure', () => {
    const a = protocol('2026-01-05', 1)
    expect(questionKey(a)).toBe(questionKey(protocol('2026-06-01', 2)))
    expect(questionKey(a)).toBe(questionKey({ ...a, outcome: { ...a.outcome, measure: 'daily' } }))
    expect(questionKey(a)).not.toBe(questionKey({ ...a, outcome: { ...a.outcome, measure: 'overnight' } }))
    expect(questionKey(a)).not.toBe(questionKey({ ...a, habit: { ...a.habit, settings: { time: '14:00' } } }))
    expect(questionKey(a)).not.toBe(questionKey({ ...a, outcome: { ...a.outcome, id: 'sleep' } }))
  })

  it('lists finished runs of the question in date order, leaving out early stops, the demo and other questions', () => {
    const today = '2027-06-01'
    const r1 = exp('r1', protocol('2026-01-05', 1))
    const r2 = exp('r2', protocol('2026-05-04', 2))
    const early = exp('early', protocol('2026-09-07', 3), { endedEarlyAt: '2026-10-01T00:00:00Z' })
    const demo = exp('demo', protocol('2026-03-02', 4), { demo: true })
    const other = exp('other', protocol('2026-03-02', 5, { outcome: { id: 'sleep', name: 'Sleep duration', unit: 'min', smallestChange: 20 } }))
    const running = exp('running', protocol('2027-05-03', 6))
    expect(siblingRuns(r2, [r2, early, demo, other, running, r1], today).map((x) => x.id)).toEqual(['r1', 'r2'])
  })
})

describe('combining runs', () => {
  const r = mulberry32(9)
  const noisy = (n: number, mean: number, sd: number) => Array.from({ length: n }, () => mean + (r() - 0.5) * sd * 3.46)

  it('with one run, gives exactly the single-run test', () => {
    const d = [4.2, 1.1, 6.3, -0.8, 3.9, 5.5, 2.2, 0.4]
    const one = combineRuns([d])!
    const single = signFlipTest(d)
    expect(one.estimate).toBeCloseTo(single.estimate, 9)
    expect(one.p).toBeCloseTo(single.p, 12)
    expect(one.ci![0]).toBeCloseTo(single.ci![0], 6)
    expect(one.ci![1]).toBeCloseTo(single.ci![1], 6)
    expect(one.heterogeneity).toBeNull()
  })

  it('weights a precise run more than a noisy one', () => {
    const precise = noisy(8, 4, 1), rough = noisy(8, -2, 12)
    const c = combineRuns([precise, rough])!
    expect(c.runs[0].weight).toBeGreaterThan(0.85)
    expect(c.runs[0].weight + c.runs[1].weight).toBeCloseTo(1, 9)
    expect(Math.abs(c.estimate - c.runs[0].estimate)).toBeLessThan(Math.abs(c.estimate - c.runs[1].estimate))
    expect(c.exact).toBe(false) // 16 pairs: Monte Carlo
    expect(c.n).toBe(16)
  })

  it('puts two mirror-image runs at zero, with one disagreeing', () => {
    const d = [4.2, 1.1, 6.3, -0.8, 3.9, 5.5, 2.2, 0.4]
    const c = combineRuns([d, d.map((x) => -x)])!
    expect(c.estimate).toBeCloseTo(0, 9)
    expect(c.runs[0].weight).toBeCloseTo(0.5, 9)
    expect(c.p).toBe(1)
    expect(c.ci![0]).toBeLessThan(0)
    expect(c.ci![1]).toBeGreaterThan(0)
    expect(c.heterogeneity!.disagree).toBe(true)
  })

  it('gives an interval around the estimate that the test inverts', () => {
    const runs = [noisy(6, 3, 4), noisy(7, 4, 4)]
    const c = combineRuns(runs)!
    const [lo, hi] = c.ci!
    expect(lo).toBeLessThan(c.estimate)
    expect(hi).toBeGreaterThan(c.estimate)
    expect(combinedPAt(runs, lo + 0.05)).toBeGreaterThan(0.05)
    expect(combinedPAt(runs, hi - 0.05)).toBeGreaterThan(0.05)
    expect(combinedPAt(runs, lo - 0.5)).toBeLessThanOrEqual(0.05)
    expect(combinedPAt(runs, hi + 0.5)).toBeLessThanOrEqual(0.05)
  })

  it('says when runs disagree', () => {
    const h = heterogeneity([noisy(8, 6, 2), noisy(8, -6, 2)])!
    expect(h.disagree).toBe(true)
    expect(h.opposite).toBe(true)
    expect(heterogeneity([[1, 2, 3, 2, 1, 2], [2, 1, 2, 3, 2, 1]])!.disagree).toBe(false)
    expect(heterogeneity([[1, 2, 3]])).toBeNull()
  })

  it('has a correct chi-square tail', () => {
    expect(chiSquareSf(3.841, 1)).toBeCloseTo(0.05, 3)
    expect(chiSquareSf(5.991, 2)).toBeCloseTo(0.05, 3)
    expect(chiSquareSf(7.815, 3)).toBeCloseTo(0.05, 3)
    expect(chiSquareSf(1.0, 3)).toBeCloseTo(0.8013, 3)
    expect(chiSquareSf(20, 3)).toBeCloseTo(0.000170, 5)
    expect(chiSquareSf(0, 4)).toBe(1)
  })

  it('combines analyzed experiments and gives a verdict', () => {
    const p1 = protocol('2026-01-05', 1), p2 = protocol('2026-05-04', 2)
    const today = '2027-01-01'
    const vals = new Map<string, number>()
    const rr = mulberry32(3)
    for (const p of [p1, p2]) for (const d of schedule(p.design)) vals.set(d.date, 50 + (d.condition === 'A' ? 6 : 0) + (rr() - 0.5) * 4)
    const items = [exp('a', p1), exp('b', p2)].map((e) => ({ e, r: analyze(e, vals, new Map(), today) }))
    const c = combineAnalyzed(items, { smallest: 5, alpha: 0.05, hintBelow: 0.15 })!
    expect(c.used.length).toBe(2)
    expect(c.combined.estimate).toBeGreaterThan(5)
    expect(['clear', 'clear-small']).toContain(c.verdict)
    expect(combineAnalyzed(items.slice(0, 1), { smallest: 5, alpha: 0.05, hintBelow: 0.15 })).toBeNull()
  })

  it('keeps the false-positive rate near 5% over two runs (simulation)', () => {
    const s = runCombinedScenario({ name: 'null', sd: 8, rho: 0.3, effect: 0, blockDays: 7, washoutDays: 1, pairs: 8 }, 2, 400, 77, 1000)
    expect(s.rate).toBeGreaterThan(0.02)
    expect(s.rate).toBeLessThan(0.09)
    expect(s.coverage).toBeGreaterThan(0.91)
  })
})

describe('running it again', () => {
  const first = exp('first', protocol('2026-01-05', 1, { outcome: { id: 'hrv', name: 'HRV (SDNN) while asleep', unit: 'ms', smallestChange: 8, measure: 'overnight' } }))
  it('copies the question and design, not the coin flips', () => {
    const pre = againPrefill(first)
    expect(pre).toMatchObject({ from: 'again', habitId: 'caffeine-cutoff', settings: { time: '12:00' }, outcomeId: 'hrv', delta: 8, blockDays: 7, washoutDays: 1, pairs: 6, measure: 'overnight', repeatOf: 'first', step: 2 })
    expect(pre).not.toHaveProperty('seed')
    expect(prefillFromQuery('again=first', [first])).toEqual(pre)
    expect(prefillFromQuery('again=missing', [first])).toBeNull()
  })

  it('reads a habit and outcome from the address, checked against the templates', () => {
    expect(prefillFromQuery('habit=late-workouts&outcome=sleep&time=20:00', [])).toMatchObject({ from: 'pattern', habitId: 'late-workouts', outcomeId: 'sleep', settings: { time: '20:00' }, step: 1 })
    expect(prefillFromQuery('habit=late-workouts&time=23:00', [])).toMatchObject({ settings: { time: '19:00' }, step: 0 })
    expect(prefillFromQuery('habit=fasting&outcome=sleep', [])).toBeNull()
    expect(prefillFromQuery('', [])).toBeNull()
  })

  it('stores which run it repeats in the locked protocol', () => {
    expect(() => assertValidProtocol({ ...protocol('2026-05-04', 2), repeatOf: 'first' })).not.toThrow()
    expect(() => assertValidProtocol({ ...protocol('2026-05-04', 2), repeatOf: '' })).toThrow()
  })
})
