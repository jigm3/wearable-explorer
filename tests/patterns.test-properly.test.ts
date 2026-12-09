// E8: "Test this properly" turns a pattern that matches a built-in habit into a pre-filled plan.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PATTERN_TESTS, patternTestHref, prefillFromQuery } from '../src/experiment/prefill'
import { habitById } from '../src/experiment/templates'

describe('test a pattern properly', () => {
  it('maps late workouts and bedtime consistency to their habits, and the weekend patterns to nothing', () => {
    expect(patternTestHref('late-sleep', 20)).toBe('#/new?habit=late-workouts&outcome=sleep&pattern=late-sleep&time=20%3A00')
    expect(patternTestHref('late-hrv')).toBe('#/new?habit=late-workouts&outcome=hrv&pattern=late-hrv')
    expect(patternTestHref('consistency-rhr')).toBe('#/new?habit=bedtime-consistency&outcome=rhr&pattern=consistency-rhr')
    expect(patternTestHref('weekend-sleep')).toBeNull()
    expect(patternTestHref('weekend-rhr')).toBeNull()
  })

  it('keeps the workout cutoff within the habit’s options', () => {
    expect(patternTestHref('late-sleep', 22)).toContain('time=20%3A00')
    expect(patternTestHref('late-sleep', 18)).toContain('time=18%3A00')
    const opts = habitById('late-workouts')!.params[0].options.map((o) => o.value)
    for (const h of [18, 19, 20, 21, 22]) expect(opts).toContain(decodeURIComponent(patternTestHref('late-sleep', h)!.split('time=')[1]))
  })

  it('opens the builder on the outcome step with the pattern named', () => {
    const pre = prefillFromQuery(patternTestHref('late-sleep', 19)!.split('?')[1], [])!
    expect(pre).toMatchObject({ from: 'pattern', habitId: 'late-workouts', outcomeId: 'sleep', settings: { time: '19:00' }, step: 1 })
    expect(pre.title).toMatch(/From your patterns: “Do late workouts go with shorter sleep that night\?”/)
    expect(pre.title).toMatch(/cause from coincidence/)
    // A pattern id that does not match the habit and outcome falls back to the generic note.
    expect(prefillFromQuery('habit=alcohol&outcome=sleep&pattern=late-sleep', [])!.title).not.toMatch(/From your patterns/)
  })

  it('only names patterns that exist', () => {
    const src = readFileSync(new URL('../src/stats/patterns.ts', import.meta.url), 'utf8')
    for (const id of Object.keys(PATTERN_TESTS)) expect(src).toContain(`id: '${id}'`)
    expect(Object.keys(PATTERN_TESTS).some((k) => k.startsWith('weekend'))).toBe(false)
  })
})
