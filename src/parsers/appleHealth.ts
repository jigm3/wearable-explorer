// Turns the stream of elements from an Apple Health `export.xml` into the normalized Dataset.
// Format notes and sources: docs/FORMATS.md. Duplicate-source rules: docs/FORMATS.md#duplicates.

import type { Attrs } from './xmlStream'
import { XmlStreamParser } from './xmlStream'
import { parseTimestamp } from '../lib/time'
import type { Dataset, DayRecord, NightRecord, SleepStage, StageSegment, Workout } from '../model/types'

export const T = {
  steps: 'HKQuantityTypeIdentifierStepCount',
  activeEnergy: 'HKQuantityTypeIdentifierActiveEnergyBurned',
  heartRate: 'HKQuantityTypeIdentifierHeartRate',
  restingHr: 'HKQuantityTypeIdentifierRestingHeartRate',
  hrv: 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
  vo2max: 'HKQuantityTypeIdentifierVO2Max',
  sleep: 'HKCategoryTypeIdentifierSleepAnalysis',
} as const

/** Map an Apple sleep-analysis category value to our stage, or 'inbed'. Unknown values return null. */
export function sleepValue(v: string): SleepStage | 'inbed' | null {
  // Values look like HKCategoryValueSleepAnalysisAsleepCore. Older exports may use numbers 0/1/2.
  const s = v.replace(/^HKCategoryValueSleepAnalysis/, '')
  switch (s) {
    case 'InBed': case '0': return 'inbed'
    case 'AsleepCore': return 'light'
    case 'AsleepDeep': return 'deep'
    case 'AsleepREM': return 'rem'
    case 'Awake': case '2': return 'awake'
    case 'AsleepUnspecified': case 'Asleep': case '1': return 'unspecified'
    default: return null
  }
}

/**
 * Copy a string so it no longer references the chunk it was sliced from. V8 represents substrings
 * as views into their parent string; keeping one alive (in a Map key, a Set, a record) would keep
 * the whole ~1 MB input chunk alive, so a 200 MB parse would retain ~200 MB.
 */
export function detach(s: string): string {
  return s.length ? s.split('').join('') : ''
}

function toKcal(value: number, unit: string | undefined): number {
  if (!unit) return value
  const u = unit.toLowerCase()
  if (u === 'kj') return value / 4.184
  if (u === 'j') return value / 4184
  if (u === 'cal' || u === 'kcal') return value // Apple writes dietary/active "Cal" = kcal
  return value
}

function toMinutes(value: number, unit: string | undefined): number {
  const u = (unit ?? 'min').toLowerCase()
  if (u === 's' || u === 'sec') return value / 60
  if (u === 'hr' || u === 'h') return value * 60
  return value
}

interface SleepSample { stage: SleepStage | 'inbed'; start: number; end: number; startH: number; offsetMin: number; startDate: string }

interface DayAcc {
  // cumulative: key = hour * 1000 + sourceId -> sum
  steps: Map<number, number>
  energy: Map<number, number>
  hrSum: number; hrN: number; hrMin: number; hrMax: number
  rhrSum: number; rhrN: number
  hrvSum: number; hrvN: number
  vo2: number | undefined
}

function newDay(): DayAcc {
  return { steps: new Map(), energy: new Map(), hrSum: 0, hrN: 0, hrMin: Infinity, hrMax: -Infinity, rhrSum: 0, rhrN: 0, hrvSum: 0, hrvN: 0, vo2: undefined }
}

/** Sum per (hour, source), then take the max across sources within each hour, then sum hours. Keys are `hour * 1000 + sourceId`. */
export function dedupHourly(perHourSource: Map<number, number>): number {
  const best = new Map<number, number>()
  for (const [k, v] of perHourSource) {
    const hour = Math.floor(k / 1000)
    const cur = best.get(hour)
    if (cur === undefined || v > cur) best.set(hour, v)
  }
  let total = 0
  for (const v of best.values()) total += v
  return total
}

/** Night key: the local date of (sample start + 12 h). Anything starting after local noon belongs to the next morning. */
export function nightKey(startDate: string, startH: number): string {
  if (startH < 12) return startDate
  const [y, m, d] = startDate.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
}

/**
 * Build one night from that night's sleep samples.
 * Rule: stages come from the single source with the most asleep minutes (normally the watch);
 * the in-bed window is the union span of all sources' in-bed samples, widened to cover the stages.
 */
export function buildNight(date: string, bySource: Map<string, SleepSample[]>): NightRecord | null {
  let primary: string | null = null
  let bestAsleep = 0
  for (const [src, samples] of bySource) {
    let asleep = 0
    for (const s of samples) if (s.stage !== 'inbed' && s.stage !== 'awake') asleep += s.end - s.start
    if (asleep > bestAsleep) { bestAsleep = asleep; primary = src }
  }
  if (!primary) return null
  const stages = bySource.get(primary)!.filter((s) => s.stage !== 'inbed').sort((a, b) => a.start - b.start)
  const asleepOnly = stages.filter((s) => s.stage !== 'awake')
  let inBedStart = Infinity, inBedEnd = -Infinity
  for (const samples of bySource.values()) for (const s of samples) if (s.stage === 'inbed') {
    inBedStart = Math.min(inBedStart, s.start); inBedEnd = Math.max(inBedEnd, s.end)
  }
  const sleepOnset = asleepOnly[0].start
  const wakeTime = asleepOnly[asleepOnly.length - 1].end
  inBedStart = Math.min(inBedStart, stages[0].start)
  inBedEnd = Math.max(inBedEnd, stages[stages.length - 1].end)
  const mins: Record<SleepStage, number> = { awake: 0, light: 0, deep: 0, rem: 0, unspecified: 0 }
  const segments: StageSegment[] = []
  for (const s of stages) {
    const dur = (s.end - s.start) / 60000
    mins[s.stage as SleepStage] += dur
    segments.push({ stage: s.stage as SleepStage, start: (s.start - inBedStart) / 60000, dur })
  }
  const first = asleepOnly[0]
  const last = asleepOnly[asleepOnly.length - 1]
  const onsetLocalH = first.startDate === date ? first.startH + 24 : first.startH
  const wakeLocalH = (((last.end + last.offsetMin * 60000) / 3600000) % 24 + 24) % 24
  const asleepMin = mins.light + mins.deep + mins.rem + mins.unspecified
  return {
    date, source: primary, inBedStart, inBedEnd, sleepOnset, wakeTime,
    onsetLocalH: onsetLocalH < 12 ? onsetLocalH + 24 : onsetLocalH,
    wakeLocalH,
    inBedMin: (inBedEnd - inBedStart) / 60000,
    asleepMin, awakeMin: mins.awake, lightMin: mins.light, deepMin: mins.deep, remMin: mins.rem, unspecifiedMin: mins.unspecified,
    segments,
  }
}

/** Remove duplicate workouts logged by two apps: if two overlap by >50% of the shorter one, keep the longer. */
export function dedupWorkouts(ws: Workout[]): Workout[] {
  const sorted = [...ws].sort((a, b) => a.start - b.start)
  const out: Workout[] = []
  for (const w of sorted) {
    const prev = out[out.length - 1]
    if (prev && prev.source !== w.source) {
      const overlap = Math.min(prev.end, w.end) - Math.max(prev.start, w.start)
      const shorter = Math.min(prev.end - prev.start, w.end - w.start)
      if (shorter > 0 && overlap > 0.5 * shorter) {
        if (w.durationMin > prev.durationMin) out[out.length - 1] = w
        continue
      }
    }
    out.push(w)
  }
  return out
}

/** Heart-rate samples are kept in 10-minute bins (only between 18:00 and 12:00 local time) so each night's sleep window can be averaged at the end. */
export const HR_BIN_MS = 10 * 60000

/** Attach the overnight HRV and heart rate to each night: samples between sleep onset and wake. */
export function addOvernight(nights: NightRecord[], hrv: { ms: number; v: number }[], hrBins: Map<number, [number, number]>): void {
  const sorted = [...hrv].sort((a, b) => a.ms - b.ms)
  for (const n of nights) {
    let lo = 0, hi = sorted.length
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid].ms < n.sleepOnset) lo = mid + 1; else hi = mid }
    let sum = 0, k = 0
    for (let i = lo; i < sorted.length && sorted[i].ms <= n.wakeTime; i++) { sum += sorted[i].v; k++ }
    if (k) { n.hrvSleep = sum / k; n.hrvSleepN = k }
    let hs = 0, hn = 0
    for (let b = Math.ceil(n.sleepOnset / HR_BIN_MS); b * HR_BIN_MS < n.wakeTime; b++) {
      const bin = hrBins.get(b)
      if (bin) { hs += bin[0]; hn += bin[1] }
    }
    if (hn) { n.hrSleep = hs / hn; n.hrSleepN = hn }
  }
}

export class AppleHealthAccumulator {
  private days = new Map<string, DayAcc>()
  private hrvSamples: { ms: number; v: number }[] = []
  private hrBins = new Map<number, [number, number]>()
  private sleep = new Map<string, Map<string, SleepSample[]>>()
  private workouts: Workout[] = []
  private current: Workout | null = null
  private sourceIds = new Map<string, number>()
  private sourceNames: string[] = []

  /** Stable id and a detached copy of a source name. */
  private source(raw: string | undefined): { id: number; name: string } {
    const key = raw || 'Unknown source'
    let id = this.sourceIds.get(key)
    if (id === undefined) {
      id = this.sourceNames.length
      const name = detach(key)
      this.sourceIds.set(name, id)
      this.sourceNames.push(name)
    }
    return { id, name: this.sourceNames[id] }
  }
  synthetic = false
  locale = ''
  exportDate = ''
  recordsUsed = 0
  elements = 0
  /** Whether the root <HealthData> element of an Apple Health export was seen. */
  sawHealthData = false
  notes: string[] = []
  private unknownSleep = 0

  private day(date: string): DayAcc {
    let d = this.days.get(date)
    if (!d) { d = newDay(); this.days.set(date, d) }
    return d
  }

  onComment = (text: string): void => {
    if (/synthetic/i.test(text)) this.synthetic = true
  }

  onOpen = (name: string, a: Attrs): void => {
    this.elements++
    switch (name) {
      case 'Record': return this.record(a)
      case 'Workout': return this.workoutOpen(a)
      case 'WorkoutStatistics': return this.workoutStats(a)
      case 'HealthData': this.sawHealthData = true; this.locale = detach(a.locale ?? ''); return
      case 'ExportDate': this.exportDate = detach(a.value ?? ''); return
      case 'MetadataEntry':
        if (a.key === 'PulseSyntheticData') this.synthetic = true
        return
    }
  }

  onClose = (name: string): void => {
    if (name === 'Workout' && this.current) {
      this.workouts.push(this.current)
      this.current = null
    }
  }

  private record(a: Attrs): void {
    const type = a.type
    const isSleep = type === T.sleep
    if (!isSleep && type !== T.steps && type !== T.activeEnergy && type !== T.heartRate && type !== T.restingHr && type !== T.hrv && type !== T.vo2max) return
    const start = parseTimestamp(a.startDate)
    if (!start) return
    const { id: srcId, name: src } = this.source(a.sourceName)
    this.recordsUsed++
    if (isSleep) {
      const end = parseTimestamp(a.endDate)
      const stage = sleepValue(a.value ?? '')
      if (!end || end.ms <= start.ms) return
      if (!stage) { this.unknownSleep++; return }
      const key = nightKey(start.date, start.hour)
      let bySrc = this.sleep.get(key)
      if (!bySrc) { bySrc = new Map(); this.sleep.set(key, bySrc) }
      let arr = bySrc.get(src)
      if (!arr) { arr = []; bySrc.set(src, arr) }
      arr.push({ stage, start: start.ms, end: end.ms, startH: start.hour, offsetMin: start.offsetMin, startDate: start.date })
      return
    }
    const v = parseFloat(a.value ?? '')
    if (!Number.isFinite(v)) return
    const d = this.day(start.date)
    switch (type) {
      case T.steps: {
        const k = Math.floor(start.hour) * 1000 + srcId
        d.steps.set(k, (d.steps.get(k) ?? 0) + v)
        break
      }
      case T.activeEnergy: {
        const k = Math.floor(start.hour) * 1000 + srcId
        d.energy.set(k, (d.energy.get(k) ?? 0) + toKcal(v, a.unit))
        break
      }
      case T.heartRate: {
        d.hrSum += v; d.hrN++
        if (v < d.hrMin) d.hrMin = v
        if (v > d.hrMax) d.hrMax = v
        if (start.hour >= 18 || start.hour < 12) {
          const k = Math.floor(start.ms / HR_BIN_MS)
          const bin = this.hrBins.get(k)
          if (bin) { bin[0] += v; bin[1]++ } else this.hrBins.set(k, [v, 1])
        }
        break
      }
      case T.restingHr: d.rhrSum += v; d.rhrN++; break
      case T.hrv: d.hrvSum += v; d.hrvN++; this.hrvSamples.push({ ms: start.ms, v }); break
      case T.vo2max: d.vo2 = v; break
    }
  }

  private workoutOpen(a: Attrs): void {
    const start = parseTimestamp(a.startDate)
    const end = parseTimestamp(a.endDate)
    if (!start || !end) return
    const src = this.source(a.sourceName).name
    this.recordsUsed++
    const dur = a.duration ? toMinutes(parseFloat(a.duration), a.durationUnit) : (end.ms - start.ms) / 60000
    const energy = a.totalEnergyBurned ? toKcal(parseFloat(a.totalEnergyBurned), a.totalEnergyBurnedUnit) : undefined
    this.current = {
      date: start.date, start: start.ms, end: end.ms, startLocalH: start.hour,
      type: detach((a.workoutActivityType ?? 'Workout').replace(/^HKWorkoutActivityType/, '')),
      durationMin: dur, energyKcal: Number.isFinite(energy) ? energy : undefined, source: src,
    }
  }

  private workoutStats(a: Attrs): void {
    if (!this.current) return
    if (a.type === T.heartRate) {
      const avg = parseFloat(a.average ?? ''), max = parseFloat(a.maximum ?? '')
      if (Number.isFinite(avg)) this.current.avgHr = avg
      if (Number.isFinite(max)) this.current.maxHr = max
    } else if (a.type === T.activeEnergy && this.current.energyKcal === undefined) {
      const sum = parseFloat(a.sum ?? '')
      if (Number.isFinite(sum)) this.current.energyKcal = toKcal(sum, a.unit)
    }
  }

  finish(meta: { bytes: number; durationMs: number; label: string }): Dataset {
    const workouts = dedupWorkouts(this.workouts)
    const byDate = new Map<string, DayRecord>()
    for (const [date, acc] of this.days) {
      const rec: DayRecord = { date, workoutMin: 0, workoutCount: 0 }
      if (acc.steps.size) rec.steps = Math.round(dedupHourly(acc.steps))
      if (acc.energy.size) rec.activeEnergyKcal = Math.round(dedupHourly(acc.energy))
      if (acc.hrN) { rec.hrAvg = acc.hrSum / acc.hrN; rec.hrMin = acc.hrMin; rec.hrMax = acc.hrMax }
      if (acc.rhrN) rec.restingHr = acc.rhrSum / acc.rhrN
      if (acc.hrvN) rec.hrv = acc.hrvSum / acc.hrvN
      if (acc.vo2 !== undefined) rec.vo2max = acc.vo2
      byDate.set(date, rec)
    }
    for (const w of workouts) {
      let rec = byDate.get(w.date)
      if (!rec) { rec = { date: w.date, workoutMin: 0, workoutCount: 0 }; byDate.set(w.date, rec) }
      rec.workoutMin += w.durationMin
      rec.workoutCount++
    }
    const nights: NightRecord[] = []
    for (const [date, bySrc] of this.sleep) {
      const n = buildNight(date, bySrc)
      if (n) nights.push(n)
    }
    nights.sort((a, b) => (a.date < b.date ? -1 : 1))
    addOvernight(nights, this.hrvSamples, this.hrBins)
    const days = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
    if (this.unknownSleep) this.notes.push(`${this.unknownSleep} sleep samples had an unrecognized value and were skipped.`)
    if (!days.length && !nights.length) this.notes.push('No supported records (steps, heart rate, HRV, sleep, workouts) were found.')
    const allDates = [...days.map((d) => d.date), ...nights.map((n) => n.date)].sort()
    return {
      kind: 'apple', synthetic: this.synthetic, label: meta.label, importedAt: new Date().toISOString(), hrvMethod: 'sdnn',
      days, nights, workouts, ecgs: [],
      stats: {
        bytes: meta.bytes, elements: this.elements, recordsUsed: this.recordsUsed, sources: [...this.sourceNames].sort(),
        firstDate: allDates[0], lastDate: allDates[allDates.length - 1], durationMs: meta.durationMs, notes: this.notes,
      },
    }
  }
}

/** Create a streaming parser wired to a fresh accumulator. */
export function createAppleParser(): { parser: XmlStreamParser; acc: AppleHealthAccumulator } {
  const acc = new AppleHealthAccumulator()
  const parser = new XmlStreamParser({ onOpen: acc.onOpen, onClose: acc.onClose, onComment: acc.onComment })
  return { parser, acc }
}

/** Convenience for tests and small files: parse a whole string. */
export function parseAppleHealthString(xml: string, label = 'export.xml'): Dataset {
  const t0 = Date.now()
  const { parser, acc } = createAppleParser()
  const step = 1 << 16
  for (let i = 0; i < xml.length; i += step) parser.write(xml.slice(i, i + step))
  parser.end()
  return acc.finish({ bytes: xml.length, durationMs: Date.now() - t0, label })
}
