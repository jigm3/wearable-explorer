// E7: the time commitment for each outcome, from the person's own data, before any choice.
import { describe, expect, it } from 'vitest'
import { outcomeCommitments } from '../src/experiment/commitment'
import { baselineVariability, estimateDuration } from '../src/experiment/design'
import { addDays } from '../src/lib/time'
import type { Dataset } from '../src/model/types'

describe('time commitment per outcome', () => {
  const r = (i: number) => Math.sin(i * 12.9898) * 43758.5453 % 1
  const days = Array.from({ length: 150 }, (_, i) => ({ date: addDays('2026-01-01', i), hrv: 45 + r(i) * 8, restingHr: 56 + r(i + 7) * 0.5, workoutMin: 0, workoutCount: 0 }))
  const nights = Array.from({ length: 150 }, (_, i) => ({ date: addDays('2026-01-01', i), asleepMin: 420 + r(i + 3) * 60 }))
  const ds = { kind: 'apple', days, nights, hrvMethod: 'sdnn', stats: {} } as unknown as Dataset

  it('estimates every available outcome with the builder defaults', () => {
    const rows = outcomeCommitments(ds)
    expect(rows.map((x) => x.id)).toEqual(['sleep', 'hrv', 'rhr'])
    const hrv = rows.find((x) => x.id === 'hrv')!
    expect(hrv.name).toBe('HRV (SDNN)')
    expect(hrv.measure).toBe('daily')
    expect(hrv.delta).toBe(5)
    const est = estimateDuration(baselineVariability(ds, 'hrv')!, 5, 7, 1)
    expect(hrv.days).toBe(est.days)
    expect(hrv.pairs).toBe(est.pairs)
    // A very steady resting heart rate needs the shortest plan.
    expect(rows.find((x) => x.id === 'rhr')!.days).toBe(6 * 14)
  })

  it('says when there is not enough recent data', () => {
    const short = { ...ds, days: days.slice(0, 10), nights: nights.slice(0, 10) } as Dataset
    const rows = outcomeCommitments(short)
    expect(rows.every((x) => x.days === null && x.pairs === null)).toBe(true)
  })

  it('flags an outcome too noisy for even the longest plan', () => {
    const noisy = { ...ds, nights: nights.map((n, i) => ({ ...n, asleepMin: 420 + r(i) * 600 })) } as Dataset
    const sleep = outcomeCommitments(noisy).find((x) => x.id === 'sleep')!
    expect(sleep.underpowered).toBe(true)
    // It also names the smallest offered change a plan could detect, or says there is none.
    if (sleep.alternative) {
      expect(sleep.alternative.delta).toBeGreaterThan(20)
      expect(sleep.alternative.days).toBeLessThanOrEqual(16 * 14)
    }
    const steady = outcomeCommitments(ds).find((x) => x.id === 'hrv')!
    expect(steady.alternative).toBeNull()
  })

  it('offers a bigger change when the default is out of reach', () => {
    const mid = { ...ds, nights: nights.map((n, i) => ({ ...n, asleepMin: 420 + r(i) * 80 })) } as Dataset
    const sleep = outcomeCommitments(mid).find((x) => x.id === 'sleep')!
    expect(sleep.underpowered).toBe(true)
    expect(sleep.alternative).not.toBeNull()
    expect([30, 45]).toContain(sleep.alternative!.delta)
  })
})
