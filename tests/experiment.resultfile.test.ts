// E9: a verifiable result file, checked again in the browser without any upload.
import { describe, expect, it } from 'vitest'
import { analyze } from '../src/experiment/analysis'
import { buildDemoExperiment } from '../src/experiment/demo'
import { register, type CheckIn } from '../src/experiment/protocol'
import { buildResultFile, checkResultFile, sameResult, summarize } from '../src/experiment/resultFile'
import { addDays } from '../src/lib/time'
import { importDemo } from '../src/workers/importCore'

describe('verifiable result file', async () => {
  const end = '2026-06-30'
  const ds = importDemo(260, () => {}, 42, { endDate: end, experiment: 'finished' })
  const { experiment: e, checkins } = await buildDemoExperiment(ds, 'finished')
  const cs = new Map<string, CheckIn>(checkins.map((c) => [c.date, c]))
  cs.set(addDays(e.protocol.design.startDate, 20), { ...cs.get(addDays(e.protocol.design.startDate, 20))!, unusual: 'travel' })
  const today = addDays(end, 1)
  const file = buildResultFile(e, ds, cs, today, new Date('2026-07-01T09:00:00Z'))
  const text = JSON.stringify(file)

  it('holds the plan, the check-ins, the values used and the result', () => {
    expect(file.format).toBe('pulse-result')
    expect(file.experiment.fingerprint).toBe(e.fingerprint)
    expect(file.checkins.length).toBe(cs.size)
    expect(file.checkins.find((c) => c.unusual)?.unusual).toBe('travel')
    expect(Object.keys(file.values.primary).length).toBeGreaterThan(80)
    expect(file.values.secondary).toBeUndefined()
    expect(file.result.verdict).toBe(analyze(e, ds, cs, today).verdict)
    expect(file.result.exclusion).toMatchObject({ marked: 1, applied: true }) // the day after is a washout day here
    expect(file.result.exclusion!.excluded).toBe(1)
    expect(text).not.toMatch(/"(experimentId|at|archivedAt)"/)
  })

  it('passes every check when untouched', async () => {
    const rep = await checkResultFile(text)
    expect(rep.checks.map((c) => [c.id, c.pass])).toEqual([['format', true], ['fingerprint', true], ['locked-before', true], ['reproduces', true]])
    expect(rep.ok).toBe(true)
    expect(sameResult(rep.recomputed!, file.result)).toBe(true)
  }, 30_000)

  it('catches a plan edited after locking', async () => {
    const f = structuredClone(file)
    f.experiment.protocol.outcome.smallestChange = 2
    const rep = await checkResultFile(JSON.stringify(f))
    expect(rep.checks.find((c) => c.id === 'fingerprint')!.pass).toBe(false)
    expect(rep.ok).toBe(false)
  })

  it('catches a result that the values do not give', async () => {
    const f = structuredClone(file)
    f.result.primary!.estimate += 1
    expect((await checkResultFile(JSON.stringify(f))).checks.find((c) => c.id === 'reproduces')!.pass).toBe(false)
    const g = structuredClone(file)
    const k = Object.keys(g.values.primary)[3]
    g.values.primary[k] += 40
    expect((await checkResultFile(JSON.stringify(g))).checks.find((c) => c.id === 'reproduces')!.pass).toBe(false)
  })

  it('catches a plan locked after it started', async () => {
    const late = await register(e.protocol, new Date(`${addDays(e.protocol.design.startDate, 3)}T12:00:00Z`))
    const f = buildResultFile(late, ds, cs, today)
    const rep = await checkResultFile(JSON.stringify(f))
    expect(rep.checks.find((c) => c.id === 'fingerprint')!.pass).toBe(true)
    expect(rep.checks.find((c) => c.id === 'locked-before')!.pass).toBe(false)
  })

  it('rejects files that are not result files', async () => {
    expect((await checkResultFile('not json')).checks[0].text).toMatch(/not a JSON/)
    expect((await checkResultFile('{"format":"other"}')).checks[0].text).toMatch(/not a Pulse result/)
    expect((await checkResultFile('{"format":"pulse-result","version":9}')).checks[0].text).toMatch(/version 9/)
    expect((await checkResultFile(JSON.stringify({ ...file, values: { primary: { x: 1 } } }))).checks[0].text).toMatch(/incomplete/)
    const bad = structuredClone(file) as unknown as { experiment: { protocol: { habit: { id: string } } } }
    bad.experiment.protocol.habit.id = 'fasting'
    expect((await checkResultFile(JSON.stringify(bad))).checks[0].text).toMatch(/not valid/)
  })

  it('round-trips a second outcome', async () => {
    const p = { ...e.protocol, secondary: { id: 'sleep' as const, name: 'Sleep duration', unit: 'min', smallestChange: 20 }, analysis: { ...e.protocol.analysis, multiplicity: 'holm' as const } }
    const e2 = await register(p, new Date(e.registeredAt))
    const f = buildResultFile(e2, ds, cs, today)
    expect(Object.keys(f.values.secondary!).length).toBeGreaterThan(80)
    expect(f.result.secondary).not.toBeNull()
    expect(summarize(analyze(e2, ds, cs, today)).primary!.pUncorrected).toBeDefined()
    expect((await checkResultFile(JSON.stringify(f))).ok).toBe(true)
  }, 30_000)
})
