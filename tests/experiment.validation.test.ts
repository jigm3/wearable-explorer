// Guards the simulation study in docs/EXPERIMENT-VALIDATION.md: under no effect the analysis says
// "clear difference" about 5% of the time even with autocorrelated days, and for a planted effect
// it finds it about as often as the planner promised.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { runScenario, simulateOnce, wilson, type Scenario } from '../src/experiment/validation'
import { estimateDuration, powerFor } from '../src/experiment/design'
import summary from '../src/experiment/validation-summary.json'

const base: Scenario = { name: 'null', sd: 8, rho: 0.5, effect: 0, blockDays: 7, washoutDays: 1, pairs: 8 }

describe('simulation building blocks', () => {
  it('is deterministic for a seed', () => {
    expect(simulateOnce(base, 7)).toEqual(simulateOnce(base, 7))
    expect(simulateOnce(base, 7).p).not.toBe(simulateOnce(base, 8).p)
  })

  it('computes a Wilson interval', () => {
    const [lo, hi] = wilson(50, 1000)
    expect(lo).toBeCloseTo(0.0381, 3)
    expect(hi).toBeCloseTo(0.0653, 3)
  })
})

describe('1,000 simulated null experiments', () => {
  const r = runScenario(base, 1000, 4242)

  it('keep the false-positive rate near 5% despite day-to-day autocorrelation', () => {
    expect(r.rate).toBeGreaterThanOrEqual(0.03)
    expect(r.rate).toBeLessThanOrEqual(0.07)
  })

  it('show that a naive day-level t-test would be badly inflated on the same data', () => {
    expect(r.naiveRate).toBeGreaterThan(0.12)
  })

  it('give 95% intervals that contain zero about 95% of the time', () => {
    expect(r.coverage).toBeGreaterThan(0.92)
    expect(r.coverage).toBeLessThan(0.98)
  })

  it('stay near 5% with drift, a weekend rhythm and strong autocorrelation', () => {
    const hard = runScenario({ ...base, rho: 0.8, weekend: 4, drift: 6 }, 1000, 99)
    expect(hard.rate).toBeGreaterThanOrEqual(0.03)
    expect(hard.rate).toBeLessThanOrEqual(0.07)
  })
})

describe('power for a planted effect', () => {
  const est = estimateDuration({ sd: 8, rho: 0.3 }, 5, 7, 1)
  const r = runScenario({ ...base, rho: 0.3, effect: 5, pairs: est.pairs }, 600, 777)
  const predicted = powerFor(est.pairs, 5, est.sdDiff)

  it('matches the duration estimate the builder shows', () => {
    expect(predicted).toBeGreaterThanOrEqual(0.8)
    expect(r.rate).toBeGreaterThanOrEqual(0.7)
    expect(Math.abs(r.rate - predicted)).toBeLessThan(0.1)
  })

  it('estimates the planted effect without bias', () => {
    expect(r.meanEstimate).toBeGreaterThan(4.5)
    expect(r.meanEstimate).toBeLessThan(5.5)
    expect(r.coverage).toBeGreaterThan(0.92)
  })
})

describe('the published validation report', () => {
  it('was generated with 1,000 runs per scenario and shows false positives near 5%', () => {
    expect(summary.runs).toBe(1000)
    for (const n of summary.nulls) {
      expect(n.rate, n.name).toBeGreaterThanOrEqual(0.025)
      expect(n.rate, n.name).toBeLessThanOrEqual(0.07)
    }
  })

  it('shows simulated power close to the predicted power at the target effect', () => {
    const atTarget = summary.power.filter((p) => p.label.includes('(1× target)'))
    expect(atTarget.length).toBe(3)
    for (const p of atTarget) {
      expect(p.simulated, p.label).toBeGreaterThanOrEqual(0.7)
      expect(Math.abs(p.simulated - p.predicted), p.label).toBeLessThan(0.1)
    }
  })

  it('shows the overnight measure recovering a planted effect, and nothing when there is none', () => {
    const o = summary.overnight
    expect(o.runs).toBeGreaterThanOrEqual(8)
    expect(Math.abs(o.overnightMean - o.planted)).toBeLessThan(1.5)
    expect(Math.abs(o.nullOvernightMean)).toBeLessThan(1.5)
    expect(o.covered).toBeGreaterThanOrEqual(6)
    expect(o.nullCovered).toBeGreaterThanOrEqual(6)
  })

  it('keeps the false-positive rate near 5% when "not a normal day" marks are left out', () => {
    const m = summary.marks
    expect(m.randomNull.rate).toBeGreaterThan(0.025)
    expect(m.randomNull.rate).toBeLessThan(0.075)
    expect(m.disruptNull.rate).toBeGreaterThan(0.025)
    expect(m.disruptNull.rate).toBeLessThan(0.075)
    expect(m.disruptEffect.coverage).toBeGreaterThan(0.92)
    // Leaving out the disrupted days helps power rather than hurting it.
    expect(m.disruptEffect.rate).toBeGreaterThanOrEqual(m.disruptEffectKeep.rate)
  })

  it('keeps the combined false-positive rate near 5% and coverage near 95% over 2–3 runs', () => {
    const c = summary.combined
    for (const r of [c.null2, c.null3]) {
      expect(r.rate).toBeGreaterThan(0.025)
      expect(r.rate).toBeLessThan(0.075)
      expect(r.coverage).toBeGreaterThan(0.93)
      expect(r.coverage).toBeLessThan(0.97)
    }
    // More runs, more power; runs that really differ get flagged far more often than runs that agree.
    expect(c.eff2.rate).toBeGreaterThan(c.single.rate)
    expect(c.eff3.rate).toBeGreaterThan(c.eff2.rate)
    expect(c.differ.disagreeRate).toBeGreaterThan(2 * c.null2.disagreeRate)
  })

  it('keeps the family-wise false-positive rate at or below 5% with a second outcome', () => {
    const f = summary.family
    for (const r of [f.null0, f.null5, f.null9]) {
      expect(r.familyRate).toBeLessThanOrEqual(0.06) // ≤ 5% up to simulation noise (1,000 runs)
      expect(r.uncorrectedRate).toBeGreaterThanOrEqual(r.familyRate)
    }
    expect(f.null0.uncorrectedRate).toBeGreaterThan(0.07)
    expect(f.main.primaryRate).toBeLessThan(f.singlePower)
  })

  it('is the document in docs/', () => {
    const md = readFileSync(new URL('../docs/EXPERIMENT-VALIDATION.md', import.meta.url), 'utf8')
    expect(md).toContain('1,000 simulated experiments per row')
    expect(md).toContain('False-positive rate under no effect')
  })
})
