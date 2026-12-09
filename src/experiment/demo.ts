// The synthetic demo experiment. The generator plants a KNOWN effect, so the demo shows the
// whole flow and checks the analysis end to end (tests/experiment.demo.test.ts):
//   habit: caffeine cutoff at 12:00, outcome: HRV, plan A adds DEMO.effectMs to the next
//   morning's HRV, but only on plan A days the persona actually stuck to.
// Everything here is deterministic, so the worker (which plants the effect) and the page (which
// stores the protocol and check-ins) derive the same plan from the same dates.
import { addDays } from '../lib/time'
import { mulberry32 } from '../lib/random'
import { baselineVariability, estimateDuration, makeDesign, powerFor, schedule, type Design } from './design'
import { defaultAnalysisPlan, type CheckIn, type Experiment, type Protocol, register } from './protocol'
import { conditionLabels, habitById, outcomeById, outcomeName } from './templates'
import type { Dataset } from '../model/types'

export type DemoMode = 'finished' | 'running'

export const DEMO = {
  habit: 'caffeine-cutoff' as const,
  settings: { time: '12:00' },
  outcome: 'hrv' as const,
  smallestChange: 5,
  blockDays: 7,
  washoutDays: 1,
  pairs: 8,
  seed: 20261209,
  /** Planted effect: ms added to the next morning's HRV after a plan A day the persona stuck to. */
  effectMs: 6,
  /** Share of days the synthetic persona sticks to the plan. */
  adherence: 0.88,
  /** Share of days with no check-in at all. */
  missingCheckIns: 0.05,
  /** In "running" mode, how many plan days have already passed. */
  runningDaysDone: 38,
}

/** The demo's plan. `dataEnd` is the last day of the synthetic export (yesterday). */
export function demoDesign(dataEnd: string, mode: DemoMode): Design {
  const total = DEMO.pairs * 2 * DEMO.blockDays
  // Finished: the last plan day is the day before the export ends, so its next-morning
  // measurement is the export's last day. Running: today (dataEnd + 1) is day runningDaysDone + 1.
  const start = mode === 'finished' ? addDays(dataEnd, -total) : addDays(dataEnd, 1 - DEMO.runningDaysDone)
  return makeDesign({ blockDays: DEMO.blockDays, washoutDays: DEMO.washoutDays, pairs: DEMO.pairs, startDate: start, seed: DEMO.seed })
}

/** Synthetic check-ins up to (not including) `before`. */
export function demoCheckIns(design: Design, experimentId: string, before: string): CheckIn[] {
  const r = mulberry32(DEMO.seed ^ 0x5bd1e995)
  const out: CheckIn[] = []
  for (const d of schedule(design)) {
    const missing = r() < DEMO.missingCheckIns
    const stuck = r() < DEMO.adherence
    if (d.date >= before || missing) continue
    out.push({ experimentId, date: d.date, stuck, at: `${addDays(d.date, 0)}T21:30:00.000Z` })
  }
  return out
}

/**
 * The planted effect, for the generator: given the date of a morning, the HRV change caused by
 * the previous day's plan. Days the persona did not stick to (including unanswered ones that
 * were in fact not followed) get no effect.
 */
export function demoHrvEffect(dataEnd: string, mode: DemoMode): (morning: string) => number {
  const design = demoDesign(dataEnd, mode)
  const plan = new Map(schedule(design).map((d) => [d.date, d]))
  const stuck = new Map(demoCheckIns(design, 'demo', '9999-12-31').map((c) => [c.date, c.stuck]))
  return (morning) => {
    const day = addDays(morning, -1)
    const d = plan.get(day)
    if (!d || d.condition !== 'A') return 0
    return stuck.get(day) === false ? 0 : DEMO.effectMs
  }
}

/** Build, lock and return the demo experiment and its check-ins for a freshly imported demo dataset. */
export async function buildDemoExperiment(ds: Dataset, mode: DemoMode): Promise<{ experiment: Experiment; checkins: CheckIn[] }> {
  const dataEnd = ds.stats.lastDate!
  const design = demoDesign(dataEnd, mode)
  const habit = habitById(DEMO.habit)!
  const outcome = outcomeById(DEMO.outcome)!
  const labels = conditionLabels(habit, DEMO.settings)
  const v = baselineVariability(ds, DEMO.outcome, addDays(design.startDate, -1))
  if (!v) throw new Error('Demo data has no HRV baseline')
  const est = estimateDuration(v, DEMO.smallestChange, DEMO.blockDays, DEMO.washoutDays)
  const protocol: Protocol = {
    version: 1,
    habit: { id: habit.id, settings: { ...DEMO.settings }, change: labels.change, usual: labels.usual },
    outcome: { id: outcome.id, name: outcomeName(outcome, ds.hrvMethod), unit: outcome.unit, smallestChange: DEMO.smallestChange },
    design,
    analysis: defaultAnalysisPlan(design),
    baseline: { ...v, source: ds.label },
    estimate: { recommendedPairs: est.pairs, power: Math.round(powerFor(DEMO.pairs, DEMO.smallestChange, est.sdDiff) * 1000) / 1000 },
  }
  // Locked the evening before the first plan day.
  const [y, m, d] = addDays(design.startDate, -1).split('-').map(Number)
  const lockedAt = new Date(y, m - 1, d, 20, 40)
  const experiment = await register(protocol, lockedAt, { demo: true, id: `demo-${mode}` })
  const before = mode === 'finished' ? '9999-12-31' : addDays(dataEnd, 1)
  return { experiment, checkins: demoCheckIns(design, experiment.id, before) }
}
