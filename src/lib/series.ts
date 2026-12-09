// Turning the Dataset into evenly spaced daily series, baselines and summaries for the UI.
import { addDays, daysBetween, weekKey } from './time'
import type { Dataset, DayRecord, NightRecord } from '../model/types'

export type Num = number | null

export interface DateRange { from: string; to: string }

export function datesBetween(from: string, to: string): string[] {
  const n = daysBetween(from, to)
  const out: string[] = []
  for (let i = 0; i <= n; i++) out.push(addDays(from, i))
  return out
}

export function mean(xs: Num[]): number | null {
  let s = 0, n = 0
  for (const x of xs) if (x !== null && Number.isFinite(x)) { s += x; n++ }
  return n ? s / n : null
}

export function sd(xs: Num[]): number | null {
  const v = xs.filter((x): x is number => x !== null && Number.isFinite(x))
  if (v.length < 2) return null
  const m = v.reduce((a, b) => a + b, 0) / v.length
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1))
}

/** Trailing rolling mean over `w` days ending at each index (inclusive); needs at least `minN` values. */
export function rollingMean(xs: Num[], w: number, minN = Math.ceil(w / 2)): Num[] {
  const out: Num[] = []
  let s = 0, n = 0
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]
    if (x !== null) { s += x; n++ }
    if (i >= w) { const y = xs[i - w]; if (y !== null) { s -= y; n-- } }
    out.push(n >= minN ? s / n : null)
  }
  return out
}

/**
 * Personal normal band: for each day, the mean ± 1 SD of the *previous* `w` days (today excluded),
 * so a day is compared with what was usual before it. Needs at least `minN` prior values.
 */
export function normalBand(xs: Num[], w = 30, minN = 14): { lo: Num[]; hi: Num[]; mid: Num[] } {
  const lo: Num[] = [], hi: Num[] = [], mid: Num[] = []
  for (let i = 0; i < xs.length; i++) {
    const win = xs.slice(Math.max(0, i - w), i)
    const v = win.filter((x): x is number => x !== null)
    if (v.length < minN) { lo.push(null); hi.push(null); mid.push(null); continue }
    const m = mean(v)!, s = sd(v)!
    lo.push(m - s); hi.push(m + s); mid.push(m)
  }
  return { lo, hi, mid }
}

export interface Indexed {
  dates: string[]
  day: (DayRecord | undefined)[]
  night: (NightRecord | undefined)[]
}

/** Full daily index from the first to the last date in the dataset (missing days are undefined). */
export function indexDataset(ds: Dataset): Indexed {
  const first = ds.stats.firstDate, last = ds.stats.lastDate
  if (!first || !last) return { dates: [], day: [], night: [] }
  const dates = datesBetween(first, last)
  const dm = new Map(ds.days.map((d) => [d.date, d]))
  const nm = new Map(ds.nights.map((n) => [n.date, n]))
  return { dates, day: dates.map((d) => dm.get(d)), night: dates.map((d) => nm.get(d)) }
}

export type MetricKey = 'sleep' | 'consistency' | 'rhr' | 'hrv' | 'recovery' | 'load' | 'steps'

/** The daily values of one metric across the full index. */
export function metricSeries(ix: Indexed, key: MetricKey): Num[] {
  switch (key) {
    case 'sleep': return ix.night.map((n) => (n ? n.asleepMin / 60 : null))
    case 'consistency': return consistencySeries(ix)
    case 'rhr': return ix.day.map((d) => d?.restingHr ?? null)
    case 'hrv': return ix.day.map((d) => d?.hrv ?? null)
    case 'recovery': return ix.day.map((d) => d?.recovery ?? null)
    case 'load': return ix.day.map((d, i) => (d ? d.workoutMin : ix.night[i] ? 0 : null))
    case 'steps': return ix.day.map((d) => d?.steps ?? null)
  }
}

/** Sleep consistency: SD (in minutes) of sleep-onset clock time over the trailing 14 nights (lower = more regular). */
export function consistencySeries(ix: Indexed, w = 14, minN = 7): Num[] {
  const onset = ix.night.map((n) => (n ? n.onsetLocalH * 60 : null))
  return onset.map((_, i) => {
    const v = onset.slice(Math.max(0, i - w + 1), i + 1)
    return v.filter((x) => x !== null).length >= minN ? sd(v) : null
  })
}

export interface Headline {
  current: number | null
  baseline: number | null
  delta: number | null
  /** Last 30 values for the sparkline. */
  spark: Num[]
}

/**
 * Card numbers: `current` is the mean of the last 7 days; `baseline` the mean of the 30 days before
 * that. `load` uses weekly totals instead of daily means.
 */
export function headline(values: Num[], kind: 'mean' | 'weeklySum' = 'mean', endIndex = values.length - 1): Headline {
  const last7 = values.slice(Math.max(0, endIndex - 6), endIndex + 1)
  const prev30 = values.slice(Math.max(0, endIndex - 36), Math.max(0, endIndex - 6))
  let current = mean(last7), baseline = mean(prev30)
  if (kind === 'weeklySum') {
    current = current === null ? null : current * 7
    baseline = baseline === null ? null : baseline * 7
  }
  return {
    current, baseline,
    delta: current !== null && baseline !== null ? current - baseline : null,
    spark: values.slice(Math.max(0, endIndex - 29), endIndex + 1),
  }
}

export function sliceRange<T>(ix: Indexed, arr: T[], range: DateRange): T[] {
  const a = Math.max(0, daysBetween(ix.dates[0], range.from))
  const b = Math.min(ix.dates.length - 1, daysBetween(ix.dates[0], range.to))
  return arr.slice(a, b + 1)
}

/** `days` is how many of the week's 7 days fall inside the range; weeks with fewer are partial. */
export interface WeekTotal { week: string; minutes: number; workouts: number; strain: number | null; days: number }

/** Full weeks only, for averages: a 2-day stub at either end of a range would drag an average down. Falls back to all weeks if none is full. */
export function fullWeeks(weeks: WeekTotal[]): WeekTotal[] {
  const f = weeks.filter((w) => w.days === 7)
  return f.length ? f : weeks
}

export function weeklyTraining(ds: Dataset, range: DateRange): WeekTotal[] {
  const weeks = new Map<string, WeekTotal>()
  for (const d of datesBetween(range.from, range.to)) {
    const k = weekKey(d)
    const t = weeks.get(k)
    if (t) t.days++
    else weeks.set(k, { week: k, minutes: 0, workouts: 0, strain: null, days: 1 })
  }
  for (const w of ds.workouts) {
    if (w.date < range.from || w.date > range.to) continue
    const t = weeks.get(weekKey(w.date))!
    t.minutes += w.durationMin
    t.workouts++
  }
  for (const d of ds.days) {
    if (d.strain === undefined || d.date < range.from || d.date > range.to) continue
    const t = weeks.get(weekKey(d.date))!
    t.strain = (t.strain ?? 0) + d.strain
  }
  return [...weeks.values()]
}

export function fmtDuration(hours: number | null): string {
  if (hours === null) return '–'
  const h = Math.floor(hours), m = Math.round((hours - h) * 60)
  return m === 60 ? `${h + 1}h 00m` : `${h}h ${String(m).padStart(2, '0')}m`
}

export function fmtDate(date: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts })
}
