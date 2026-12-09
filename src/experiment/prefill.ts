// Starting the builder with choices already made: "Run it again" (E3) and "Test this properly"
// from a pattern (E8). Everything comes from the address (`#/new?again=<id>` or
// `#/new?habit=<id>&outcome=<id>`) and is checked against the built-in templates; nothing is
// locked until the person goes through the lock step as usual.
import type { OutcomeMeasure } from './design'
import type { Experiment } from './protocol'
import { HABITS, OUTCOMES, defaultSettings, habitById, inSentence, type HabitId, type OutcomeId } from './templates'

export interface BuilderPrefill {
  from: 'again' | 'pattern'
  habitId: HabitId
  settings: Record<string, string>
  outcomeId?: OutcomeId
  delta?: number
  blockDays?: number
  washoutDays?: number
  pairs?: number
  measure?: OutcomeMeasure
  repeatOf?: string
  /** The step the builder opens on (0 habit, 1 outcome, 2 design). */
  step: number
  /** What the person is starting from, in a sentence. */
  title: string
}

/** Copy a protocol's question and design; the coin flips and dates are made fresh when locking. */
export function againPrefill(e: Experiment): BuilderPrefill {
  const p = e.protocol
  return {
    from: 'again', habitId: p.habit.id, settings: { ...p.habit.settings }, outcomeId: p.outcome.id, delta: p.outcome.smallestChange,
    blockDays: p.design.blockDays, washoutDays: p.design.washoutDays, pairs: p.design.pairs, measure: p.outcome.measure ?? 'daily',
    repeatOf: e.id, step: 2,
    title: `Running “${p.habit.change}” again: same habit, outcome and design, with fresh coin flips. Once it finishes, its answer is combined with the earlier runs of the same question.`,
  }
}

export function prefillFromQuery(query: string, all: Experiment[]): BuilderPrefill | null {
  const q = new URLSearchParams(query)
  const again = q.get('again')
  if (again) {
    const e = all.find((x) => x.id === again)
    return e ? againPrefill(e) : null
  }
  const habit = habitById(q.get('habit') as HabitId)
  if (!habit || !HABITS.includes(habit)) return null
  const settings = defaultSettings(habit)
  for (const prm of habit.params) {
    const v = q.get(prm.id)
    if (v && prm.options.some((o) => o.value === v)) settings[prm.id] = v
  }
  const outcome = OUTCOMES.find((o) => o.id === q.get('outcome'))
  return {
    from: 'pattern', habitId: habit.id, settings, outcomeId: outcome?.id, step: outcome ? 1 : 0,
    title: `${habit.name}${outcome ? ` and your ${inSentence(outcome.name)}` : ''}: the habit${outcome ? ' and outcome are' : ' is'} already chosen. Check them, then continue as usual.`,
  }
}
