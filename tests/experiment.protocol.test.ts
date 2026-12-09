import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { makeDesign } from '../src/experiment/design'
import {
  canonicalJson, defaultAnalysisPlan, fingerprintOf, lastPlanDay, localToday, phaseOf, register, resultsOpenOn, resultsUnlocked, verify, type Protocol,
} from '../src/experiment/protocol'
import { deleteAllData, deleteCheckIn, deleteExperiment, loadCheckIns, loadDataset, loadExperiments, saveCheckIn, saveCheckIns, saveDataset, saveExperiment } from '../src/store/db'
import type { Dataset } from '../src/model/types'

const design = makeDesign({ blockDays: 7, washoutDays: 1, pairs: 6, startDate: '2026-01-05', seed: 7 })
const protocol: Protocol = {
  version: 1,
  habit: { id: 'evening-walk', settings: { minutes: '20' }, change: 'An easy 20-minute walk after dinner', usual: 'No planned evening walk' },
  outcome: { id: 'sleep', name: 'Sleep duration', unit: 'min', smallestChange: 20 },
  design, analysis: defaultAnalysisPlan(design),
  baseline: { sd: 40, rho: 0.1, rhoRaw: 0.1, n: 110, mean: 410, from: '2025-09-01', to: '2025-12-30', source: 'test' },
  estimate: { recommendedPairs: 10, power: 0.6 },
}

describe('pre-registration', () => {
  it('canonical JSON ignores key order', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: null } })).toBe(canonicalJson({ a: { c: null, d: [1, { x: 1, y: 2 }] }, b: 1 }))
    expect(canonicalJson({ a: undefined, b: 1 })).toBe('{"b":1}')
  })

  it('locks with a timestamp and a fingerprint that detects any change', async () => {
    const e = await register(protocol, new Date('2026-01-04T20:15:00Z'))
    expect(e.registeredAt).toBe('2026-01-04T20:15:00.000Z')
    expect(e.fingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(e.id).toMatch(/^exp-20260104201500-/)
    expect(await verify(e)).toBe(true)
    expect(await verify({ ...e, protocol: { ...e.protocol, outcome: { ...e.protocol.outcome, smallestChange: 10 } } })).toBe(false)
    expect(await verify({ ...e, registeredAt: '2026-01-20T00:00:00.000Z' })).toBe(false)
    expect(await fingerprintOf(protocol, e.registeredAt)).toBe(e.fingerprint)
    const demo = await register(protocol, new Date(), { demo: true, id: 'demo-x' })
    expect(demo.demo).toBe(true)
    expect(demo.id).toBe('demo-x')
  })

  it('keeps results sealed until the last measurement, unless ended early', async () => {
    const e = await register(protocol, new Date('2026-01-04T20:15:00Z'))
    expect(lastPlanDay(e)).toBe('2026-03-29') // 6 pairs × 2 blocks × 7 days = 84 days from Jan 5
    expect(resultsOpenOn(e)).toBe('2026-03-30')
    expect(phaseOf(e, '2026-01-04')).toBe('not-started')
    expect(phaseOf(e, '2026-01-20')).toBe('running')
    expect(phaseOf(e, '2026-03-29')).toBe('running')
    expect(resultsUnlocked(e, '2026-03-29')).toBe(false)
    expect(phaseOf(e, '2026-03-30')).toBe('complete')
    expect(resultsUnlocked(e, '2026-03-30')).toBe(true)
    const early = { ...e, endedEarlyAt: '2026-01-25T09:00:00Z' }
    expect(phaseOf(early, '2026-01-25')).toBe('ended-early')
    expect(resultsUnlocked(early, '2026-01-25')).toBe(true)
    expect(localToday(new Date(2026, 0, 9, 23, 59))).toBe('2026-01-09')
  })
})

describe('on-device storage', () => {
  it('stores experiments and check-ins, and "delete all" removes them with the dataset', async () => {
    await deleteAllData()
    const e = await register(protocol, new Date('2026-01-04T20:15:00Z'))
    await saveExperiment(e)
    await saveDataset({ label: 'x' } as Dataset)
    await saveCheckIn({ experimentId: e.id, date: '2026-01-05', stuck: true, at: 'now' })
    await saveCheckIns([{ experimentId: e.id, date: '2026-01-06', stuck: false, at: 'now' }, { experimentId: 'other', date: '2026-01-06', stuck: true, at: 'now' }])
    await saveCheckIn({ experimentId: e.id, date: '2026-01-05', stuck: false, at: 'later' }) // an answer can be changed
    expect((await loadExperiments()).map((x) => x.id)).toEqual([e.id])
    const cs = await loadCheckIns(e.id)
    expect(cs.map((c) => [c.date, c.stuck])).toEqual([['2026-01-05', false], ['2026-01-06', false]])
    await deleteCheckIn(e.id, '2026-01-06')
    expect((await loadCheckIns(e.id)).length).toBe(1)
    await deleteExperiment(e.id)
    expect(await loadExperiments()).toEqual([])
    expect(await loadCheckIns(e.id)).toEqual([])
    expect((await loadCheckIns('other')).length).toBe(1)
    await deleteAllData()
    expect(await loadDataset()).toBeNull()
    expect(await loadCheckIns('other')).toEqual([])
  })
})
