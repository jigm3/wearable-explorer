// E5: the "chance it helps" figure was tested for calibration and left out (BLOCKERS.md).
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { calibrationStudy, chanceAtLeast } from '../src/experiment/validation'
import summary from '../src/experiment/validation-summary.json'

describe('chance it helps (not shipped)', () => {
  it('is the Student t posterior of the mean difference under a flat prior', () => {
    expect(chanceAtLeast([5, 5, 5], 5)).toBe(1)
    expect(chanceAtLeast([1], 5)).toBeNull()
    // Mean 5 exactly at the threshold: one half.
    expect(chanceAtLeast([3, 7, 4, 6], 5)).toBeCloseTo(0.5, 9)
    expect(chanceAtLeast([8, 9, 10, 9, 8], 5)!).toBeGreaterThan(0.99)
    expect(chanceAtLeast([0, 1, -1, 0.5], 5)!).toBeLessThan(0.01)
  })

  it('runs the calibration study', () => {
    const c = calibrationStudy('even', { name: 'x', sd: 8, rho: 0.3, effect: 0, blockDays: 7, washoutDays: 1, pairs: 8 }, 5, (r) => (r() * 4 - 2) * 5, 300, 3)
    expect(c.runs).toBe(300)
    expect(c.bins.reduce((a, b) => a + b.n, 0)).toBe(300)
    expect(c.ece).toBeGreaterThanOrEqual(0)
  })

  it('failed the criterion fixed in advance, so no page shows it', () => {
    expect(summary.chanceItHelps.ships).toBe(false)
    expect(summary.chanceItHelps.studies.some((s) => !s.passes)).toBe(true)
    const dir = join(__dirname, '../src/views')
    const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.tsx'))
    for (const f of files) expect(readFileSync(join(dir, f), 'utf8'), f).not.toMatch(/chance it helps|chanceAtLeast/i)
  })
})
