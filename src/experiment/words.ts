// Plain-language wording for experiment results. The strength of the words follows the strength
// of the evidence: "clearly" only below the pre-registered alpha, "a hint" for weak evidence,
// and "inconclusive" is a real answer, not a failure.
import type { AnalysisResult, VerdictKind } from './analysis'
import type { AnalysisPlan, Protocol } from './protocol'
import { inSentence, outcomeById } from './templates'

export function describeAnalysis(a: AnalysisPlan, outcomeName: string, pairs: number, secondaryName?: string): string {
  const test = pairs <= a.exactUpTo
    ? 'an exact randomization test over every possible order'
    : `a randomization test over ${a.monteCarloDraws.toLocaleString('en-US')} randomly drawn orders`
  return `Each block’s average ${outcomeName} (skipping washout days, and only blocks with at least ${a.minDaysPerBlock} measured day${a.minDaysPerBlock === 1 ? '' : 's'}) is compared with its partner block. ` +
    `The answer is the average A − B difference across pairs, with ${test} (two-sided, ${Math.round(a.alpha * 100)}% level) and a ${Math.round(a.level * 100)}% confidence interval. ` +
    `All planned days count, whatever the check-in said; a second analysis using only days you stuck to the plan is shown alongside.` +
    (a.exclusion
      ? ` Days you mark as not a normal day (ill, travelling or another disruption), and the day after each, are left out, unless that would leave out more than ${Math.round(a.exclusion.maxShare * 100)}% of days; the answer keeping every day is shown alongside.`
      : '') +
    (a.multiplicity === 'holm' && secondaryName
      ? ` ${secondaryName[0].toUpperCase()}${secondaryName.slice(1)} is analyzed the same way and reported alongside; both p-values are corrected for checking two outcomes (Holm), and only ${outcomeName} decides the answer.`
      : '')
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

const STRENGTH_WORDS = ['No clear evidence', 'Weak evidence', 'Moderate evidence', 'Strong evidence']

/**
 * Strength of evidence on a 0–3 scale, for the meter. A clear difference is "strong" only when
 * p < 0.01 (chance would produce it less than 1 time in 100); between 0.01 and the alpha it is
 * "moderate". "No meaningful difference" (the whole interval inside ± the smallest change that
 * matters) is moderate too: it rules out large effects, not small ones.
 */
export function evidenceStrength(r: AnalysisResult): { level: number; label: string } {
  const p = r.primary?.p ?? 1
  switch (r.verdict) {
    case 'clear': case 'clear-small': {
      const level = p < 0.01 ? 3 : 2
      return { level, label: STRENGTH_WORDS[level] }
    }
    case 'no-meaningful': return { level: 2, label: 'Moderate evidence of no meaningful difference' }
    case 'hint': return { level: 1, label: STRENGTH_WORDS[1] }
    default: return { level: 0, label: STRENGTH_WORDS[0] }
  }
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
        `For you, during this experiment, this habit change most likely did not move ${out} enough to matter.`
    case 'hint':
      return `Your ${out} was ${direction(p, t.estimate)} after plan A days by ${amount(p, t.estimate)} on average, but the evidence is weak: a gap this size would come up by chance ${oneIn(t.p)} times. ` +
        `The true difference could be anywhere from ${ci}. Treat this as a reason to run a longer experiment, not as an answer.`
    default:
      return `The data cannot tell whether this habit change affects your ${out}. The difference could be anywhere from ${ci}, a range that includes both no change and changes bigger than the ${smallest} you said would matter. ` +
        `That is a real answer: with this much day-to-day noise, ${p.design.pairs} pairs were not enough to tell.`
  }
}

/** Honest limits that apply to every result. */
export function caveats(p: Protocol, r: AnalysisResult): string[] {
  const c: string[] = []
  if (r.exploratory) c.push('You ended this experiment early, so the plan’s stopping rule was not followed. Read the result as exploratory.')
  if (r.lowAdherence) c.push(`You confirmed sticking to the plan on only ${Math.round(r.adherence.rate * 100)}% of days. When the plans are not followed, A and B days are more alike than planned, which can hide real differences.`)
  if (r.primary && r.perProtocol && r.perProtocol.ci && Math.sign(r.primary.estimate) !== Math.sign(r.perProtocol.estimate)) c.push('The analysis of only the days you stuck to the plan points the other way. The result is not robust.')
  const t = r.primary
  if (t && t.pUncorrected !== undefined && t.pUncorrected < p.analysis.alpha && t.p >= p.analysis.alpha) c.push(`On its own this difference would have counted as clear (p = ${fmtP(t.pUncorrected)}), but the plan also checks ${p.secondary ? inSentence(p.secondary.name) : 'a second outcome'}, so the bar was higher (corrected p = ${fmtP(t.p)}). The 95% interval shown is not corrected.`)
  if (r.exclusion && !r.exclusion.applied) c.push(`The days you marked as not normal would have left out ${Math.round(r.exclusion.share * 100)}% of days, more than the ${Math.round(r.exclusion.maxShare * 100)}% your plan allows, so as locked, every day was kept.`)
  if (r.exclusion?.applied && r.exclusion.imbalanced) c.push(`Many more days were left out on one plan than the other (${r.exclusion.byCondition.A} on plan A, ${r.exclusion.byCondition.B} on plan B). If the habit itself caused those bad days, leaving them out hides its effect: compare with the answer that keeps every day.`)
  c.push('You knew which plan you were on each day, so expectations may have played a part (an experiment like this cannot be blinded).')
  c.push(`This is about you, during these ${p.design.pairs * 2 * p.design.blockDays} days. It may not hold in another season or routine, and it says nothing about anyone else.`)
  return c
}
