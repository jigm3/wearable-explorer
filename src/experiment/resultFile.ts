// A verifiable result file (E9): the locked protocol, the check-ins, the daily values the analysis
// used and the result, as one JSON file made on the device. Anyone with the file can check, in
// their own browser, that the plan still matches the fingerprint it was locked with, that it was
// locked before the first plan day, and that the same analysis on the included values gives the
// same result. It cannot prove the values came from a wearable; the check page says so.
import type { Dataset } from '../model/types'
import { analyze, dayValues, type AnalysisResult, type TestResult, type VerdictKind } from './analysis'
import { assertValidProtocol, verify, type CheckIn, type Experiment, type UnusualKind } from './protocol'

export const RESULT_FORMAT = 'pulse-result'
export const RESULT_VERSION = 1

interface TestSummary { estimate: number; ci: [number, number] | null; p: number; pUncorrected?: number; n: number }

export interface ResultSummary {
  verdict: VerdictKind
  primary: TestSummary | null
  perProtocol: TestSummary | null
  secondary: { verdict: VerdictKind; test: TestSummary | null } | null
  exclusion: { marked: number; excluded: number; applied: boolean } | null
}

export interface ResultFile {
  format: typeof RESULT_FORMAT
  version: typeof RESULT_VERSION
  exportedAt: string
  /** The day the analysis was run on (it only matters for experiments that are still running). */
  analyzedOn: string
  experiment: Experiment
  checkins: { date: string; stuck?: boolean; unusual?: UnusualKind }[]
  /** Habit day → the next-morning value the analysis used. */
  values: { primary: Record<string, number>; secondary?: Record<string, number> }
  result: ResultSummary
}

const testSummary = (t: TestResult | null): TestSummary | null =>
  t ? { estimate: t.estimate, ci: t.ci, p: t.p, ...(t.pUncorrected !== undefined ? { pUncorrected: t.pUncorrected } : {}), n: t.n } : null

export function summarize(r: AnalysisResult): ResultSummary {
  return {
    verdict: r.verdict,
    primary: testSummary(r.primary),
    perProtocol: testSummary(r.perProtocol),
    secondary: r.secondary ? { verdict: r.secondary.verdict, test: testSummary(r.secondary.test) } : null,
    exclusion: r.exclusion ? { marked: r.exclusion.marked, excluded: r.exclusion.excluded, applied: r.exclusion.applied } : null,
  }
}

function usedValues(e: Experiment, ds: Dataset, checkins: Map<string, CheckIn>, which: 'primary' | 'secondary'): Record<string, number> {
  const p = e.protocol
  const proto = which === 'primary' ? p : { ...p, outcome: p.secondary!, secondary: undefined }
  const out: Record<string, number> = {}
  for (const d of dayValues(proto, ds, checkins)) if (d.value !== null) out[d.date] = d.value
  return out
}

export function buildResultFile(e: Experiment, ds: Dataset, checkins: Map<string, CheckIn>, today: string, now = new Date()): ResultFile {
  const r = analyze(e, ds, checkins, today)
  const { id, protocol, registeredAt, fingerprint, endedEarlyAt, demo } = e
  return {
    format: RESULT_FORMAT, version: RESULT_VERSION, exportedAt: now.toISOString(), analyzedOn: today,
    experiment: { id, protocol, registeredAt, fingerprint, ...(endedEarlyAt ? { endedEarlyAt } : {}), ...(demo ? { demo } : {}) },
    checkins: [...checkins.values()].sort((a, b) => a.date.localeCompare(b.date))
      .map((c) => ({ date: c.date, ...(c.stuck !== undefined ? { stuck: c.stuck } : {}), ...(c.unusual ? { unusual: c.unusual } : {}) })),
    values: {
      primary: usedValues(e, ds, checkins, 'primary'),
      ...(e.protocol.secondary ? { secondary: usedValues(e, ds, checkins, 'secondary') } : {}),
    },
    result: summarize(r),
  }
}

export interface Check { id: 'format' | 'fingerprint' | 'locked-before' | 'reproduces'; pass: boolean; text: string }
export interface CheckReport { ok: boolean; checks: Check[]; file: ResultFile | null; recomputed: ResultSummary | null }

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
function sameTest(a: TestSummary | null, b: TestSummary | null): boolean {
  if (!a || !b) return a === b
  return close(a.estimate, b.estimate) && close(a.p, b.p) && a.n === b.n &&
    (a.pUncorrected === undefined) === (b.pUncorrected === undefined) && (a.pUncorrected === undefined || close(a.pUncorrected, b.pUncorrected!)) &&
    (!a.ci ? !b.ci : !!b.ci && close(a.ci[0], b.ci[0]) && close(a.ci[1], b.ci[1]))
}
export function sameResult(a: ResultSummary, b: ResultSummary): boolean {
  return a.verdict === b.verdict && sameTest(a.primary, b.primary) && sameTest(a.perProtocol, b.perProtocol) &&
    (!a.secondary ? !b.secondary : !!b.secondary && a.secondary.verdict === b.secondary.verdict && sameTest(a.secondary.test, b.secondary.test)) &&
    (!a.exclusion ? !b.exclusion : !!b.exclusion && a.exclusion.excluded === b.exclusion.excluded && a.exclusion.applied === b.exclusion.applied)
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const numMap = (v: unknown): v is Record<string, number> => isObj(v) && Object.entries(v).every(([k, x]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && typeof x === 'number' && Number.isFinite(x))

/** Check a result file. Everything happens in this browser. */
export async function checkResultFile(text: string): Promise<CheckReport> {
  const fail = (t: string): CheckReport => ({ ok: false, checks: [{ id: 'format', pass: false, text: t }], file: null, recomputed: null })
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return fail('This is not a JSON file.') }
  if (!isObj(raw) || raw.format !== RESULT_FORMAT) return fail('This is not a Pulse result file.')
  if (raw.version !== RESULT_VERSION) return fail(`This result file is version ${String(raw.version)}; this page reads version ${RESULT_VERSION}.`)
  const f = raw as unknown as ResultFile
  if (!isObj(f.experiment) || !isObj(f.experiment.protocol) || typeof f.experiment.registeredAt !== 'string' || typeof f.experiment.fingerprint !== 'string' ||
    !Array.isArray(f.checkins) || !isObj(f.values) || !numMap(f.values.primary) || (f.values.secondary !== undefined && !numMap(f.values.secondary)) ||
    !isObj(f.result) || typeof f.analyzedOn !== 'string') return fail('The file is incomplete or damaged.')
  try { assertValidProtocol(f.experiment.protocol) } catch (err) { return fail(`The plan inside the file is not valid: ${err instanceof Error ? err.message : String(err)}.`) }

  const checks: Check[] = [{ id: 'format', pass: true, text: 'A Pulse result file with a valid plan.' }]
  const e = f.experiment
  const fpOk = await verify(e)
  checks.push({ id: 'fingerprint', pass: fpOk, text: fpOk
    ? `The plan matches the fingerprint it was locked with (SHA-256 ${e.fingerprint.slice(0, 12)}…).`
    : 'The plan does not match its fingerprint: it was changed after it was locked.' })
  const before = e.registeredAt.slice(0, 10) < e.protocol.design.startDate
  checks.push({ id: 'locked-before', pass: before, text: before
    ? `It was locked on ${e.registeredAt.slice(0, 10)}, before the first plan day (${e.protocol.design.startDate}).`
    : `It was locked on ${e.registeredAt.slice(0, 10)}, not before the first plan day (${e.protocol.design.startDate}).` })

  const checkins = new Map<string, CheckIn>(f.checkins.filter((c) => isObj(c) && typeof c.date === 'string')
    .map((c) => [c.date, { experimentId: e.id, date: c.date, at: '', ...(typeof c.stuck === 'boolean' ? { stuck: c.stuck } : {}), ...(c.unusual ? { unusual: c.unusual } : {}) }]))
  const r = analyze(e, new Map(Object.entries(f.values.primary)), checkins, f.analyzedOn, f.values.secondary ? new Map(Object.entries(f.values.secondary)) : undefined)
  const recomputed = summarize(r)
  const same = sameResult(f.result, recomputed)
  checks.push({ id: 'reproduces', pass: same, text: same
    ? 'Running the same analysis on the values in the file gives exactly the result the file states.'
    : 'Running the same analysis on the values in the file gives a different result from the one the file states.' })
  return { ok: checks.every((c) => c.pass), checks, file: f, recomputed }
}

export function downloadResultFile(f: ResultFile): string {
  const blob = new Blob([JSON.stringify(f, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `pulse-result-${f.experiment.protocol.habit.id}-${f.experiment.protocol.outcome.id}-${f.experiment.protocol.design.startDate}.json`
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return a.download
}
