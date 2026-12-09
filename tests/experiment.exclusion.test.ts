// E2: "not a normal day" marks, with an exclusion rule locked into the plan.
import { describe, expect, it } from 'vitest'
import { analyze, dayValues } from '../src/experiment/analysis'
import { makeDesign, schedule } from '../src/experiment/design'
import {
  EXCLUSION_RULE, assertValidProtocol, defaultAnalysisPlan, mergeCheckIn, type CheckIn, type Experiment, type Protocol, type UnusualKind,
} from '../src/experiment/protocol'
import { caveats, describeAnalysis } from '../src/experiment/words'
import { runScenario } from '../src/experiment/validation'
import { addDays } from '../src/lib/time'
import { mulberry32 } from '../src/lib/random'

const design = makeDesign({ blockDays: 7, washoutDays: 1, pairs: 8, startDate: '2026-01-05', seed: 11 })
const days = schedule(design)
const base: Protocol = {
  version: 1,
  habit: { id: 'evening-walk', settings: { minutes: '20' }, change: 'An easy 20-minute walk after dinner', usual: 'No planned evening walk' },
  outcome: { id: 'hrv', name: 'HRV', unit: 'ms', smallestChange: 5 },
  design, analysis: defaultAnalysisPlan(design),
  baseline: { sd: 6, rho: 0.3, rhoRaw: 0.3, n: 120, mean: 50, from: '', to: '', source: 'test' },
  estimate: { recommendedPairs: 8, power: 0.8 },
}
const exp = (p: Protocol): Experiment => ({ id: 'x', protocol: p, registeredAt: '2026-01-04T20:00:00.000Z', fingerprint: '' })
const today = addDays(days[days.length - 1].date, 3)

/** Plan A mornings read 56, plan B 50, plus small noise; one marked day can carry a big dip. */
function values(dip: Map<string, number> = new Map()) {
  const r = mulberry32(5)
  return new Map(days.map((d) => [d.date, (d.condition === 'A' ? 56 : 50) + (r() - 0.5) + (dip.get(d.date) ?? 0)]))
}
function marks(dates: string[], kind: UnusualKind = 'ill') {
  return new Map<string, CheckIn>(dates.map((date) => [date, { experimentId: 'x', date, unusual: kind, at: '' }]))
}
const nonWash = days.filter((d) => !d.washout)

describe('the exclusion rule', () => {
  it('is locked into every new plan', () => {
    expect(base.analysis.exclusion).toEqual(EXCLUSION_RULE)
    expect(EXCLUSION_RULE).toEqual({ rule: 'marked-day-and-next', maxShare: 0.15 })
    expect(describeAnalysis(base.analysis, 'HRV', 8)).toMatch(/not a normal day.*day after each.*15%/)
  })

  it('leaves out a marked day and the day after', () => {
    const m = nonWash[10].date
    const dv = dayValues(base, values(), marks([m]))
    const out = dv.filter((d) => d.excluded).map((d) => d.date)
    expect(out).toEqual([m, addDays(m, 1)])
    expect(dv.find((d) => d.date === m)!.unusual).toBe('ill')
  })

  it('reports the days left out and the answer keeping every day', () => {
    const m = nonWash.find((d) => d.condition === 'B' && d.dayInBlock === 2)!.date
    const dip = new Map([[m, -30], [addDays(m, 1), -30]])
    const r = analyze(exp(base), values(dip), marks([m]), today)
    expect(r.exclusion).toMatchObject({ marked: 1, excluded: 2, applied: true, imbalanced: false })
    expect(r.exclusion!.byCondition.B).toBe(2)
    expect(r.primary!.estimate).toBeGreaterThan(5)
    expect(r.primary!.estimate).toBeLessThan(7)
    // Keeping the bad days pulls one plan B block down, so A − B looks bigger.
    expect(r.allDays!.estimate).toBeGreaterThan(r.primary!.estimate + 0.5)
    expect(r.coverage).toBeDefined()
  })

  it('keeps every day when the marks would leave out more than 15%', () => {
    const many = nonWash.filter((_, i) => i % 5 === 0).map((d) => d.date)
    const r = analyze(exp(base), values(), marks(many), today)
    expect(r.exclusion!.applied).toBe(false)
    expect(r.exclusion!.share).toBeGreaterThan(0.15)
    expect(r.allDays).toBeNull()
    expect(r.days.some((d) => d.excluded)).toBe(false)
    expect(caveats(base, r).join(' ')).toMatch(/every day was kept/)
  })

  it('flags marks that fall mostly on one plan', () => {
    const aDays = nonWash.filter((d) => d.condition === 'A' && d.dayInBlock === 1).slice(0, 3).map((d) => d.date)
    const r = analyze(exp(base), values(), marks(aDays), today)
    expect(r.exclusion!.byCondition).toEqual({ A: 6, B: 0 })
    expect(r.exclusion!.imbalanced).toBe(true)
    expect(caveats(base, r).join(' ')).toMatch(/one plan than the other/)
  })

  it('ignores marks when no day was marked, and in plans locked before the rule existed', () => {
    expect(analyze(exp(base), values(), new Map(), today).exclusion).toBeNull()
    const old: Protocol = { ...base, analysis: { ...base.analysis, exclusion: undefined } }
    const r = analyze(exp(old), values(), marks([nonWash[3].date]), today)
    expect(r.exclusion).toBeNull()
    expect(r.days.some((d) => d.excluded)).toBe(false)
    expect(describeAnalysis(old.analysis, 'HRV', 8)).not.toMatch(/normal day/)
  })

  it('treats a mark-only check-in as unanswered for adherence', () => {
    const r = analyze(exp(base), values(), marks([nonWash[3].date]), today)
    expect(r.adherence.answered).toBe(0)
    expect(r.days.find((d) => d.date === nonWash[3].date)!.stuck).toBeNull()
  })

  it('rejects a plan with an unknown rule or a cap above 25%', () => {
    expect(() => assertValidProtocol(base)).not.toThrow()
    expect(() => assertValidProtocol({ ...base, analysis: { ...base.analysis, exclusion: { rule: 'whatever' as 'marked-day-and-next', maxShare: 0.15 } } })).toThrow()
    expect(() => assertValidProtocol({ ...base, analysis: { ...base.analysis, exclusion: { ...EXCLUSION_RULE, maxShare: 0.5 } } })).toThrow()
    expect(() => assertValidProtocol({ ...base, analysis: { ...base.analysis, exclusion: { ...EXCLUSION_RULE, maxShare: 0 } } })).toThrow()
  })
})

describe('merging a day’s check-in', () => {
  const b = { experimentId: 'x', date: '2026-02-01', at: 't' }
  it('keeps the other answer when one changes', () => {
    const c1 = mergeCheckIn(undefined, b, { stuck: true })
    expect(c1).toEqual({ ...b, stuck: true })
    const c2 = mergeCheckIn(c1!, b, { unusual: 'travel' })
    expect(c2).toEqual({ ...b, stuck: true, unusual: 'travel' })
    const c3 = mergeCheckIn(c2!, b, { stuck: null })
    expect(c3).toEqual({ ...b, unusual: 'travel' })
    expect(mergeCheckIn(c3!, b, { unusual: null })).toBeNull()
  })
})

describe('validation of the rule (simulation)', () => {
  const s = { name: 'null', sd: 6, rho: 0.3, effect: 0, blockDays: 7, washoutDays: 1, pairs: 8 }
  it('keeps the false-positive rate near 5% with random marks', () => {
    const out = runScenario({ ...s, randomMarks: 0.05 }, 600, 401)
    expect(out.rate).toBeGreaterThan(0.02)
    expect(out.rate).toBeLessThan(0.08)
  })
  it('keeps it near 5% when real disruptions are marked and left out', () => {
    const out = runScenario({ ...s, disruptions: { rate: 0.04, size: -12, markProb: 0.9 } }, 600, 402)
    expect(out.rate).toBeGreaterThan(0.02)
    expect(out.rate).toBeLessThan(0.08)
  })
})
