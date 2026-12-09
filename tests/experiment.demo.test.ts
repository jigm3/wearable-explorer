// End to end through the real XML path: the synthetic generator plants the demo's known effect,
// the Apple Health parser reads it back, and the pre-registered analysis must find it.
import { describe, expect, it } from 'vitest'
import { importDemo } from '../src/workers/importCore'
import { DEMO, buildDemoExperiment, demoDesign } from '../src/experiment/demo'
import { analyze } from '../src/experiment/analysis'
import { verify } from '../src/experiment/protocol'
import { addDays } from '../src/lib/time'

describe('demo experiment (planted effect through the XML path)', () => {
  it('finds the planted HRV effect in a finished demo', async () => {
    const end = '2026-06-30'
    const ds = importDemo(260, () => {}, 42, { endDate: end, experiment: 'finished' })
    expect(ds.stats.lastDate).toBe(end)
    const { experiment: e, checkins } = await buildDemoExperiment(ds, 'finished')
    expect(e.demo).toBe(true)
    expect(await verify(e)).toBe(true)
    expect(e.protocol.design.pairs).toBe(DEMO.pairs)
    expect(e.registeredAt < `${e.protocol.design.startDate}T23:59`).toBe(true)
    const r = analyze(e, ds, new Map(checkins.map((c) => [c.date, c])), addDays(end, 1))
    // The truth for the per-protocol analysis is the full planted effect; the intention-to-treat
    // estimate is diluted by days the persona did not stick to (about 12%).
    const pp = r.perProtocol!
    expect(pp.ci![0]).toBeLessThan(DEMO.effectMs)
    expect(pp.ci![1]).toBeGreaterThan(DEMO.effectMs)
    expect(r.primary!.ci![0]).toBeLessThan(DEMO.effectMs * DEMO.adherence)
    expect(r.primary!.ci![1]).toBeGreaterThan(DEMO.effectMs * DEMO.adherence)
    expect(r.primary!.estimate).toBeGreaterThan(0)
    expect(r.adherence.rate).toBeGreaterThan(0.75)
  }, 60_000)

  it('the running demo is mid-plan with check-ins only for past days', async () => {
    const end = '2026-06-30'
    const ds = importDemo(200, () => {}, 42, { endDate: end, experiment: 'running' })
    const { experiment: e, checkins } = await buildDemoExperiment(ds, 'running')
    expect(e.protocol.design.startDate).toBe(demoDesign(end, 'running').startDate)
    expect(checkins.every((c) => c.date <= end)).toBe(true)
    expect(checkins.length).toBeGreaterThan(30)
  }, 60_000)
})
