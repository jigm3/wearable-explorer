import { describe, expect, it } from 'vitest'
import {
  MIN_PAIRS, baselineVariability, blockMeanVariance, durationWords, endDate, estimateDuration, lag1, makeDesign, newSeed, outcomeByHabitDay,
  pairDiffSd, planFor, powerFor, randomOrder, schedule, totalDays,
} from '../src/experiment/design'
import type { Dataset } from '../src/model/types'
import { addDays } from '../src/lib/time'

const design = makeDesign({ blockDays: 5, washoutDays: 1, pairs: 6, startDate: '2026-03-02', seed: 1234 })

describe('randomized block design', () => {
  it('derives the same order from the same seed, and a fair coin overall', () => {
    expect(randomOrder(1234, 6)).toEqual(design.order)
    const many = randomOrder(99, 4000)
    const ab = many.filter((o) => o === 'AB').length / many.length
    expect(ab).toBeGreaterThan(0.47)
    expect(ab).toBeLessThan(0.53)
    expect(newSeed()).toBeGreaterThanOrEqual(0)
  })

  it('lays out pairs of A and B blocks with washout at the start of each block', () => {
    const days = schedule(design)
    expect(days.length).toBe(totalDays(design))
    expect(days.length).toBe(60)
    expect(days[days.length - 1].date).toBe(endDate(design))
    for (let pair = 0; pair < design.pairs; pair++) {
      const inPair = days.filter((d) => d.pair === pair)
      expect(inPair.filter((d) => d.condition === 'A').length).toBe(5)
      expect(inPair.filter((d) => d.condition === 'B').length).toBe(5)
      expect(inPair[0].condition).toBe(design.order[pair][0])
    }
    expect(days.filter((d) => d.washout).length).toBe(12)
    expect(days.filter((d) => d.washout).every((d) => d.dayInBlock === 0)).toBe(true)
  })

  it('planFor agrees with the schedule and is null outside it', () => {
    for (const d of schedule(design)) expect(planFor(design, d.date)).toEqual(d)
    expect(planFor(design, '2026-03-01')).toBeNull()
    expect(planFor(design, addDays(endDate(design), 1))).toBeNull()
  })
})

describe('duration estimate', () => {
  it('block-mean variance reduces to sd²/m without autocorrelation and grows with it', () => {
    expect(blockMeanVariance(10, 0, 4)).toBeCloseTo(25)
    expect(blockMeanVariance(10, 0.5, 4)).toBeGreaterThan(25)
    // AR(1) with rho=0.5, m=2: (1 + 2·0.5·0.5)·sd²/2 = 1.5·50
    expect(blockMeanVariance(10, 0.5, 2)).toBeCloseTo(75)
    expect(pairDiffSd({ sd: 10, rho: 0 }, 5, 1)).toBeCloseTo(Math.sqrt(50))
  })

  it('power rises with pairs and effect size and is about 5% with no effect', () => {
    expect(powerFor(8, 0, 5)).toBeCloseTo(0.05, 2)
    expect(powerFor(10, 5, 5)).toBeGreaterThan(powerFor(6, 5, 5))
    expect(powerFor(8, 8, 5)).toBeGreaterThan(powerFor(8, 4, 5))
    expect(powerFor(1, 5, 5)).toBe(0)
  })

  it('picks the fewest pairs that reach 80%, never fewer than 6', () => {
    const e = estimateDuration({ sd: 6, rho: 0.2 }, 5, 7, 1)
    expect(e.pairs).toBeGreaterThanOrEqual(MIN_PAIRS)
    expect(e.power).toBeGreaterThanOrEqual(0.8)
    if (e.pairs > MIN_PAIRS) expect(e.curve.find((c) => c.pairs === e.pairs - 1)!.power).toBeLessThan(0.8)
    expect(e.days).toBe(e.pairs * 14)
    expect(estimateDuration({ sd: 1, rho: 0 }, 5, 7, 1).pairs).toBe(MIN_PAIRS)
    const hard = estimateDuration({ sd: 60, rho: 0.3 }, 5, 7, 1)
    expect(hard.underpowered).toBe(true)
    expect(hard.pairs).toBe(16)
  })

  it('says durations in words', () => {
    expect(durationWords(42)).toBe('about 6 weeks')
    expect(durationWords(7)).toBe('about 1 week')
    expect(durationWords(224)).toBe('about 7 months')
  })
})

describe('outcomes and baseline', () => {
  const days = Array.from({ length: 150 }, (_, i) => ({ date: addDays('2026-01-01', i), hrv: 40 + (i % 2 ? 5 : -5), restingHr: 55, workoutMin: 0, workoutCount: 0 }))
  const nights = Array.from({ length: 150 }, (_, i) => ({ date: addDays('2026-01-01', i), asleepMin: 420 + i }))
  const ds = { days, nights, hrvMethod: 'sdnn' } as unknown as Dataset

  it('matches each habit day with the next morning', () => {
    const sleep = outcomeByHabitDay(ds, 'sleep')
    expect(sleep.get('2026-01-01')).toBe(421) // night ending Jan 2
    const hrv = outcomeByHabitDay(ds, 'hrv')
    expect(hrv.get('2026-01-01')).toBe(45) // Jan 2 is i=1
    expect(outcomeByHabitDay(ds, 'recovery').size).toBe(0)
  })

  it('measures variability and lag-1 autocorrelation', () => {
    const v = baselineVariability(ds, 'hrv')!
    expect(v.sd).toBeCloseTo(5, 0)
    expect(v.rhoRaw).toBeLessThan(-0.9) // perfectly alternating
    expect(v.rho).toBe(0) // clamped for planning
    expect(v.n).toBe(120)
    expect(lag1([1, 2, 3, 4, 5, 6, 7, 8])).toBeGreaterThan(0.5)
    expect(lag1([1, null])).toBe(0)
    expect(baselineVariability(ds, 'recovery')).toBeNull()
    expect(baselineVariability({ ...ds, days: days.slice(0, 10) } as Dataset, 'hrv')).toBeNull()
  })
})
