// E1: overnight HRV and heart rate from Apple Watch samples, with a per-night fallback.
import { describe, expect, it } from 'vitest'
import { analyze } from '../src/experiment/analysis'
import {
  MIN_OVERNIGHT_HR_SAMPLES, baselineVariability, chooseMeasure, makeDesign, outcomeByHabitDay, outcomePoints, overnightCoverage, schedule,
} from '../src/experiment/design'
import { assertValidProtocol, defaultAnalysisPlan, register, type Protocol } from '../src/experiment/protocol'
import { conditionLabels, habitById, outcomeName, outcomeById } from '../src/experiment/templates'
import { addDays } from '../src/lib/time'
import type { Dataset } from '../src/model/types'
import { addOvernight, parseAppleHealthString } from '../src/parsers/appleHealth'
import { makeAppleExportString } from '../src/synthetic/generator'

const rec = (type: string, start: string, end: string, value: string, unit = '') =>
  `<Record type="${type}" sourceName="Watch" unit="${unit}" startDate="${start}" endDate="${end}" value="${value}"/>`

describe('overnight values in the Apple Health parser', () => {
  it('averages only the HRV and heart-rate samples between sleep onset and wake', () => {
    const xml = `<?xml version="1.0"?><HealthData locale="en_US">
${rec('HKCategoryTypeIdentifierSleepAnalysis', '2026-03-01 23:00:00 +0000', '2026-03-02 03:00:00 +0000', 'HKCategoryValueSleepAnalysisAsleepCore')}
${rec('HKCategoryTypeIdentifierSleepAnalysis', '2026-03-02 03:00:00 +0000', '2026-03-02 07:00:00 +0000', 'HKCategoryValueSleepAnalysisAsleepDeep')}
${rec('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', '2026-03-01 15:00:00 +0000', '2026-03-01 15:01:00 +0000', '20', 'ms')}
${rec('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', '2026-03-02 01:00:00 +0000', '2026-03-02 01:01:00 +0000', '50', 'ms')}
${rec('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', '2026-03-02 05:00:00 +0000', '2026-03-02 05:01:00 +0000', '60', 'ms')}
${rec('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', '2026-03-02 12:00:00 +0000', '2026-03-02 12:01:00 +0000', '25', 'ms')}
${Array.from({ length: 24 }, (_, i) => rec('HKQuantityTypeIdentifierHeartRate', `2026-03-02 0${Math.floor(i / 4)}:${String((i % 4) * 15).padStart(2, '0')}:00 +0000`, `2026-03-02 0${Math.floor(i / 4)}:${String((i % 4) * 15).padStart(2, '0')}:00 +0000`, '52', 'count/min')).join('\n')}
${rec('HKQuantityTypeIdentifierHeartRate', '2026-03-02 09:00:00 +0000', '2026-03-02 09:00:00 +0000', '90', 'count/min')}
${rec('HKQuantityTypeIdentifierHeartRate', '2026-03-01 21:00:00 +0000', '2026-03-01 21:00:00 +0000', '80', 'count/min')}
</HealthData>`
    const ds = parseAppleHealthString(xml)
    const n = ds.nights.find((x) => x.date === '2026-03-02')!
    expect(n.hrvSleepN).toBe(2)
    expect(n.hrvSleep).toBeCloseTo(55)
    expect(n.hrSleepN).toBe(24)
    expect(n.hrSleep).toBeCloseTo(52)
    // The day's own HRV is the mean of that date's samples (day and night), unchanged.
    expect(ds.days.find((d) => d.date === '2026-03-02')!.hrv).toBeCloseTo((50 + 60 + 25) / 3)
  })

  it('leaves a night without samples empty', () => {
    const night = { date: '2026-03-02', sleepOnset: 0, wakeTime: 3600000 } as Dataset['nights'][number]
    addOvernight([night], [{ ms: 7200000, v: 40 }], new Map())
    expect(night.hrvSleep).toBeUndefined()
    expect(night.hrSleep).toBeUndefined()
  })
})

// A synthetic experiment: plan A really raises HRV by 6 ms (every sample, day and night), but on
// the day after a plan A day the person is more active, which pulls the DAYTIME readings 12 ms down.
const EFFECT = 6
function plantedRun(seed: number) {
  const start = '2026-01-05'
  const design = makeDesign({ blockDays: 7, washoutDays: 1, pairs: 8, startDate: addDays(start, 130), seed })
  const plan = new Map(schedule(design).map((d) => [d.date, d.condition]))
  const isA = (morning: string) => plan.get(addDays(morning, -1)) === 'A'
  const { xml } = makeAppleExportString({
    seed, startDate: start, days: 130 + 112 + 3, hrEveryMin: 10, workoutHrEveryMin: 5, overnightHrvSamples: 2,
    planted: { hrvMs: (m) => (isA(m) ? EFFECT : 0) },
    daytimeHrvShiftMs: (m) => (isA(m) ? -12 : 0),
  })
  return { ds: parseAppleHealthString(xml), design }
}

function protocolFor(ds: Dataset, design: Protocol['design'], measure: 'daily' | 'overnight'): Protocol {
  const o = outcomeById('hrv')!
  const v = baselineVariability(ds, 'hrv', addDays(design.startDate, -1), 120, measure)!
  return {
    version: 1,
    habit: { id: 'caffeine-cutoff', settings: { time: '12:00' }, ...conditionLabels(habitById('caffeine-cutoff')!, { time: '12:00' }) },
    outcome: { id: 'hrv', name: outcomeName(o, 'sdnn', measure), unit: 'ms', smallestChange: 5, measure },
    design, analysis: defaultAnalysisPlan(design), baseline: { ...v, source: 'synthetic' },
    estimate: { recommendedPairs: 8, power: 0.8 },
  }
}

describe('overnight measure in an experiment', () => {
  it('recovers a planted effect that daytime activity hides from the daily value', async () => {
    const over: number[] = [], daily: number[] = []
    let covered = 0
    for (const seed of [3, 4, 5]) {
      const { ds, design } = plantedRun(seed)
      expect(chooseMeasure(ds, 'hrv', addDays(design.startDate, -1))).toBe('overnight')
      for (const measure of ['overnight', 'daily'] as const) {
        const e = await register(protocolFor(ds, design, measure), new Date('2026-05-01T20:00:00'))
        const r = analyze(e, ds, new Map(), '2026-12-31')
        ;(measure === 'overnight' ? over : daily).push(r.primary!.estimate)
        if (measure === 'overnight') {
          expect(r.coverage.fallbackDays).toBe(0)
          if (r.primary!.ci![0] <= EFFECT && EFFECT <= r.primary!.ci![1]) covered++
        }
      }
    }
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
    expect(mean(over)).toBeGreaterThan(EFFECT - 2)
    expect(mean(over)).toBeLessThan(EFFECT + 2)
    expect(covered).toBeGreaterThanOrEqual(2)
    // The daily value mixes in the daytime readings, so it underestimates the planted effect.
    expect(mean(daily)).toBeLessThan(mean(over) - 3)
  })

  it('falls back to the daily value on nights with too few readings, and counts them', async () => {
    const { ds, design } = plantedRun(7)
    const days = schedule(design).filter((d) => !d.washout).slice(0, 10)
    for (const d of days) {
      const n = ds.nights.find((x) => x.date === addDays(d.date, 1))!
      n.hrvSleepN = 0
    }
    const pts = outcomePoints(ds, 'hrv', 'overnight')
    for (const d of days) {
      expect(pts.get(d.date)!.fallback).toBe(true)
      expect(pts.get(d.date)!.value).toBeCloseTo(ds.days.find((x) => x.date === addDays(d.date, 1))!.hrv!)
    }
    const e = await register(protocolFor(ds, design, 'overnight'), new Date('2026-05-01T20:00:00'))
    expect(analyze(e, ds, new Map(), '2026-12-31').coverage.fallbackDays).toBe(10)
  })

  it('chooses overnight only for Apple HRV or heart rate with most nights covered', () => {
    const { ds } = plantedRun(8)
    expect(overnightCoverage(ds, 'hrv')).toBeGreaterThan(0.9)
    expect(chooseMeasure(ds, 'rhr')).toBe('overnight')
    expect(chooseMeasure(ds, 'sleep')).toBe('daily')
    const stripped: Dataset = { ...ds, nights: ds.nights.map((n) => ({ ...n, hrvSleep: undefined, hrvSleepN: undefined })) }
    expect(chooseMeasure(stripped, 'hrv')).toBe('daily')
    expect(chooseMeasure({ ...ds, kind: 'whoop' }, 'hrv')).toBe('daily')
    // Heart rate while asleep needs enough samples.
    const sparse: Dataset = { ...ds, nights: ds.nights.map((n) => ({ ...n, hrSleepN: MIN_OVERNIGHT_HR_SAMPLES - 1 })) }
    expect(chooseMeasure(sparse, 'rhr')).toBe('daily')
    // Daily and overnight series differ, and the daily one is unchanged by default.
    expect(outcomeByHabitDay(ds, 'hrv')).toEqual(outcomeByHabitDay(ds, 'hrv', 'daily'))
  })

  it('names the measure and refuses it for outcomes that are not measured overnight', async () => {
    expect(outcomeName(outcomeById('hrv')!, 'sdnn', 'overnight')).toBe('HRV (SDNN) while asleep')
    expect(outcomeName(outcomeById('rhr')!, 'sdnn', 'overnight')).toBe('Heart rate while asleep')
    expect(outcomeName(outcomeById('rhr')!, 'sdnn')).toBe('Resting heart rate')
    const { ds, design } = plantedRun(9)
    const p = protocolFor(ds, design, 'overnight')
    expect(() => assertValidProtocol({ ...p, outcome: { ...p.outcome, id: 'sleep' } })).toThrow(/overnight/)
    expect(() => assertValidProtocol({ ...p, outcome: { ...p.outcome, measure: 'hourly' as 'daily' } })).toThrow(/measure/)
    expect(() => assertValidProtocol(p)).not.toThrow()
  })
})
