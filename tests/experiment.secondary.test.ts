// E4: one optional second outcome, declared in advance, Holm-corrected, never deciding the verdict.
import { describe, expect, it } from 'vitest'
import { analyze, holm } from '../src/experiment/analysis'
import { MIN_PAIRS_WITH_SECONDARY, estimateDuration, makeDesign, schedule } from '../src/experiment/design'
import { assertValidProtocol, defaultAnalysisPlan, type Experiment, type Protocol } from '../src/experiment/protocol'
import { runFamilyScenario } from '../src/experiment/validation'
import { describeAnalysis, verdictText } from '../src/experiment/words'
import { addDays } from '../src/lib/time'
import { mulberry32 } from '../src/lib/random'

const design = makeDesign({ blockDays: 7, washoutDays: 1, pairs: 8, startDate: '2026-01-05', seed: 21 })
const base: Protocol = {
  version: 1,
  habit: { id: 'evening-walk', settings: { minutes: '20' }, change: 'An easy 20-minute walk after dinner', usual: 'No planned evening walk' },
  outcome: { id: 'hrv', name: 'HRV', unit: 'ms', smallestChange: 5 },
  secondary: { id: 'sleep', name: 'Sleep duration', unit: 'min', smallestChange: 20 },
  design, analysis: { ...defaultAnalysisPlan(design), multiplicity: 'holm' },
  baseline: { sd: 6, rho: 0.3, rhoRaw: 0.3, n: 120, mean: 50, from: '', to: '', source: 'test' },
  estimate: { recommendedPairs: 8, power: 0.8 },
}
const exp = (p: Protocol): Experiment => ({ id: 'x', protocol: p, registeredAt: '2026-01-04T20:00:00.000Z', fingerprint: '' })
const days = schedule(design)
const today = addDays(days[days.length - 1].date, 3)
function series(effect: number, level: number, noise: number, seed: number) {
  const r = mulberry32(seed)
  return new Map(days.map((d) => [d.date, level + (d.condition === 'A' ? effect : 0) + (r() - 0.5) * noise]))
}

describe('Holm correction', () => {
  it('doubles the smaller p-value and keeps the order', () => {
    expect(holm([0.01, 0.04])).toEqual([0.02, 0.04])
    expect(holm([0.04, 0.01])).toEqual([0.04, 0.02])
    expect(holm([0.03, 0.02])).toEqual([0.04, 0.04]) // step-down never lets the larger drop below the smaller
    expect(holm([0.6, 0.9])).toEqual([1, 1]) // capped at 1, and the step-down keeps it there
  })
})

describe('a second outcome', () => {
  it('is analyzed and corrected, and never changes the verdict to its own', () => {
    const p1 = series(8, 50, 4, 1) // clear on the main outcome
    const p2 = series(0, 420, 40, 2) // nothing on the second
    const r = analyze(exp(base), p1, new Map(), today, p2)
    expect(r.secondary).not.toBeNull()
    expect(r.primary!.pUncorrected).toBeDefined()
    expect(r.primary!.p).toBeCloseTo(Math.min(1, 2 * r.primary!.pUncorrected!), 9)
    expect(r.secondary!.test!.p).toBeGreaterThanOrEqual(r.secondary!.test!.pUncorrected!)
    expect(r.verdict).toBe('clear')
    expect(['inconclusive', 'no-meaningful', 'hint']).toContain(r.secondary!.verdict)
    // A clear second outcome does not make an unclear main outcome clear.
    const r2 = analyze(exp(base), series(0, 50, 30, 3), new Map(), today, series(60, 420, 10, 4))
    expect(r2.secondary!.verdict).toBe('clear')
    expect(r2.verdict).not.toBe('clear')
    expect(verdictText(base, r2)).not.toMatch(/sleep/i)
  })

  it('counts as checked even without data (p = 1), so the main one stays corrected', () => {
    const r = analyze(exp(base), series(8, 50, 4, 1), new Map(), today, new Map())
    expect(r.secondary!.test).toBeNull()
    expect(r.secondary!.verdict).toBe('not-enough-data')
    expect(r.primary!.p).toBeCloseTo(Math.min(1, 2 * r.primary!.pUncorrected!), 9)
  })

  it('leaves plans without one exactly as before', () => {
    const plain: Protocol = { ...base, secondary: undefined, analysis: defaultAnalysisPlan(design) }
    const r = analyze(exp(plain), series(8, 50, 4, 1), new Map(), today)
    expect(r.secondary).toBeNull()
    expect(r.primary!.pUncorrected).toBeUndefined()
  })

  it('is validated when locking', () => {
    expect(() => assertValidProtocol(base)).not.toThrow()
    expect(() => assertValidProtocol({ ...base, analysis: defaultAnalysisPlan(design) })).toThrow(/Holm/)
    expect(() => assertValidProtocol({ ...base, secondary: { ...base.secondary!, id: 'hrv' } })).toThrow(/differ/)
    expect(() => assertValidProtocol({ ...base, secondary: { ...base.secondary!, measure: 'overnight' } })).toThrow()
    expect(() => assertValidProtocol({ ...base, secondary: undefined })).toThrow(/without a secondary/)
    const six = makeDesign({ blockDays: 7, washoutDays: 1, pairs: 6, startDate: '2026-01-05', seed: 1 })
    expect(() => assertValidProtocol({ ...base, design: six, analysis: { ...defaultAnalysisPlan(six), multiplicity: 'holm' } })).toThrow(/7 pairs/)
  })

  it('is described in the locked analysis text', () => {
    expect(describeAnalysis(base.analysis, 'HRV', 8, 'sleep duration')).toMatch(/Sleep duration is analyzed the same way.*Holm.*only HRV decides/)
    expect(describeAnalysis(defaultAnalysisPlan(design), 'HRV', 8)).not.toMatch(/Holm/)
  })

  it('makes the plan longer, sized at α/2 with at least 7 pairs', () => {
    const v = { sd: 8, rho: 0.3 }
    const one = estimateDuration(v, 5, 7, 1)
    const two = estimateDuration(v, 5, 7, 1, 0.025)
    expect(two.pairs).toBeGreaterThanOrEqual(one.pairs)
    expect(two.curve[0].pairs).toBe(MIN_PAIRS_WITH_SECONDARY)
    expect(estimateDuration({ sd: 1, rho: 0 }, 5, 7, 1, 0.025).pairs).toBe(MIN_PAIRS_WITH_SECONDARY)
  })

  it('keeps the family-wise false-positive rate at or below 5% (simulation)', () => {
    const f = runFamilyScenario({ name: 'null', sd: 8, rho: 0.3, effect: 0, blockDays: 7, washoutDays: 1, pairs: 8, secondary: { corr: 0.5, effect: 0 } }, 500, 31)
    expect(f.familyRate).toBeLessThan(0.075)
    expect(f.uncorrectedRate).toBeGreaterThan(f.familyRate)
  })
})
