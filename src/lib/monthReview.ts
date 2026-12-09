// Month in review: descriptive summaries of one calendar month, compared with the month before.
// Only differences in the user's own numbers; no scores, no judgements, no causes.
import type { Dataset } from '../model/types'
import { fmtDate, mean, type Indexed, type Num } from './series'

export interface MonthOption { key: string; label: string; days: number }

export interface Compare { value: number | null; prev: number | null }

export interface MonthReview {
  key: string
  label: string
  /** "October 2026", the month compared against (null if there is none in the data). */
  prevLabel: string | null
  dates: string[]
  daysInMonth: number
  daysWithData: number
  sleep: Compare & { nights: Num[]; longest: { date: string; hours: number } | null; nightsTracked: number }
  heart: { rhr: Compare; hrv: Compare; rhrDays: Num[] }
  training: Compare & { workouts: number; activeDays: number; perDay: number[]; top: { type: string; minutes: number; sessions: number } | null }
  steps: (Compare & { perDay: Num[]; best: { date: string; steps: number } | null }) | null
  recovery: (Compare & { perDay: Num[] }) | null
}

const monthKey = (date: string) => date.slice(0, 7)
const monthLabel = (key: string) => fmtDate(`${key}-01`, { month: 'long', year: 'numeric' })
const prevKey = (key: string) => {
  const [y, m] = key.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}
const daysIn = (key: string) => {
  const [y, m] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** Months that have at least `minDays` days with any data, newest first. */
export function availableMonths(ix: Indexed, minDays = 7): MonthOption[] {
  const count = new Map<string, number>()
  ix.dates.forEach((d, i) => { if (ix.day[i] || ix.night[i]) count.set(monthKey(d), (count.get(monthKey(d)) ?? 0) + 1) })
  return [...count].filter(([, n]) => n >= minDays).map(([key, days]) => ({ key, label: monthLabel(key), days })).sort((a, b) => b.key.localeCompare(a.key))
}

/** The month to open on: the newest one with at least two weeks of data, else the newest. */
export function defaultMonth(months: MonthOption[]): string | null {
  return (months.find((m) => m.days >= 14) ?? months[0])?.key ?? null
}

export function monthReview(ds: Dataset, ix: Indexed, key: string): MonthReview {
  const idx = (k: string) => ix.dates.map((d, i) => (monthKey(d) === k ? i : -1)).filter((i) => i >= 0)
  const cur = idx(key), prev = idx(prevKey(key))
  const has = (is: number[]) => is.some((i) => ix.day[i] || ix.night[i])
  const pick = <T,>(is: number[], f: (i: number) => T) => is.map(f)
  const avg = (is: number[], f: (i: number) => Num) => mean(is.map(f))
  const nightH = (i: number): Num => (ix.night[i] ? ix.night[i]!.asleepMin / 60 : null)
  const field = (name: 'restingHr' | 'hrv' | 'steps' | 'recovery') => (i: number): Num => ix.day[i]?.[name] ?? null
  const minutes = (is: number[]) => is.reduce((s, i) => s + (ix.day[i]?.workoutMin ?? 0), 0)
  const prevOk = has(prev)

  const nights = pick(cur, nightH)
  let longest: MonthReview['sleep']['longest'] = null
  nights.forEach((h, j) => { if (h !== null && (!longest || h > longest.hours)) longest = { date: ix.dates[cur[j]], hours: h } })

  const inMonth = ds.workouts.filter((w) => monthKey(w.date) === key)
  const byType = new Map<string, { minutes: number; sessions: number }>()
  for (const w of inMonth) { const t = byType.get(w.type) ?? { minutes: 0, sessions: 0 }; t.minutes += w.durationMin; t.sessions++; byType.set(w.type, t) }
  const topEntry = [...byType].sort((a, b) => b[1].minutes - a[1].minutes)[0]
  const perDay = pick(cur, (i) => ix.day[i]?.workoutMin ?? 0)
  // Training minutes are compared as a per-week rate, so a partial month is not "less training".
  const weekly = (is: number[]) => (is.length && has(is) ? (minutes(is) / is.filter((i) => ix.day[i] || ix.night[i]).length) * 7 : null)

  const stepsDays = pick(cur, field('steps'))
  let best: { date: string; steps: number } | null = null
  stepsDays.forEach((s, j) => { if (s !== null && (!best || s > best.steps)) best = { date: ix.dates[cur[j]], steps: s } })
  const recDays = pick(cur, field('recovery'))

  return {
    key,
    label: monthLabel(key),
    prevLabel: prevOk ? monthLabel(prevKey(key)) : null,
    dates: cur.map((i) => ix.dates[i]),
    daysInMonth: daysIn(key),
    daysWithData: cur.filter((i) => ix.day[i] || ix.night[i]).length,
    sleep: { value: mean(nights), prev: prevOk ? avg(prev, nightH) : null, nights, longest, nightsTracked: nights.filter((n) => n !== null).length },
    heart: {
      rhr: { value: avg(cur, field('restingHr')), prev: prevOk ? avg(prev, field('restingHr')) : null },
      hrv: { value: avg(cur, field('hrv')), prev: prevOk ? avg(prev, field('hrv')) : null },
      rhrDays: pick(cur, field('restingHr')),
    },
    training: {
      value: weekly(cur), prev: prevOk ? weekly(prev) : null,
      workouts: inMonth.length, activeDays: perDay.filter((m) => m > 0).length, perDay,
      top: topEntry ? { type: topEntry[0], minutes: topEntry[1].minutes, sessions: topEntry[1].sessions } : null,
    },
    steps: stepsDays.some((s) => s !== null) ? { value: mean(stepsDays), prev: prevOk ? avg(prev, field('steps')) : null, perDay: stepsDays, best } : null,
    recovery: recDays.some((r) => r !== null) ? { value: mean(recDays), prev: prevOk ? avg(prev, field('recovery')) : null, perDay: recDays } : null,
  }
}

/**
 * Plain wording for a month-on-month difference. Differences smaller than `same` read as
 * "about the same as", so day-to-day noise isn't narrated as change.
 */
export function compareWords(c: Compare, prevLabel: string | null, same: number, fmt: (v: number) => string, up = 'more than', down = 'less than'): string | null {
  if (c.value === null || c.prev === null || !prevLabel) return null
  const d = c.value - c.prev
  if (Math.abs(d) < same) return `about the same as ${prevLabel}`
  return `${fmt(Math.abs(d))} ${d > 0 ? up : down} ${prevLabel}`
}
