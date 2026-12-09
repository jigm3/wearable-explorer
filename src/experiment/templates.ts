// The only habits and outcomes an experiment can use. There is deliberately no free-text habit:
// every habit is one of these curated templates, and its settings are picked from fixed lists.
// Medication, supplement, diet-restriction, fasting and weight experiments are out of scope
// (a guard test in tests/experiment.templates.test.ts checks the wording never drifts there).
//
// Wording is neutral on purpose: templates describe what to do, never what it will do to you.
import type { Dataset } from '../model/types'

export type HabitId = 'caffeine-cutoff' | 'alcohol' | 'late-workouts' | 'screens-before-bed' | 'bedtime-consistency' | 'evening-walk'
export type OutcomeId = 'sleep' | 'hrv' | 'rhr' | 'recovery'

export interface HabitOption { value: string; label: string }
export interface HabitParam { id: string; label: string; options: HabitOption[]; default: string }

export interface HabitTemplate {
  id: HabitId
  name: string
  /** One line shown on the template card. */
  blurb: string
  /** Settings picked from fixed lists (never free text). */
  params: HabitParam[]
  /** Plan A: the change you are testing. `{param}` placeholders are filled from the chosen options. */
  changeLabel: string
  /** Plan B: your usual routine. */
  usualLabel: string
  /** Practical notes for living with the plan. No claims about effects. */
  tips: string[]
  /** Shown when the habit only makes sense for some people. */
  caveat?: string
}

export const HABITS: readonly HabitTemplate[] = [
  {
    id: 'caffeine-cutoff',
    name: 'Caffeine cutoff time',
    blurb: 'Compare days with an early last coffee or tea against your usual timing.',
    params: [{ id: 'time', label: 'Last caffeine by', default: '12:00', options: [{ value: '10:00', label: '10:00' }, { value: '12:00', label: '12:00 (noon)' }, { value: '14:00', label: '14:00' }] }],
    changeLabel: 'No caffeine after {time}',
    usualLabel: 'Caffeine at your usual times',
    tips: ['Count coffee, tea, cola and energy drinks.', 'On plan B, keep your usual amount: the test is about timing, not about having more.'],
    caveat: 'Only useful if you sometimes have caffeine after the cutoff now.',
  },
  {
    id: 'alcohol',
    name: 'Alcohol',
    blurb: 'Compare alcohol-free days against your usual drinking days.',
    params: [],
    changeLabel: 'No alcohol today',
    usualLabel: 'Your usual (never more than you normally have)',
    tips: ['Plan B is never a reason to drink more than you normally would.', 'If you rarely drink, there is nothing to compare: pick another habit.'],
    caveat: 'Only useful if you drink on some days now. Pulse never asks you to drink.',
  },
  {
    id: 'late-workouts',
    name: 'Late workouts',
    blurb: 'Compare days with workouts finished early against working out whenever suits you.',
    params: [{ id: 'time', label: 'Finish workouts by', default: '19:00', options: [{ value: '18:00', label: '18:00' }, { value: '19:00', label: '19:00' }, { value: '20:00', label: '20:00' }] }],
    changeLabel: 'Finish any workout by {time}',
    usualLabel: 'Work out at whatever time suits you',
    tips: ['Keep the amount of training similar on both plans; only the timing changes.', 'Rest days count as sticking to either plan.'],
    caveat: 'Only useful if you sometimes train after the cutoff now.',
  },
  {
    id: 'screens-before-bed',
    name: 'Screens before bed',
    blurb: 'Compare screen-free evenings before bed against your usual evenings.',
    params: [{ id: 'minutes', label: 'Screen-free before bed', default: '60', options: [{ value: '30', label: '30 minutes' }, { value: '60', label: '60 minutes' }, { value: '90', label: '90 minutes' }] }],
    changeLabel: 'No phone, tablet, laptop or TV for {minutes} min before bed',
    usualLabel: 'Screens as usual in the evening',
    tips: ['An alarm on a charging phone across the room is fine.', 'Reading paper, talking or music all count as screen-free.'],
  },
  {
    id: 'bedtime-consistency',
    name: 'Bedtime consistency',
    blurb: 'Compare a fixed bedtime against going to bed whenever you feel like it.',
    params: [
      { id: 'time', label: 'Target bedtime', default: '23:00', options: [{ value: '22:00', label: '22:00' }, { value: '22:30', label: '22:30' }, { value: '23:00', label: '23:00' }, { value: '23:30', label: '23:30' }, { value: '00:00', label: '00:00' }] },
      { id: 'window', label: 'Within', default: '30', options: [{ value: '15', label: '15 minutes' }, { value: '30', label: '30 minutes' }] },
    ],
    changeLabel: 'Lights out within {window} min of {time}',
    usualLabel: 'Go to bed whenever you like',
    tips: ['Pick a target close to your current average bedtime, so only the regularity changes.'],
  },
  {
    id: 'evening-walk',
    name: 'Evening walk',
    blurb: 'Compare days with an easy walk after dinner against evenings without one.',
    params: [{ id: 'minutes', label: 'Walk length', default: '20', options: [{ value: '15', label: '15 minutes' }, { value: '20', label: '20 minutes' }, { value: '30', label: '30 minutes' }] }],
    changeLabel: 'An easy {minutes}-minute walk after dinner',
    usualLabel: 'No planned evening walk',
    tips: ['An easy pace you could hold a conversation at.', 'On plan B, other activity during the day is fine.'],
  },
]

export interface OutcomeDef {
  id: OutcomeId
  name: string
  unit: string
  /** How the smallest change worth knowing about is written ("5 ms"). */
  unitWord: string
  /** Choices for the smallest change that would matter to you. */
  deltaOptions: number[]
  defaultDelta: number
  /** Decimal places when showing values. */
  digits: number
  /** Which day's measurement counts for a habit day: always the next morning (see describeLag). */
  needs?: 'recovery'
  describe: string
}

export const OUTCOMES: readonly OutcomeDef[] = [
  { id: 'sleep', name: 'Sleep duration', unit: 'min', unitWord: 'min', deltaOptions: [10, 15, 20, 30, 45], defaultDelta: 20, digits: 0, describe: 'Time asleep in the night after each day, as your wearable estimates it.' },
  { id: 'hrv', name: 'HRV', unit: 'ms', unitWord: 'ms', deltaOptions: [3, 5, 8, 10], defaultDelta: 5, digits: 1, describe: 'Heart rate variability recorded the next day, in milliseconds.' },
  { id: 'rhr', name: 'Resting heart rate', unit: 'bpm', unitWord: 'bpm', deltaOptions: [1, 2, 3, 5], defaultDelta: 2, digits: 1, describe: 'Resting heart rate recorded the next day, in beats per minute.' },
  { id: 'recovery', name: 'WHOOP recovery', unit: '%', unitWord: 'points', deltaOptions: [5, 8, 10, 15], defaultDelta: 8, digits: 0, needs: 'recovery', describe: 'WHOOP’s recovery score the next morning, 0–100.' },
]

export const habitById = (id: string): HabitTemplate | undefined => HABITS.find((h) => h.id === id)
export const outcomeById = (id: string): OutcomeDef | undefined => OUTCOMES.find((o) => o.id === id)

/**
 * Outcome name, with the HRV method this export uses (Apple writes SDNN, WHOOP RMSSD), and
 * "while asleep" when the plan uses the overnight measure (design.ts, OutcomeMeasure).
 */
export function outcomeName(o: OutcomeDef, hrvMethod?: Dataset['hrvMethod'], measure: 'daily' | 'overnight' = 'daily'): string {
  if (measure === 'overnight' && o.id === 'rhr') return 'Heart rate while asleep'
  const base = o.id === 'hrv' && hrvMethod ? `HRV (${hrvMethod === 'sdnn' ? 'SDNN' : 'RMSSD'})` : o.name
  return measure === 'overnight' && o.id === 'hrv' ? `${base} while asleep` : base
}

/** The outcomes this dataset actually contains (recovery only with WHOOP data). */
export function availableOutcomes(ds: Dataset | null): OutcomeDef[] {
  if (!ds) return OUTCOMES.filter((o) => !o.needs)
  return OUTCOMES.filter((o) => {
    if (o.id === 'sleep') return ds.nights.length > 0
    if (o.id === 'hrv') return ds.days.some((d) => d.hrv != null)
    if (o.id === 'rhr') return ds.days.some((d) => d.restingHr != null)
    return ds.days.some((d) => d.recovery != null)
  })
}

/** Default settings for a habit. */
export function defaultSettings(h: HabitTemplate): Record<string, string> {
  return Object.fromEntries(h.params.map((p) => [p.id, p.default]))
}

/** True only for a known habit with every setting taken from its fixed list. */
export function validSettings(h: HabitTemplate, settings: Record<string, string>): boolean {
  const keys = Object.keys(settings)
  return keys.length === h.params.length && h.params.every((p) => p.options.some((o) => o.value === settings[p.id]))
}

/** Plan A and plan B in words, with the chosen settings filled in. */
export function conditionLabels(h: HabitTemplate, settings: Record<string, string>): { change: string; usual: string } {
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => settings[k] ?? h.params.find((p) => p.id === k)?.default ?? k)
  return { change: fill(h.changeLabel), usual: fill(h.usualLabel) }
}

/** Outcome name for use mid-sentence: "sleep duration", but "HRV (SDNN)" and "WHOOP recovery" keep their capitals. */
export function inSentence(name: string): string {
  return /^(HRV|WHOOP)/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1)
}
