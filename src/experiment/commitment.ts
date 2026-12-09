// How long an experiment would take with this person's own data, for each outcome (E7). Shown
// before any choice, so the time commitment is clear up front. Uses the builder's defaults:
// one-week blocks with one washout day, each outcome's default smallest change, the measure the
// builder would choose, and the last 120 days of data.
import type { Dataset } from '../model/types'
import { baselineVariability, chooseMeasure, estimateDuration, type OutcomeMeasure } from './design'
import { availableOutcomes, outcomeName, type OutcomeId } from './templates'

export interface OutcomeCommitment {
  id: OutcomeId
  name: string
  measure: OutcomeMeasure
  delta: number
  unitWord: string
  /** Null when there are too few recent days to estimate. */
  days: number | null
  pairs: number | null
  /** Even 16 pairs would not reach 80% power. */
  underpowered: boolean
  /** When underpowered: the smallest of the outcome's offered changes that a plan could detect. */
  alternative: { delta: number; days: number } | null
}

export function outcomeCommitments(ds: Dataset, blockDays = 7, washoutDays = 1): OutcomeCommitment[] {
  return availableOutcomes(ds).map((o) => {
    const measure = chooseMeasure(ds, o.id)
    const v = baselineVariability(ds, o.id, undefined, 120, measure)
    const est = v ? estimateDuration(v, o.defaultDelta, blockDays, washoutDays) : null
    let alternative: OutcomeCommitment['alternative'] = null
    if (v && est?.underpowered) {
      for (const d of o.deltaOptions.filter((x) => x > o.defaultDelta)) {
        const alt = estimateDuration(v, d, blockDays, washoutDays)
        if (!alt.underpowered) { alternative = { delta: d, days: alt.days }; break }
      }
    }
    return {
      id: o.id, name: outcomeName(o, ds.hrvMethod, measure), measure, delta: o.defaultDelta, unitWord: o.unitWord,
      days: est ? est.days : null, pairs: est ? est.pairs : null, underpowered: est ? est.underpowered : false, alternative,
    }
  })
}
