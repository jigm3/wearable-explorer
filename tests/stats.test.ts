import { describe, expect, it } from 'vitest'
import { benjaminiHochberg, normCdf, pearson, tCdf, tPValue, tQuantile, welch } from '../src/stats/stats'
import { computePatterns } from '../src/stats/patterns'
import { makeAppleExportString, PLANTED } from '../src/synthetic/generator'
import { parseAppleHealthString } from '../src/parsers/appleHealth'

describe('distribution functions (reference values from standard t and normal tables)', () => {
  it('t CDF, two-sided p and quantiles', () => {
    expect(tQuantile(0.975, 10)).toBeCloseTo(2.228139, 4)
    expect(tQuantile(0.975, 1)).toBeCloseTo(12.7062, 3)
    expect(tQuantile(0.975, 1000)).toBeCloseTo(1.962339, 4)
    expect(tPValue(2.0, 10)).toBeCloseTo(0.07339, 4)
    expect(tCdf(0, 5)).toBeCloseTo(0.5, 10)
    expect(tCdf(-1.812461, 10)).toBeCloseTo(0.05, 5)
    expect(normCdf(1.959964)).toBeCloseTo(0.975, 6)
  })
})

describe('tests', () => {
  it('Welch t-test matches a hand-checked example', () => {
    // a: mean 20, var 2.5 (n=5); b: mean 22, var 2.5 (n=5) => t = -2 / sqrt(1) = -2, df = 8
    const r = welch([18, 19, 20, 21, 22], [20, 21, 22, 23, 24])
    expect(r.diff).toBeCloseTo(-2, 10)
    expect(r.df).toBeCloseTo(8, 10)
    expect(r.p).toBeCloseTo(0.0805, 3) // two-sided p for t = -2, df = 8
    expect(r.ci[0]).toBeCloseTo(-2 - 2.306004, 4)
  })
  it('Pearson r with Fisher CI', () => {
    const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], y = [2, 4, 5, 4, 5, 7, 8, 9, 10, 12]
    const c = pearson(x, y)
    // reference: scipy.stats.pearsonr and numpy Fisher-z CI
    expect(c.r).toBeCloseTo(0.971908, 5)
    expect(c.ci[0]).toBeCloseTo(0.882029, 4)
    expect(c.ci[1]).toBeCloseTo(0.993545, 4)
    expect(c.p).toBeCloseTo(2.634e-6, 8)
  })
  it('Benjamini–Hochberg q-values (worked example)', () => {
    const q = benjaminiHochberg([0.01, 0.04, 0.03, 0.005])
    expect(q.map((v) => +v.toFixed(4))).toEqual([0.02, 0.04, 0.04, 0.02])
  })
})

describe('Patterns recover the effects the generator planted (2 synthetic years)', () => {
  const { xml } = makeAppleExportString({ seed: 42, days: 730, startDate: '2024-12-01' })
  const ds = parseAppleHealthString(xml)
  const f = Object.fromEntries(computePatterns(ds, { lateHour: PLANTED.lateWorkoutHour }).map((x) => [x.id, x]))
  it('late workouts → shorter sleep (planted −25 min)', () => {
    expect(f['late-sleep'].ci[0]).toBeLessThan(-PLANTED.lateWorkoutSleepLossMin)
    expect(f['late-sleep'].ci[1]).toBeGreaterThan(-PLANTED.lateWorkoutSleepLossMin)
    expect(['clear', 'some']).toContain(f['late-sleep'].strength)
  })
  it('late workouts → lower next-day HRV (planted −7 ms)', () => {
    expect(f['late-hrv'].ci[0]).toBeLessThan(-PLANTED.lateWorkoutHrvDropMs)
    expect(f['late-hrv'].ci[1]).toBeGreaterThan(-PLANTED.lateWorkoutHrvDropMs)
    expect(['clear', 'some']).toContain(f['late-hrv'].strength)
  })
  it('weekend nights longer (planted ≈ +40 min: wake +81 min, onset +42 min)', () => {
    const planted = (8.05 - 6.7 - (23.95 - 23.25)) * 60
    expect(f['weekend-sleep'].ci[0]).toBeLessThan(planted)
    expect(f['weekend-sleep'].ci[1]).toBeGreaterThan(planted)
    expect(f['weekend-sleep'].strength).toBe('clear')
  })
  it('no weekend effect on resting HR (planted null) is not reported as a finding', () => {
    expect(f['weekend-rhr'].ci[0]).toBeLessThan(0)
    expect(f['weekend-rhr'].ci[1]).toBeGreaterThan(0)
    expect(['none', 'weak']).toContain(f['weekend-rhr'].strength)
  })
  it('irregular-bedtime weeks ↔ higher resting HR (planted positive)', () => {
    expect(f['consistency-rhr'].effect).toBeGreaterThan(0.3)
    expect(f['consistency-rhr'].ci[0]).toBeGreaterThan(0)
    expect(f['consistency-rhr'].nA).toBeGreaterThan(90)
  })
  it('hides questions with too few days', () => {
    const small = parseAppleHealthString(makeAppleExportString({ seed: 1, days: 20, startDate: '2025-01-01' }).xml)
    const fs = computePatterns(small, { lateHour: 20 })
    expect(fs.find((x) => x.id === 'late-sleep')!.strength).toBe('insufficient')
    expect(fs.find((x) => x.id === 'consistency-rhr')!.strength).toBe('insufficient')
  })
})
