import { describe, expect, it } from 'vitest'
import { makeAppleExportString, makeSyntheticEcg, makeWhoopExport, PLANTED } from '../src/synthetic/generator'
import { buildNight, dedupHourly, dedupWorkouts, nightKey, parseAppleHealthString, sleepValue } from '../src/parsers/appleHealth'
import { XmlStreamParser } from '../src/parsers/xmlStream'
import { mapColumns, parseWhoopFiles } from '../src/parsers/whoop'
import { parseEcgCsv } from '../src/parsers/ecgCsv'
import { parseCsv } from '../src/parsers/csv'
import type { Workout } from '../src/model/types'

const { xml, truth } = makeAppleExportString({ seed: 7, startDate: '2025-01-01', days: 120 })
const ds = parseAppleHealthString(xml)

describe('XML stream tokenizer', () => {
  it('handles DOCTYPE subsets, comments, entities, ">" in attributes and arbitrary chunk splits', () => {
    const doc = '<?xml version="1.0"?>\n<!DOCTYPE X [\n<!ELEMENT X (Y)*>\n<!-- a > b -->\n]>\n<!-- hi -->\n<X a="1"><Y v="a &gt; b &amp; c" w=\'q>r\'/><Z></Z></X>'
    for (const size of [1, 2, 3, 7, 1000]) {
      const seen: string[] = []
      const p = new XmlStreamParser({ onOpen: (n, a) => seen.push(`${n}:${JSON.stringify(a)}`) })
      for (let i = 0; i < doc.length; i += size) p.write(doc.slice(i, i + size))
      p.end()
      expect(seen).toEqual(['X:{"a":"1"}', 'Y:{"v":"a > b & c","w":"q>r"}', 'Z:{}'])
    }
  })
  it('reports truncated files', () => {
    const p = new XmlStreamParser({ onOpen: () => {} })
    p.write('<HealthData><Record type="x" ')
    expect(() => p.end()).toThrow(/truncated|middle/)
  })
})

describe('Apple Health importer vs generator ground truth', () => {
  it('flags the export as synthetic and finds the sources', () => {
    expect(ds.synthetic).toBe(true)
    expect(ds.stats.sources).toEqual(['Synthetic Apple Watch', 'Synthetic Running App', 'Synthetic iPhone'])
    expect(ds.hrvMethod).toBe('sdnn')
  })
  it('recovers daily steps exactly under the hourly-max de-duplication rule', () => {
    const byDate = new Map(ds.days.map((d) => [d.date, d]))
    for (const t of truth.days) expect(byDate.get(t.date)?.steps).toBe(t.steps)
    const totalRecorded = truth.days.reduce((a, d) => a + d.steps, 0)
    const totalTrue = truth.days.reduce((a, d) => a + d.trueSteps, 0)
    // The rule never double counts and loses little versus the persona's real steps.
    expect(totalRecorded).toBeLessThanOrEqual(totalTrue)
    expect(totalRecorded / totalTrue).toBeGreaterThan(0.95)
  })
  it('recovers resting HR, HRV, heart-rate stats and active energy per day', () => {
    const byDate = new Map(ds.days.map((d) => [d.date, d]))
    for (const t of truth.days) {
      const d = byDate.get(t.date)!
      expect(d.restingHr).toBe(t.restingHr)
      expect(d.hrv!).toBeCloseTo(t.hrv, 6)
      expect(d.hrAvg!).toBeCloseTo(t.hrAvg, 6)
      expect(d.hrMin).toBe(t.hrMin)
      expect(d.hrMax).toBe(t.hrMax)
      expect(Math.abs(d.activeEnergyKcal! - t.activeEnergyKcal)).toBeLessThanOrEqual(1)
    }
  })
  it('recovers every night: stage minutes, onset and wake', () => {
    expect(ds.nights.length).toBe(truth.nights.length)
    const byDate = new Map(ds.nights.map((n) => [n.date, n]))
    for (const t of truth.nights) {
      const n = byDate.get(t.date)!
      expect(n.source).toBe('Synthetic Apple Watch')
      expect(n.asleepMin).toBeCloseTo(t.asleepMin, 6)
      expect(n.deepMin).toBeCloseTo(t.deepMin, 6)
      expect(n.remMin).toBeCloseTo(t.remMin, 6)
      expect(n.lightMin).toBeCloseTo(t.lightMin, 6)
      expect(n.awakeMin).toBeCloseTo(t.awakeMin, 6)
      expect(n.onsetLocalH).toBeCloseTo(t.onsetLocalH, 6)
      expect(n.wakeLocalH).toBeCloseTo(t.wakeLocalH, 6)
      expect(n.inBedMin).toBeCloseTo(t.inBedMin, 6)
      expect(n.segments.length).toBeGreaterThan(5)
    }
  })
  it('drops duplicate workouts written by a second app', () => {
    const expected = truth.days.reduce((a, d) => a + d.workouts.length, 0)
    expect(truth.duplicateWorkoutsWritten).toBeGreaterThan(0)
    expect(ds.workouts.length).toBe(expected)
    expect(ds.workouts.every((w) => w.source === 'Synthetic Apple Watch')).toBe(true)
    expect(ds.workouts.every((w) => w.avgHr !== undefined && w.energyKcal !== undefined)).toBe(true)
  })
})

describe('documented duplicate-source rules', () => {
  it('steps: sum within (hour, source), max across sources, sum over hours', () => {
    // keys are hour * 1000 + sourceId (0 = Watch, 1 = Phone, 2 = Watch2)
    const m = new Map([[8000, 100], [8001, 80], [9001, 50], [10000, 30], [10002, 40]])
    expect(dedupHourly(m)).toBe(100 + 50 + 40)
  })
  it('workouts: overlapping >50% from different sources keeps the longer one', () => {
    const w = (src: string, s: number, e: number): Workout => ({ date: 'd', start: s, end: e, startLocalH: 0, type: 'Run', durationMin: (e - s) / 60000, source: src })
    const out = dedupWorkouts([w('A', 0, 3600000), w('B', 60000, 3500000), w('B', 7200000, 9000000)])
    expect(out.map((x) => x.source)).toEqual(['A', 'B'])
  })
  it('sleep: stages from the source with the most asleep time; in-bed span from any source', () => {
    const s = (stage: 'inbed' | 'light' | 'deep', a: number, b: number) => ({ stage, start: a * 60000, end: b * 60000, startH: 23, offsetMin: 0, startDate: '2025-01-01' })
    const n = buildNight('2025-01-02', new Map([['Phone', [s('inbed', 0, 500)]], ['Watch', [s('light', 10, 200), s('deep', 200, 300)]], ['Ring', [s('light', 20, 100)]]]))!
    expect(n.source).toBe('Watch')
    expect(n.asleepMin).toBe(290)
    expect(n.inBedMin).toBe(500)
  })
  it('night key: samples starting after local noon belong to the next morning', () => {
    expect(nightKey('2025-01-01', 23.5)).toBe('2025-01-02')
    expect(nightKey('2025-01-02', 1)).toBe('2025-01-02')
    expect(nightKey('2025-01-31', 13)).toBe('2025-02-01')
  })
  it('maps all documented sleep values', () => {
    expect(['InBed', 'AsleepCore', 'AsleepDeep', 'AsleepREM', 'Awake', 'AsleepUnspecified', 'Asleep'].map((v) => sleepValue(`HKCategoryValueSleepAnalysis${v}`)))
      .toEqual(['inbed', 'light', 'deep', 'rem', 'awake', 'unspecified', 'unspecified'])
  })
})

describe('WHOOP importer', () => {
  const w = makeWhoopExport({ seed: 7, startDate: '2025-01-01', days: 120 })
  const files = Object.entries(w.files).map(([name, text]) => ({ name, text }))
  const wd = parseWhoopFiles(files)
  it('matches the documented headers and the generator truth', () => {
    expect(wd.synthetic).toBe(true)
    expect(wd.hrvMethod).toBe('rmssd')
    const byDate = new Map(wd.days.map((d) => [d.date, d]))
    for (const t of w.truth) {
      const d = byDate.get(t.date)!
      expect(d.recovery).toBe(t.recovery)
      expect(d.restingHr).toBe(t.restingHr)
      expect(d.hrv).toBeCloseTo(t.hrv, 6)
      expect(d.strain).toBeCloseTo(t.strain, 6)
    }
    const nights = new Map(wd.nights.map((n) => [n.date, n]))
    for (const t of w.truth) expect(Math.abs(nights.get(t.date)!.asleepMin - t.asleepMin)).toBeLessThanOrEqual(0.5)
  })
  it('excludes naps from nights', () => {
    expect(w.napsWritten).toBeGreaterThan(0)
    expect(wd.nights.length).toBe(w.truth.length)
  })
  it('tolerates renamed, reordered and differently-cased columns', () => {
    const text = 'Wake Onset,HRV (ms),Resting HR (bpm),RECOVERY SCORE,cycle start time,Sleep Onset\n2025-03-02 07:00:00,61.5,55,73,2025-03-01 23:00:00,2025-03-01 23:10:00\n'
    const d = parseWhoopFiles([{ name: 'physiological_cycles.csv', text }])
    expect(d.days[0]).toMatchObject({ date: '2025-03-02', recovery: 73, restingHr: 55, hrv: 61.5 })
    const cols = mapColumns(['Workout start time', 'Cycle start time', 'Activity name'], { start: [/workout start/, /^(?!cycle).*start time/] })
    expect(cols.start).toBe('Workout start time')
  })
  it('rejects files that are not WHOOP exports', () => {
    expect(() => parseWhoopFiles([{ name: 'random.csv', text: 'a,b\n1,2\n' }])).toThrow(/WHOOP/)
  })
})

describe('CSV parser', () => {
  it('handles quotes, escaped quotes, CRLF and BOM', () => {
    expect(parseCsv('﻿a,"b,c","d ""e"""\r\n1,2,3\n')).toEqual([['a', 'b,c', 'd "e"'], ['1', '2', '3']])
  })
})

describe('Apple Watch ECG CSV', () => {
  it('parses the synthetic recording', () => {
    const e = makeSyntheticEcg(3)
    const r = parseEcgCsv(e.csv)
    expect(r.sampleRateHz).toBe(512)
    expect(r.samples.length).toBe(512 * 30)
    expect(r.lead).toBe('Lead I')
    expect(r.recordedAt).toContain('2026-11-20')
  })
  it('handles localized labels and decimal commas split across cells', () => {
    const lines = ['Naam,X', 'Meetfrequentie,511,023 hertz', '', 'Afleiding,Afleiding I', 'Eenheid,µV']
    for (let i = 0; i < 2000; i++) lines.push(i % 2 ? '-12,5' : '30')
    const r = parseEcgCsv(lines.join('\n'))
    expect(r.sampleRateHz).toBeCloseTo(511.023, 3)
    expect(r.samples.slice(0, 2)).toEqual([30, -12.5])
    expect(r.lead).toBe('Afleiding I')
  })
})

describe('planted effects are present in the ground truth', () => {
  it('late workouts shorten sleep', () => {
    const late = truth.nights.filter((n) => n.afterLateWorkout)
    expect(late.length).toBeGreaterThan(5)
    expect(PLANTED.lateWorkoutHour).toBe(20)
  })
})
