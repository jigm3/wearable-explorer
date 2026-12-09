// The Patterns view: a small, FIXED set of questions tested on one person's own data.
// Fixed in advance (not mined from the data) so the false-discovery correction means something.
import { addDays, weekday, weekKey } from '../lib/time'
import type { Dataset } from '../model/types'
import { benjaminiHochberg, pearson, welch } from './stats'

export type Strength = 'clear' | 'some' | 'weak' | 'none' | 'insufficient'

export interface Finding {
  id: string
  question: string
  /** How the groups or variables were defined, in plain words. */
  method: string
  kind: 'difference' | 'correlation'
  unit: string
  effect: number
  ci: [number, number]
  p: number
  q: number
  /** Standardized size: Hedges' g for differences, r for correlations. */
  standardized: number
  nLabel: string
  nA: number
  nB?: number
  strength: Strength
  sentence: string
  /** Group means for differences. */
  meanA?: number
  meanB?: number
  labelA?: string
  labelB?: string
}

export const MIN_PER_GROUP = 10
export const MIN_WEEKS = 12

export interface PatternOptions { lateHour: number }

const isWeekendNight = (wakeDate: string) => { const w = weekday(wakeDate); return w === 6 || w === 0 }
const isWeekendDay = (date: string) => { const w = weekday(date); return w === 6 || w === 0 }
const fmt = (v: number, d = 0) => (Math.abs(v) < 10 && d === 0 ? v.toFixed(1) : v.toFixed(d))

/** Evidence strength from the FDR-adjusted q-value and the standardized effect size. */
export function classify(q: number, standardized: number, kind: 'difference' | 'correlation'): Strength {
  const big = kind === 'difference' ? Math.abs(standardized) >= 0.5 : Math.abs(standardized) >= 0.3
  if (q < 0.01 && big) return 'clear'
  if (q < 0.05) return 'some'
  if (q < 0.1) return 'weak'
  return 'none'
}

export const STRENGTH_LABEL: Record<Strength, string> = {
  clear: 'Clear pattern', some: 'Some evidence', weak: 'Weak hint', none: 'No clear pattern', insufficient: 'Not enough data',
}

function phrase(s: Strength): string {
  switch (s) {
    case 'clear': return 'In your data there is a clear association:'
    case 'some': return 'There is some evidence in your data that'
    case 'weak': return 'There is only a weak hint that'
    case 'none': return 'Your data shows no clear difference:'
    default: return ''
  }
}

interface Raw { id: string; question: string; method: string; kind: 'difference' | 'correlation'; unit: string; a: number[]; b?: number[]; labelA?: string; labelB?: string; scale?: number; describe: (eff: number) => string }

export function computePatterns(ds: Dataset, opts: PatternOptions = { lateHour: 20 }): Finding[] {
  const nights = new Map(ds.nights.map((n) => [n.date, n]))
  const days = new Map(ds.days.map((d) => [d.date, d]))
  // Workout days: the latest start per day decides "late" vs "earlier".
  const latestStart = new Map<string, number>()
  for (const w of ds.workouts) latestStart.set(w.date, Math.max(latestStart.get(w.date) ?? -1, w.startLocalH))
  const lateDays: string[] = [], earlyDays: string[] = []
  for (const [d, h] of latestStart) (h >= opts.lateHour ? lateDays : earlyDays).push(d)
  const sleepAfter = (ds_: string[]) => ds_.map((d) => nights.get(addDays(d, 1))?.asleepMin).filter((v): v is number => v !== undefined)
  const hrvAfter = (ds_: string[]) => ds_.map((d) => days.get(addDays(d, 1))?.hrv).filter((v): v is number => v !== undefined)
  const late = `${String(opts.lateHour).padStart(2, '0')}:00`

  const raws: Raw[] = [
    {
      id: 'late-sleep', question: `Do late workouts (starting ${late} or later) go with shorter sleep that night?`,
      method: `Sleep that night after days whose last workout started at or after ${late}, compared with nights after days whose workouts were all earlier. Days without a workout are left out, so this compares workout timing, not working out.`,
      kind: 'difference', unit: 'min', a: sleepAfter(lateDays), b: sleepAfter(earlyDays), labelA: 'After late workouts', labelB: 'After earlier workouts',
      describe: (e) => `nights after late workouts were about ${fmt(Math.abs(e))} min ${e < 0 ? 'shorter' : 'longer'} than after earlier workouts.`,
    },
    {
      id: 'late-hrv', question: 'Do late workouts go with lower HRV the next day?',
      method: `HRV on the day after a workout that started at or after ${late}, compared with the day after earlier workouts.`,
      kind: 'difference', unit: 'ms', a: hrvAfter(lateDays), b: hrvAfter(earlyDays), labelA: 'After late workouts', labelB: 'After earlier workouts',
      describe: (e) => `next-day HRV was about ${fmt(Math.abs(e))} ms ${e < 0 ? 'lower' : 'higher'} after late workouts.`,
    },
    {
      id: 'weekend-sleep', question: 'Do you sleep differently on weekends?',
      method: 'Sleep on Friday and Saturday nights (waking Saturday or Sunday) compared with the other nights.',
      kind: 'difference', unit: 'min',
      a: ds.nights.filter((n) => isWeekendNight(n.date)).map((n) => n.asleepMin), b: ds.nights.filter((n) => !isWeekendNight(n.date)).map((n) => n.asleepMin),
      labelA: 'Weekend nights', labelB: 'Weeknights',
      describe: (e) => `weekend nights were about ${fmt(Math.abs(e))} min ${e < 0 ? 'shorter' : 'longer'} than weeknights.`,
    },
    {
      id: 'weekend-rhr', question: 'Is your resting heart rate different on weekends?',
      method: 'Resting heart rate on Saturdays and Sundays compared with Monday to Friday.',
      kind: 'difference', unit: 'bpm',
      a: ds.days.filter((d) => d.restingHr !== undefined && isWeekendDay(d.date)).map((d) => d.restingHr!), b: ds.days.filter((d) => d.restingHr !== undefined && !isWeekendDay(d.date)).map((d) => d.restingHr!),
      labelA: 'Weekend days', labelB: 'Weekdays',
      describe: (e) => `resting heart rate was ${fmt(Math.abs(e))} bpm ${e < 0 ? 'lower' : 'higher'} on weekends.`,
    },
  ]

  // Weekly: bedtime regularity (SD of sleep onset, min) vs mean resting HR.
  const weeks = new Map<string, { on: number[]; rhr: number[] }>()
  for (const n of ds.nights) { const k = weekKey(n.date); const w = weeks.get(k) ?? { on: [], rhr: [] }; w.on.push(n.onsetLocalH * 60); weeks.set(k, w) }
  for (const d of ds.days) if (d.restingHr !== undefined) { const k = weekKey(d.date); const w = weeks.get(k) ?? { on: [], rhr: [] }; w.rhr.push(d.restingHr); weeks.set(k, w) }
  const xs: number[] = [], ys: number[] = []
  for (const w of weeks.values()) {
    if (w.on.length < 5 || w.rhr.length < 5) continue
    const m = w.on.reduce((a, b) => a + b, 0) / w.on.length
    xs.push(Math.sqrt(w.on.reduce((a, b) => a + (b - m) ** 2, 0) / (w.on.length - 1)))
    ys.push(w.rhr.reduce((a, b) => a + b, 0) / w.rhr.length)
  }

  const findings: Finding[] = []
  for (const r of raws) {
    const enough = r.a.length >= MIN_PER_GROUP && (r.b?.length ?? 0) >= MIN_PER_GROUP
    if (!enough) {
      findings.push({ id: r.id, question: r.question, method: r.method, kind: r.kind, unit: r.unit, effect: NaN, ci: [NaN, NaN], p: NaN, q: NaN, standardized: NaN, nLabel: `${r.a.length} vs ${r.b?.length ?? 0} days`, nA: r.a.length, nB: r.b?.length, strength: 'insufficient', sentence: `Needs at least ${MIN_PER_GROUP} days in each group (has ${r.a.length} and ${r.b?.length ?? 0}).`, labelA: r.labelA, labelB: r.labelB })
      continue
    }
    const w = welch(r.a, r.b!)
    findings.push({ id: r.id, question: r.question, method: r.method, kind: 'difference', unit: r.unit, effect: w.diff, ci: w.ci, p: w.p, q: NaN, standardized: w.g, nLabel: `${w.nA} vs ${w.nB} ${r.id.includes('sleep') ? 'nights' : 'days'}`, nA: w.nA, nB: w.nB, strength: 'none', sentence: r.describe(w.diff), meanA: w.meanA, meanB: w.meanB, labelA: r.labelA, labelB: r.labelB })
  }
  const consQ = 'Do weeks with more irregular bedtimes go with a higher resting heart rate?'
  const consM = 'For each week with at least 5 nights and 5 resting-HR days: the spread (SD) of sleep-onset time, correlated with that week’s average resting heart rate.'
  if (xs.length >= MIN_WEEKS) {
    const c = pearson(xs, ys)
    findings.push({ id: 'consistency-rhr', question: consQ, method: consM, kind: 'correlation', unit: 'r', effect: c.r, ci: c.ci, p: c.p, q: NaN, standardized: c.r, nLabel: `${c.n} weeks`, nA: c.n, strength: 'none',
      sentence: `weeks with ${c.r > 0 ? 'more irregular' : 'more regular'} bedtimes tended to have a higher resting heart rate (r = ${c.r.toFixed(2)}).` })
  } else {
    findings.push({ id: 'consistency-rhr', question: consQ, method: consM, kind: 'correlation', unit: 'r', effect: NaN, ci: [NaN, NaN], p: NaN, q: NaN, standardized: NaN, nLabel: `${xs.length} weeks`, nA: xs.length, strength: 'insufficient', sentence: `Needs at least ${MIN_WEEKS} weeks with enough nights and resting-HR readings (has ${xs.length}).` })
  }

  // False discovery rate across the questions that could be tested.
  const tested = findings.filter((f) => f.strength !== 'insufficient')
  const qs = benjaminiHochberg(tested.map((f) => f.p))
  tested.forEach((f, i) => {
    f.q = qs[i]
    f.strength = classify(f.q, f.standardized, f.kind)
    f.sentence = f.strength === 'none'
      ? `${phrase('none')} the estimated ${f.kind === 'correlation' ? 'correlation' : 'difference'} (${f.kind === 'correlation' ? `r = ${f.effect.toFixed(2)}` : `${f.effect > 0 ? '+' : '−'}${fmt(Math.abs(f.effect))} ${f.unit}`}) is small or uncertain enough to be chance.`
      : `${phrase(f.strength)} ${f.sentence}`
  })
  return findings
}
