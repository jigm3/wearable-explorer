// Guard: the experiment tool offers only the curated everyday habits. No medication, supplement,
// diet-restriction, fasting or weight experiments, and no custom (free-text) habits.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { HABITS, OUTCOMES, availableOutcomes, conditionLabels, defaultSettings, habitById, inSentence, validSettings } from '../src/experiment/templates'
import { assertValidProtocol, defaultAnalysisPlan, type Protocol } from '../src/experiment/protocol'
import { makeDesign } from '../src/experiment/design'
import type { Dataset } from '../src/model/types'

const FORBIDDEN = /\b(medic\w*|drug\w*|pills?|dose|dosage|supplement\w*|melatonin|magnesium|vitamin\w*|creatine|diet\w*|fast|fasting|calori\w*|keto\w*|carb\w*|sugar|weight|lose|losing|kilo\w*|pounds?|BMI|prescri\w*)\b/i

describe('habit templates', () => {
  it('are exactly the six curated habits', () => {
    expect(HABITS.map((h) => h.id)).toEqual(['caffeine-cutoff', 'alcohol', 'late-workouts', 'screens-before-bed', 'bedtime-consistency', 'evening-walk'])
    expect(OUTCOMES.map((o) => o.id)).toEqual(['sleep', 'hrv', 'rhr', 'recovery'])
  })

  it('never touch medication, supplements, diets, fasting or weight', () => {
    for (const h of HABITS) {
      const text = [h.name, h.blurb, h.changeLabel, h.usualLabel, ...h.tips, h.caveat ?? '', ...h.params.flatMap((p) => [p.label, ...p.options.map((o) => o.label)])].join(' \n ')
      expect(text, h.id).not.toMatch(FORBIDDEN)
    }
  })

  it('have only option-list settings, and reject anything off the list', () => {
    for (const h of HABITS) {
      for (const p of h.params) {
        expect(p.options.length).toBeGreaterThan(1)
        expect(p.options.some((o) => o.value === p.default)).toBe(true)
      }
      expect(validSettings(h, defaultSettings(h))).toBe(true)
      if (h.params[0]) expect(validSettings(h, { ...defaultSettings(h), [h.params[0].id]: 'whenever I like' })).toBe(false)
      expect(validSettings(h, { ...defaultSettings(h), extra: 'x' })).toBe(false)
    }
  })

  it('fill settings into the plan wording', () => {
    const h = habitById('bedtime-consistency')!
    expect(conditionLabels(h, { time: '22:30', window: '15' }).change).toBe('Lights out within 15 min of 22:30')
    expect(conditionLabels(habitById('alcohol')!, {}).usual).toMatch(/never more than you normally have/)
  })

  it('the builder has no free-text input', () => {
    const src = readFileSync('src/views/experiment/Builder.tsx', 'utf8')
    expect(src).not.toMatch(/<input(?![^>]*type="checkbox")/)
    expect(src).not.toMatch(/<textarea/)
  })

  it('a protocol with a custom habit or unlisted setting is refused', () => {
    const design = makeDesign({ blockDays: 7, washoutDays: 1, pairs: 6, startDate: '2026-01-05', seed: 1 })
    const ok: Protocol = {
      version: 1,
      habit: { id: 'caffeine-cutoff', settings: { time: '12:00' }, change: 'No caffeine after 12:00', usual: 'Caffeine at your usual times' },
      outcome: { id: 'hrv', name: 'HRV', unit: 'ms', smallestChange: 5 },
      design, analysis: defaultAnalysisPlan(design),
      baseline: { sd: 8, rho: 0.2, rhoRaw: 0.2, n: 100, mean: 45, from: '2025-09-01', to: '2025-12-30', source: 'test' },
      estimate: { recommendedPairs: 8, power: 0.8 },
    }
    expect(() => assertValidProtocol(ok)).not.toThrow()
    expect(() => assertValidProtocol({ ...ok, habit: { ...ok.habit, id: 'magnesium' as never } })).toThrow(/Unknown habit/)
    expect(() => assertValidProtocol({ ...ok, habit: { ...ok.habit, settings: { time: '18:00' } } })).toThrow(/lists/)
    expect(() => assertValidProtocol({ ...ok, habit: { ...ok.habit, change: 'No caffeine and no dinner' } })).toThrow(/wording/)
    expect(() => assertValidProtocol({ ...ok, design: { ...design, blockDays: 9 } })).toThrow(/3–7/)
    expect(() => assertValidProtocol({ ...ok, design: { ...design, washoutDays: 6 } })).toThrow(/2 analyzed/)
  })

  it('offers recovery only when the data has it', () => {
    const base = { nights: [{}], days: [{ hrv: 40, restingHr: 55 }] } as unknown as Dataset
    expect(availableOutcomes(base).map((o) => o.id)).toEqual(['sleep', 'hrv', 'rhr'])
    expect(availableOutcomes({ ...base, days: [{ recovery: 60 }] } as unknown as Dataset).map((o) => o.id)).toEqual(['sleep', 'recovery'])
    expect(availableOutcomes(null).map((o) => o.id)).toEqual(['sleep', 'hrv', 'rhr'])
  })

  it('writes outcome names mid-sentence', () => {
    expect(inSentence('Sleep duration')).toBe('sleep duration')
    expect(inSentence('HRV (SDNN)')).toBe('HRV (SDNN)')
    expect(inSentence('WHOOP recovery')).toBe('WHOOP recovery')
  })
})
