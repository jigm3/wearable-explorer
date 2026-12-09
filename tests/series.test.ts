import { describe, expect, it } from 'vitest'
import { fullWeeks, weeklyTraining } from '../src/lib/series'
import type { Dataset } from '../src/model/types'

const ds = {
  days: [{ date: '2026-11-02', strain: 10 }, { date: '2026-11-30', strain: 4 }],
  workouts: [
    { date: '2026-11-01', durationMin: 30 }, // Sunday: last day of the week of Oct 26
    { date: '2026-11-03', durationMin: 60 },
    { date: '2026-11-10', durationMin: 90 },
  ],
} as unknown as Dataset

describe('weeklyTraining', () => {
  // 2026-11-01 is a Sunday and 2026-11-30 a Monday, so both ends are partial weeks.
  const weeks = weeklyTraining(ds, { from: '2026-11-01', to: '2026-11-30' })

  it('counts the days of each Monday-start week that fall inside the range', () => {
    expect(weeks.map((w) => [w.week, w.days])).toEqual([
      ['2026-10-26', 1], ['2026-11-02', 7], ['2026-11-09', 7], ['2026-11-16', 7], ['2026-11-23', 7], ['2026-11-30', 1],
    ])
    expect(weeks[0].minutes).toBe(30)
    expect(weeks[1]).toMatchObject({ minutes: 60, workouts: 1, strain: 10 })
  })

  it('leaves partial weeks out of averages, unless no week is full', () => {
    expect(fullWeeks(weeks).map((w) => w.week)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'])
    const short = weeklyTraining(ds, { from: '2026-11-03', to: '2026-11-05' })
    expect(fullWeeks(short)).toEqual(short)
  })
})
