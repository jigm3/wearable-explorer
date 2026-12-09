// Plain-language wording for experiment results. The strength of the words follows the strength
// of the evidence: "clearly" only below the pre-registered alpha, "a hint" for weak evidence,
// and "inconclusive" is a real answer, not a failure.
import type { AnalysisResult, VerdictKind } from './analysis'
import type { AnalysisPlan, Protocol } from './protocol'
import { inSentence, outcomeById } from './templates'

export function describeAnalysis(a: AnalysisPlan, outcomeName: string): string {
  return `Each block’s average ${outcomeName} (skipping washout days, and only blocks with at least ${a.minDaysPerBlock} measured day${a.minDaysPerBlock === 1 ? '' : 's'}) is compared with its partner block. ` +
    `The answer is the average A − B difference across pairs, with an exact randomization test (two-sided, 5% level) and a ${Math.round(a.level * 100)}% confidence interval. ` +
    `All planned days count, whatever the check-in said; a second analysis using only days you stuck to the plan is shown alongside.`
}

const digitsOf = (p: Protocol) => outcomeById(p.outcome.id)?.digits ?? 1
const unitWordOf = (p: Protocol) => outcomeById(p.outcome.id)?.unitWord ?? p.outcome.unit

/** "6.1 ms", "24 min", "3 points". */
export function amount(p: Protocol, v: number): string {
  return `${Math.abs(v).toFixed(digitsOf(p))} ${unitWordOf(p)}`
}

/** Signed value for intervals: "−3.1", "+4.2". */
export function signedAmount(p: Protocol, v: number): string {
  const s = Math.abs(v).toFixed(digitsOf(p))
  return Number(s) === 0 ? s : `${v < 0 ? '−' : '+'}${s}`
}

/** "higher" / "lower", or "longer" / "shorter" for sleep. */
export function direction(p: Protocol, v: number): string {
  if (p.outcome.id === 'sleep') return v >= 0 ? 'longer' : 'shorter'
  return v >= 0 ? 'higher' : 'lower'
}

/** "1 in 40" for a p-value, rounded to a friendly number. */
export function oneIn(p: number): string {
  if (p <= 0) return 'fewer than 1 in 10,000'
  const n = 1 / p
  const r = n >= 100 ? Math.round(n / 10) * 10 : n >= 20 ? Math.round(n / 5) * 5 : Math.round(n)
  return `about 1 in ${r.toLocaleString('en-US')}`
}

export const fmtP = (p: number) => (p < 0.001 ? '< 0.001' : p.toFixed(3))

export const VERDICT_TITLE: Record<VerdictKind, string> = {
  clear: 'A clear difference',
  'clear-small': 'A real but small difference',
  'no-meaningful': 'No difference big enough to matter',
  hint: 'A hint, not an answer',
  inconclusive: 'Inconclusive',
  'not-enough-data': 'Not enough data to answer',
}

/** 0 (no evidence) to 3 (clear), for the evidence meter. */
export const VERDICT_STRENGTH: Record<VerdictKind, number> = {
  clear: 3, 'clear-small': 3, 'no-meaningful': 3, hint: 1, inconclusive: 0, 'not-enough-data': 0,
}

/** The main sentence(s) of the report. */
export function verdictText(p: Protocol, r: AnalysisResult): string {
  const t = r.primary
  const out = inSentence(p.outcome.name)
  const change = p.habit.change.charAt(0).toLowerCase() + p.habit.change.slice(1)
  const smallest = amount(p, p.outcome.smallestChange)
  if (r.verdict === 'not-enough-data' || !t || !t.ci) {
    const have = t?.n ?? 0
    return `Only ${have} of ${p.design.pairs} pairs of blocks have enough measurements to compare, and at least 6 are needed before any result could be clear. ` +
      (r.coverage.lastMeasured ? 'If the experiment is over, import a newer export so the last weeks are included.' : 'Import an export that covers the experiment dates.')
  }
  const [lo, hi] = t.ci
  const ci = `${signedAmount(p, lo)} to ${signedAmount(p, hi)} ${unitWordOf(p)}`
  switch (r.verdict) {
    case 'clear':
      return `During this experiment, your ${out} was clearly ${direction(p, t.estimate)} after plan A days (${change}): by ${amount(p, t.estimate)} on average (95% interval ${ci}). ` +
        `If the habit made no difference, a gap this large would come up by chance ${oneIn(t.p)} times.`
    case 'clear-small':
      return `Your ${out} was ${direction(p, t.estimate)} after plan A days by ${amount(p, t.estimate)} on average (95% interval ${ci}). ` +
        `The difference is unlikely to be chance (${oneIn(t.p)}), but it is smaller than the ${smallest} you said would matter.`
    case 'no-meaningful':
      return `Any difference in your ${out} is most likely between ${ci}: smaller than the ${smallest} you said would matter. ` +
        `For you, during this experiment, this habit change did not move ${out} enough to matter.`
    case 'hint':
      return `Your ${out} was ${direction(p, t.estimate)} after plan A days by ${amount(p, t.estimate)} on average, but the evidence is weak: a gap this size would come up by chance ${oneIn(t.p)} times. ` +
        `The true difference could be anywhere from ${ci}. Treat this as a reason to run a longer experiment, not as an answer.`
    default:
      return `The data cannot tell whether this habit change affects your ${out}. The difference could be anywhere from ${ci}, a range that includes both no change and changes bigger than the ${smallest} you said would matter. ` +
        `That is a real answer: at this level of day-to-day noise, any effect is too small to see in ${p.design.pairs} pairs.`
  }
}

/** Honest limits that apply to every result. */
export function caveats(p: Protocol, r: AnalysisResult): string[] {
  const c: string[] = []
  if (r.exploratory) c.push('You ended this experiment early, so the plan’s stopping rule was not followed. Read the result as exploratory.')
  if (r.lowAdherence) c.push(`You confirmed sticking to the plan on only ${Math.round(r.adherence.rate * 100)}% of days. When the plans are not followed, A and B days are more alike than planned, which hides real differences.`)
  if (r.primary && r.perProtocol && r.perProtocol.ci && Math.sign(r.primary.estimate) !== Math.sign(r.perProtocol.estimate)) c.push('The analysis of only the days you stuck to the plan points the other way. The result is not robust.')
  c.push('You knew which plan you were on each day, so expectations may have played a part (an experiment like this cannot be blinded).')
  c.push(`This is about you, during these ${p.design.pairs * 2 * p.design.blockDays} days. It may not hold in another season or routine, and it says nothing about anyone else.`)
  return c
}
