// WHOOP data export importer. WHOOP emails a set of CSVs (physiological_cycles.csv, sleeps.csv,
// workouts.csv, journal_entries.csv). WHOOP does not publish the exact column headers, so columns
// are matched tolerantly by keywords rather than exact names. See docs/FORMATS.md.

import { parseCsv, rowsToObjects } from './csv'
import { parseOffset, parseTimestamp } from '../lib/time'
import type { Dataset, DayRecord, NightRecord, Workout } from '../model/types'

type FieldSpec = Record<string, RegExp[]>

export function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim()
}

const CYCLE_FIELDS: FieldSpec = {
  cycleStart: [/^cycle start/],
  cycleEnd: [/^cycle end/],
  tz: [/time ?zone/],
  recovery: [/recovery/],
  rhr: [/resting heart rate/, /resting hr/, /^rhr\b/],
  hrv: [/heart rate variability/, /^hrv\b/],
  strain: [/day strain/, /^strain/],
  energy: [/energy burned/, /calories/, /kilojoule/],
  maxHr: [/^max hr/, /max heart rate/],
  avgHr: [/^average hr/, /^avg hr/, /average heart rate/],
  sleepOnset: [/sleep onset/, /sleep start/],
  wakeOnset: [/wake onset/, /sleep end/, /wake time/],
  asleep: [/asleep duration/, /total sleep/],
  inBed: [/in bed duration/, /time in bed/],
  light: [/light sleep/, /^light\b/],
  deep: [/deep/, /\bsws\b/],
  rem: [/\brem\b/],
  awake: [/awake duration/, /^awake\b/, /time awake/],
  nap: [/^nap$/, /\bnap\b/],
}

const WORKOUT_FIELDS: FieldSpec = {
  start: [/workout start/, /^(?!cycle).*start time/],
  end: [/workout end/, /^(?!cycle).*end time/],
  tz: [/time ?zone/],
  duration: [/duration/],
  activity: [/activity name/, /\bsport\b/, /activity/],
  strain: [/activity strain/, /strain/],
  energy: [/energy burned/, /calories/, /kilojoule/],
  maxHr: [/^max hr/, /max heart rate/],
  avgHr: [/^average hr/, /^avg hr/, /average heart rate/],
}

/** Resolve each canonical field to the first matching header (each header used at most once). */
export function mapColumns(header: string[], spec: FieldSpec): Record<string, string | undefined> {
  const norm = header.map(normalizeHeader)
  const used = new Set<number>()
  const out: Record<string, string | undefined> = {}
  for (const [field, patterns] of Object.entries(spec)) {
    for (const re of patterns) {
      const idx = norm.findIndex((h, i) => !used.has(i) && re.test(h))
      if (idx >= 0) { out[field] = header[idx]; used.add(idx); break }
    }
  }
  return out
}

export type WhoopFileKind = 'cycles' | 'sleeps' | 'workouts' | 'journal' | 'unknown'

export function detectWhoopFile(name: string, header: string[]): WhoopFileKind {
  const n = name.toLowerCase()
  if (n.includes('physiological') || n.includes('cycle')) return 'cycles'
  if (n.includes('sleep')) return 'sleeps'
  if (n.includes('workout')) return 'workouts'
  if (n.includes('journal')) return 'journal'
  const h = header.map(normalizeHeader).join('|')
  if (h.includes('recovery')) return 'cycles'
  if (h.includes('activity')) return 'workouts'
  if (h.includes('sleep performance') || /\bnap\b/.test(h)) return 'sleeps'
  if (h.includes('question')) return 'journal'
  return 'unknown'
}

function num(v: string | undefined): number | undefined {
  if (v === undefined || v === '') return undefined
  const x = parseFloat(v.replace(/[^0-9.eE+-]/g, ''))
  return Number.isFinite(x) ? x : undefined
}

function energyKcal(v: string | undefined, header: string | undefined): number | undefined {
  const x = num(v)
  if (x === undefined) return undefined
  return header && /kj|kilojoule/i.test(header) ? x / 4.184 : x
}

function time(v: string | undefined, tzRaw: string | undefined) {
  const off = parseOffset(tzRaw) ?? 0
  return parseTimestamp(v, off)
}

function isTrue(v: string | undefined): boolean {
  return !!v && /^(true|yes|1)$/i.test(v.trim())
}

function nightFrom(r: Record<string, string>, c: Record<string, string | undefined>, source: string): NightRecord | null {
  const tz = c.tz ? r[c.tz] : undefined
  const onset = time(c.sleepOnset ? r[c.sleepOnset] : undefined, tz)
  const wake = time(c.wakeOnset ? r[c.wakeOnset] : undefined, tz)
  if (!onset || !wake || wake.ms <= onset.ms) return null
  const light = num(c.light ? r[c.light] : undefined) ?? 0
  const deep = num(c.deep ? r[c.deep] : undefined) ?? 0
  const rem = num(c.rem ? r[c.rem] : undefined) ?? 0
  const awake = num(c.awake ? r[c.awake] : undefined) ?? 0
  const inBed = num(c.inBed ? r[c.inBed] : undefined) ?? (wake.ms - onset.ms) / 60000
  const asleep = num(c.asleep ? r[c.asleep] : undefined) ?? light + deep + rem
  const staged = light + deep + rem
  return {
    date: wake.date, source, inBedStart: onset.ms, inBedEnd: wake.ms, sleepOnset: onset.ms, wakeTime: wake.ms,
    onsetLocalH: onset.date === wake.date ? onset.hour + 24 : onset.hour, wakeLocalH: wake.hour,
    inBedMin: inBed, asleepMin: asleep, awakeMin: awake, lightMin: light, deepMin: deep, remMin: rem,
    unspecifiedMin: Math.max(0, asleep - staged), segments: [],
  }
}

export interface WhoopFile { name: string; text: string }

export function parseWhoopFiles(files: WhoopFile[], label = 'WHOOP export'): Dataset {
  const t0 = Date.now()
  const days = new Map<string, DayRecord>()
  const nightsFromSleeps: NightRecord[] = []
  const nightsFromCycles: NightRecord[] = []
  const workouts: Workout[] = []
  const notes: string[] = []
  let synthetic = false
  let bytes = 0
  let rowsUsed = 0
  const source = 'WHOOP'
  const day = (date: string): DayRecord => {
    let d = days.get(date)
    if (!d) { d = { date, workoutMin: 0, workoutCount: 0 }; days.set(date, d) }
    return d
  }
  let recognized = 0
  for (const f of files) {
    bytes += f.text.length
    if (/synthetic/i.test(f.text.slice(0, 400)) || /synthetic/i.test(f.name)) synthetic = true
    const rows = parseCsv(f.text).filter((r) => !(r.length === 1 && r[0].startsWith('#')))
    const { header, records } = rowsToObjects(rows)
    const kind = detectWhoopFile(f.name, header)
    if (kind === 'cycles') {
      recognized++
      const c = mapColumns(header, CYCLE_FIELDS)
      const missing = ['recovery', 'rhr', 'hrv'].filter((k) => !c[k])
      if (missing.length) notes.push(`${f.name}: could not find column(s) for ${missing.join(', ')}.`)
      for (const r of records) {
        const tz = c.tz ? r[c.tz] : undefined
        const wake = time(c.wakeOnset ? r[c.wakeOnset] : undefined, tz)
        const start = time(c.cycleStart ? r[c.cycleStart] : undefined, tz)
        const date = wake?.date ?? start?.date
        if (!date) continue
        rowsUsed++
        const d = day(date)
        d.recovery = num(c.recovery ? r[c.recovery] : undefined) ?? d.recovery
        d.restingHr = num(c.rhr ? r[c.rhr] : undefined) ?? d.restingHr
        d.hrv = num(c.hrv ? r[c.hrv] : undefined) ?? d.hrv
        d.strain = num(c.strain ? r[c.strain] : undefined) ?? d.strain
        d.activeEnergyKcal = energyKcal(c.energy ? r[c.energy] : undefined, c.energy) ?? d.activeEnergyKcal
        d.hrMax = num(c.maxHr ? r[c.maxHr] : undefined) ?? d.hrMax
        d.hrAvg = num(c.avgHr ? r[c.avgHr] : undefined) ?? d.hrAvg
        const n = nightFrom(r, c, source)
        if (n) nightsFromCycles.push(n)
      }
    } else if (kind === 'sleeps') {
      recognized++
      const c = mapColumns(header, CYCLE_FIELDS)
      for (const r of records) {
        if (c.nap && isTrue(r[c.nap])) continue
        const n = nightFrom(r, c, source)
        if (n) { nightsFromSleeps.push(n); rowsUsed++ }
      }
    } else if (kind === 'workouts') {
      recognized++
      const c = mapColumns(header, WORKOUT_FIELDS)
      for (const r of records) {
        const tz = c.tz ? r[c.tz] : undefined
        const s = time(c.start ? r[c.start] : undefined, tz)
        const e = time(c.end ? r[c.end] : undefined, tz)
        if (!s) continue
        const dur = num(c.duration ? r[c.duration] : undefined) ?? (e ? (e.ms - s.ms) / 60000 : undefined)
        if (dur === undefined) continue
        rowsUsed++
        workouts.push({
          date: s.date, start: s.ms, end: e?.ms ?? s.ms + dur * 60000, startLocalH: s.hour,
          type: (c.activity ? r[c.activity] : '') || 'Activity', durationMin: dur,
          energyKcal: energyKcal(c.energy ? r[c.energy] : undefined, c.energy),
          avgHr: num(c.avgHr ? r[c.avgHr] : undefined), maxHr: num(c.maxHr ? r[c.maxHr] : undefined),
          strain: num(c.strain ? r[c.strain] : undefined), source,
        })
      }
    }
  }
  if (!recognized) throw new Error('None of these files look like a WHOOP export (expected physiological_cycles.csv, sleeps.csv or workouts.csv).')
  // Prefer sleeps.csv (it marks naps); fall back to the sleep columns in the cycles file.
  const nightMap = new Map<string, NightRecord>()
  for (const n of nightsFromSleeps.length ? nightsFromSleeps : nightsFromCycles) {
    const prev = nightMap.get(n.date)
    if (!prev || n.asleepMin > prev.asleepMin) nightMap.set(n.date, n)
  }
  workouts.sort((a, b) => a.start - b.start)
  for (const w of workouts) { const d = day(w.date); d.workoutMin += w.durationMin; d.workoutCount++ }
  const nights = [...nightMap.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
  const dayList = [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
  const all = [...dayList.map((d) => d.date), ...nights.map((n) => n.date)].sort()
  return {
    kind: 'whoop', synthetic, label, importedAt: new Date().toISOString(), hrvMethod: 'rmssd',
    days: dayList, nights, workouts, ecgs: [],
    stats: { bytes, elements: rowsUsed, recordsUsed: rowsUsed, sources: [source], firstDate: all[0], lastDate: all[all.length - 1], durationMs: Date.now() - t0, notes },
  }
}
