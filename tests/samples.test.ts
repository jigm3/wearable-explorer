// The committed files in samples/ must parse with our parsers and match the generator's ground truth
// and the schema documented in docs/FORMATS.md.
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseAppleHealthString } from '../src/parsers/appleHealth'
import { parseWhoopFiles } from '../src/parsers/whoop'
import { parseEcgCsv } from '../src/parsers/ecgCsv'
import { parseCsv } from '../src/parsers/csv'
import { WHOOP_HEADERS } from '../src/synthetic/generator'

const truth = JSON.parse(readFileSync('samples/ground-truth.json', 'utf8'))

describe('committed synthetic samples', () => {
  it('export.xml parses and matches ground truth', () => {
    const ds = parseAppleHealthString(readFileSync('samples/apple_health_export/export.xml', 'utf8'))
    expect(ds.synthetic).toBe(true)
    const days = new Map(ds.days.map((d) => [d.date, d]))
    for (const t of truth.apple.days) {
      expect(days.get(t.date)?.steps).toBe(t.steps)
      expect(days.get(t.date)?.restingHr).toBe(t.restingHr)
      expect(days.get(t.date)!.hrv!).toBeCloseTo(t.hrv, 1)
    }
    const nights = new Map(ds.nights.map((n) => [n.date, n]))
    for (const t of truth.apple.nights) expect(nights.get(t.date)!.asleepMin).toBeCloseTo(t.asleepMin, 0)
  })
  it('WHOOP CSVs use the documented headers and parse', () => {
    const files = readdirSync('samples/whoop').map((name) => ({ name, text: readFileSync(`samples/whoop/${name}`, 'utf8') }))
    for (const f of files) {
      const rows = parseCsv(f.text)
      expect(rows[0][0]).toMatch(/^# SYNTHETIC DATA/)
      const key = f.name.startsWith('physiological') ? 'cycles' : f.name.startsWith('sleeps') ? 'sleeps' : 'workouts'
      expect(rows[1]).toEqual(WHOOP_HEADERS[key])
    }
    const ds = parseWhoopFiles(files)
    const days = new Map(ds.days.map((d) => [d.date, d]))
    for (const t of truth.whoop) expect(days.get(t.date)?.recovery).toBe(t.recovery)
  })
  it('ECG CSVs parse at 512 Hz with 30 s of samples', () => {
    for (const f of readdirSync('samples/apple_health_export/electrocardiograms')) {
      const r = parseEcgCsv(readFileSync(`samples/apple_health_export/electrocardiograms/${f}`, 'utf8'))
      expect(r.sampleRateHz).toBe(512)
      expect(r.samples.length).toBe(15360)
      expect(r.meta.Name).toMatch(/Synthetic/)
    }
  })
})
