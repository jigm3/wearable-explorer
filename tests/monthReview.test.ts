import { describe, expect, it } from 'vitest'
import { availableMonths, compareWords, defaultMonth, monthReview } from '../src/lib/monthReview'
import { indexDataset } from '../src/lib/series'
import type { Dataset } from '../src/model/types'

// A tiny hand-made dataset: October 2026 (full) and the first 10 days of November.
const days: Dataset['days'] = []
const nights: Dataset['nights'] = []
const workouts: Dataset['workouts'] = []
const pad = (n: number) => String(n).padStart(2, '0')
for (let d = 1; d <= 31; d++) {
  const date = `2026-10-${pad(d)}`
  days.push({ date, restingHr: 60, steps: 8000, workoutMin: d % 2 ? 30 : 0, workoutCount: d % 2 })
  nights.push({ date, asleepMin: 420 } as Dataset['nights'][number])
  if (d % 2) workouts.push({ date, durationMin: 30, type: 'Running' } as Dataset['workouts'][number])
}
for (let d = 1; d <= 10; d++) {
  const date = `2026-11-${pad(d)}`
  days.push({ date, restingHr: 58, steps: d === 4 ? 15000 : 9000, workoutMin: 60, workoutCount: 1 })
  nights.push({ date, asleepMin: d === 6 ? 540 : 450 } as Dataset['nights'][number])
  workouts.push({ date, durationMin: 60, type: d < 4 ? 'Cycling' : 'Yoga' } as Dataset['workouts'][number])
}
const ds = { kind: 'apple', synthetic: true, hrvMethod: 'sdnn', days, nights, workouts, ecgs: [], stats: { firstDate: '2026-10-01', lastDate: '2026-11-10' } } as unknown as Dataset
const ix = indexDataset(ds)

describe('month in review', () => {
  it('lists months with enough data, newest first, and opens on one with two weeks of data', () => {
    const months = availableMonths(ix)
    expect(months.map((m) => [m.key, m.days])).toEqual([['2026-11', 10], ['2026-10', 31]])
    expect(defaultMonth(months)).toBe('2026-10') // November has only 10 days so far
    expect(defaultMonth(availableMonths(ix, 1).slice(0, 1))).toBe('2026-11')
  })

  it('summarises a partial month against the previous month', () => {
    const r = monthReview(ds, ix, '2026-11')
    expect(r).toMatchObject({ label: 'November 2026', prevLabel: 'October 2026', daysInMonth: 30, daysWithData: 10 })
    expect(r.sleep.value).toBeCloseTo((9 * 7.5 + 9) / 10)
    expect(r.sleep.prev).toBeCloseTo(7)
    expect(r.sleep.longest).toEqual({ date: '2026-11-06', hours: 9 })
    expect(r.heart.rhr).toEqual({ value: 58, prev: 60 })
    expect(r.steps!.best).toEqual({ date: '2026-11-04', steps: 15000 })
    // Training compares minutes per week, so 10 days of November are not "less" than all of October.
    expect(r.training.value).toBeCloseTo(420)
    expect(r.training.prev).toBeCloseTo((16 * 30 / 31) * 7)
    expect(r.training.top).toEqual({ type: 'Yoga', minutes: 420, sessions: 7 })
    expect(r.training.activeDays).toBe(10)
    expect(r.recovery).toBeNull()
  })

  it('has no comparison for the first month of data', () => {
    const r = monthReview(ds, ix, '2026-10')
    expect(r.prevLabel).toBeNull()
    expect(compareWords(r.sleep, r.prevLabel, 1, String)).toBeNull()
  })

  it('words small differences as "about the same"', () => {
    expect(compareWords({ value: 60.4, prev: 60 }, 'October', 1, (v) => v.toFixed(1), 'higher than', 'lower than')).toBe('about the same as October')
    expect(compareWords({ value: 58, prev: 60 }, 'October', 1, (v) => `${v.toFixed(1)} bpm`, 'higher than', 'lower than')).toBe('2.0 bpm lower than October')
  })
})
