import { useEffect, useMemo, useState } from 'react'
import { Back, Check, Download, Info, Lock, Printer, Flask } from '../../components/Icons'
import { LegendDot } from '../../charts/ChartCard'
import { fmtDate } from '../../lib/series'
import { addDays } from '../../lib/time'
import type { Dataset } from '../../model/types'
import { href, routeParam } from '../../state/router'
import type { ExperimentsState } from '../../state/useExperiments'
import { analyze, nullDistribution, type AnalysisResult } from '../../experiment/analysis'
import { endDate } from '../../experiment/design'
import { lastPlanDay, localToday, phaseOf, resultsOpenOn, resultsUnlocked, verify, type CheckIn, type Experiment, type Protocol } from '../../experiment/protocol'
import { habitById, inSentence, outcomeById } from '../../experiment/templates'
import { VERDICT_TITLE, evidenceStrength, amount, caveats, describeAnalysis, fmtP, oneIn, signedAmount, verdictText } from '../../experiment/words'
import { downloadReportPng } from '../../experiment/reportImage'
import { DoctorNote } from './Home'
import { ForestChart, NullHistogram, PairDiffChart, TimelineChart } from './charts'
import { combineAnalyzed, siblingRuns, type CombinedRuns } from '../../experiment/combine'
import { ConditionTag } from './parts'
import { buildResultFile, downloadResultFile } from '../../experiment/resultFile'

export function EvidenceMeter({ level, label }: { level: number; label: string }) {
  return (
    <div className="meter" role="img" aria-label={`Strength of evidence: ${label}`}>
      {[1, 2, 3].map((k) => <span key={k} className={k <= level ? 'on' : ''} />)}
      <span className="meter-label">{label}</span>
    </div>
  )
}

function Sealed({ e, ds, onEndEarly }: { e: Experiment; ds: Dataset | null; onEndEarly: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const opens = resultsOpenOn(e)
  const last = lastPlanDay(e)
  const long = { weekday: 'long', month: 'long', day: 'numeric' } as const
  const kind = ds?.kind ?? null
  return (
    <section className="card sealed" aria-labelledby="sealed-t">
      <Lock size={28} />
      <h2 id="sealed-t">Results are sealed until {fmtDate(opens, long)}</h2>
      <p className="muted">Looking at the comparison while the experiment runs makes it tempting to stop when the numbers look good, which turns noise into “findings”. The plan’s fixed length protects the answer.</p>
      <div className="reimport" aria-labelledby="reimport-t">
        <h3 id="reimport-t">How to see your results</h3>
        <p className="muted" style={{ fontSize: 14 }}>
          The last plan day is {fmtDate(last, long)}. Its measurement is the night after, so from {fmtDate(opens, long)}, once your {kind === 'whoop' ? 'WHOOP' : 'watch'} has synced that night, follow these steps.
          {ds?.stats.lastDate && <> Your current import runs to {fmtDate(ds.stats.lastDate, { month: 'long', day: 'numeric' })}.</>}
        </p>
        <ol className="reimport-steps">
          {kind !== 'whoop' && <>
            <li>On your iPhone, open the <strong>Health</strong> app, tap your profile picture, then <strong>Export All Health Data</strong> and <strong>Export</strong>. It can take a few minutes.</li>
            <li>Save or AirDrop <span className="mono">export.zip</span> to the device where you use Pulse.</li>
          </>}
          {kind === 'whoop' && <>
            <li>In the WHOOP app, request a data export (<strong>More → App Settings → Data Export</strong>) and download the CSV files from the email.</li>
          </>}
          <li>In Pulse, choose <a href={href('import')}>Import a newer export</a> and pick the {kind === 'whoop' ? 'CSV files' : <span className="mono">export.zip</span>}. The new data replaces the old; your plan and check-ins stay.</li>
          <li>Come back to <strong>Results</strong>. The answer appears straight away.</li>
        </ol>
      </div>
      {!confirming
        ? <button className="btn btn-small" onClick={() => setConfirming(true)}>End early and see results</button>
        : (
          <div className="note" role="alert" style={{ marginTop: 12, textAlign: 'left' }}>
            <Info />
            <div>
              <strong>End the experiment now?</strong> The results will be labeled exploratory, and there is no way to undo it.
              <div className="row" style={{ gap: 8, marginTop: 10 }}>
                <button className="btn btn-small btn-danger" onClick={onEndEarly}>End early</button>
                <button className="btn btn-small" onClick={() => setConfirming(false)}>Keep going</button>
              </div>
            </div>
          </div>
        )}
    </section>
  )
}

/** E2: what the plan's "not a normal day" rule did, and the answer keeping every day. */
function ExclusionCard({ p, r }: { p: Protocol; r: AnalysisResult }) {
  const x = r.exclusion!
  const o = outcomeById(p.outcome.id)!
  const pct = (v: number) => `${Math.round(v * 100)}%`
  const all = r.allDays
  return (
    <section className="card" aria-labelledby="excl-t" style={{ marginBottom: 16 }}>
      <h2 id="excl-t">Days that were not normal</h2>
      <p className="muted" style={{ fontSize: 14, marginTop: 6 }}>
        You marked {x.marked} day{x.marked === 1 ? '' : 's'} as not a normal day. Your plan, locked before the start, leaves out each marked day and the day after, as long as that is no more than {pct(x.maxShare)} of measured days.
      </p>
      {x.applied
        ? <>
            <ul className="mini-stats">
              <li><span className="num">{x.excluded}</span> measured day{x.excluded === 1 ? '' : 's'} left out ({pct(x.share)})</li>
              <li><ConditionTag c="A" label={false} /> Plan A: <span className="num">{x.byCondition.A}</span> · <ConditionTag c="B" label={false} /> Plan B: <span className="num">{x.byCondition.B}</span></li>
            </ul>
            <p className="muted" style={{ fontSize: 13.5, marginTop: 10 }}>
              {all && all.ci
                ? <>Keeping every day instead, the difference is {signedAmount(p, all.estimate)} {o.unitWord} (95% interval {signedAmount(p, all.ci[0])} to {signedAmount(p, all.ci[1])}, p = {fmtP(all.p)}, {all.n} pairs). The main answer above uses the rule you locked in.</>
                : x.excluded === 0
                  ? <>None of the marked days fell on a measured day, so nothing changed.</>
                  : <>Too few pairs to compute the answer keeping every day.</>}
            </p>
            {x.imbalanced && <p className="note" style={{ marginTop: 10 }}><Info /><span>Many more days were left out on one plan than the other. If the habit itself caused those days, leaving them out hides its effect. Compare the two answers.</span></p>}
          </>
        : <p className="muted" style={{ fontSize: 13.5, marginTop: 10 }}>That would have left out {pct(x.share)} of measured days, more than the {pct(x.maxShare)} your plan allows, so every day was kept, as locked.</p>}
    </section>
  )
}

/** E4: the declared second outcome. It is reported, never used for the verdict. */
function SecondaryCard({ p, r }: { p: Protocol; r: AnalysisResult }) {
  const s = r.secondary!
  const o = outcomeById(s.outcome.id)!
  const t = s.test
  const sp: Protocol = { ...p, outcome: s.outcome }
  return (
    <section className="card" aria-labelledby="sec-t">
      <span className="eyebrow">Second outcome, declared before the start</span>
      <h2 id="sec-t" style={{ marginTop: 6 }}>{s.outcome.name}: {VERDICT_TITLE[s.verdict].toLowerCase()}</h2>
      {t && t.ci
        ? <>
            <ul className="mini-stats">
              <li>Average A − B: <span className="num">{signedAmount(sp, t.estimate)} {o.unitWord}</span></li>
              <li>95% interval: <span className="num">{signedAmount(sp, t.ci[0])} to {signedAmount(sp, t.ci[1])}</span></li>
              <li>p-value, corrected for 2 outcomes: <span className="num">{fmtP(t.p)}</span>{t.pUncorrected !== undefined && <> (before: <span className="num">{fmtP(t.pUncorrected)}</span>)</>}</li>
              <li>Pairs: <span className="num">{t.n}</span></li>
            </ul>
            <p className="muted" style={{ fontSize: 13.5, marginTop: 10 }}>Judged against the {amount(sp, s.outcome.smallestChange)} you set for it. This does not change the answer above: {inSentence(p.outcome.name)} alone decides it, as the plan said.</p>
          </>
        : <p className="muted" style={{ fontSize: 14, marginTop: 6 }}>Not enough {inSentence(s.outcome.name)} data during the experiment to report it. As planned, the main answer still counts it as one of two outcomes checked.</p>}
    </section>
  )
}

/** E3: every finished run of the same question, combined. */
function CombinedCard({ p, c }: { p: Protocol; c: CombinedRuns }) {
  const o = outcomeById(p.outcome.id)!
  const t = c.combined
  const het = t.heterogeneity
  const runLabel = (i: number) => `Run ${i + 1}`
  const dates = (x: CombinedRuns['used'][number]) => `${fmtDate(x.e.protocol.design.startDate, { month: 'short', year: 'numeric' })} – ${fmtDate(endDate(x.e.protocol.design), { month: 'short', year: 'numeric' })}`
  return (
    <section className="card chart-card" aria-labelledby="comb-t">
      <span className="eyebrow">All runs of this question</span>
      <h2 id="comb-t" className="chart-title" style={{ marginTop: 6 }}>Combined over {c.used.length} runs: {VERDICT_TITLE[c.verdict].toLowerCase()}</h2>
      <p className="chart-sub">
        {t.ci
          ? <>Across {t.n} pairs in {c.used.length} runs, {inSentence(p.outcome.name)} was {signedAmount(p, t.estimate)} {o.unitWord} after plan A days on average (95% interval {signedAmount(p, t.ci[0])} to {signedAmount(p, t.ci[1])}, p = {fmtP(t.p)}).</>
          : <>Across {t.n} pairs in {c.used.length} runs, the average difference was {signedAmount(p, t.estimate)} {o.unitWord} (p = {fmtP(t.p)}).</>}
        {' '}Each run counts in proportion to how precise it was (inverse-variance weighting); the p-value re-flips every pair’s coin in every run at once.
      </p>
      <ForestChart
        rows={c.used.map((x, i) => ({ label: runLabel(i), sub: dates(x), estimate: x.r.primary!.estimate, ci: x.r.primary!.ci, weight: t.runs[i].weight }))}
        combined={{ estimate: t.estimate, ci: t.ci }} smallest={p.outcome.smallestChange} digits={o.digits} unit={o.unit}
        summary={`Runs: ${c.used.map((x, i) => `${runLabel(i)} ${signedAmount(p, x.r.primary!.estimate)} ${o.unit}`).join(', ')}. Combined ${signedAmount(p, t.estimate)} ${o.unit}${t.ci ? `, 95% interval ${signedAmount(p, t.ci[0])} to ${signedAmount(p, t.ci[1])}` : ''}.`} />
      {het?.disagree
        ? <p className="note" style={{ marginTop: 10 }}><Info /><span><strong>The runs disagree</strong> by more than chance would usually explain ({c.used.map((x, i) => `${runLabel(i).toLowerCase()} ${signedAmount(p, x.r.primary!.estimate)}`).join(', ')} {o.unitWord}). Something may have changed between them (season, routine, how the habit was done), so the combined number may not describe any one period well. Read each run on its own too.</span></p>
        : <p className="muted" style={{ fontSize: 13.5, marginTop: 10 }}>{het?.opposite ? 'The runs point in different directions, but by no more than chance would usually explain.' : 'The runs agree within what chance would usually explain.'} Each run’s own report still shows the answer its plan locked in.</p>}
      <details className="table-toggle">
        <summary>Show the runs as a table</summary>
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th scope="col">Run</th><th scope="col">Dates</th><th className="n" scope="col">A − B ({o.unit})</th><th className="n" scope="col">95% interval</th><th className="n" scope="col">Pairs</th><th className="n" scope="col">Weight</th></tr></thead>
            <tbody>
              {c.used.map((x, i) => {
                const pr = x.r.primary!
                return <tr key={x.e.id}><td><a href={href('results', x.e.id)}>{runLabel(i)}</a></td><td>{dates(x)}</td><td className="n">{signedAmount(p, pr.estimate)}</td><td className="n">{pr.ci ? `${signedAmount(p, pr.ci[0])} to ${signedAmount(p, pr.ci[1])}` : '–'}</td><td className="n">{pr.n}</td><td className="n">{Math.round(t.runs[i].weight * 100)}%</td></tr>
              })}
              <tr><th scope="row">Combined</th><td /><td className="n">{signedAmount(p, t.estimate)}</td><td className="n">{t.ci ? `${signedAmount(p, t.ci[0])} to ${signedAmount(p, t.ci[1])}` : '–'}</td><td className="n">{t.n}</td><td className="n">100%</td></tr>
            </tbody>
          </table>
        </div>
      </details>
      {c.skipped.length > 0 && <p className="faint" style={{ fontSize: 13, marginTop: 8 }}>Not included: {c.skipped.map((x) => `${fmtDate(x.e.protocol.design.startDate, { month: 'short', year: 'numeric' })} (${x.reason})`).join('; ')}.</p>}
    </section>
  )
}

// E9: an opt-in, on-device export of the locked plan, check-ins, the values used and the result.
function ResultFileSave({ e, ds, checkins }: { e: Experiment; ds: Dataset; checkins: Map<string, CheckIn> }) {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState('')
  const save = () => {
    try {
      const name = downloadResultFile(buildResultFile(e, ds, checkins, localToday()))
      setStatus(`Saved ${name}.`)
    } catch { setStatus('Could not save the file.') }
  }
  return (
    <section className="card result-file" aria-labelledby="rf-t">
      <h2 id="rf-t" className="chart-title">A result file anyone can check</h2>
      <p className="muted" style={{ fontSize: 14, marginTop: 4 }}>Save the locked plan, your check-ins, the daily values the analysis used and the result as one <span className="mono">.json</span> file. Someone you send it to can open it on the <a href={href('verify')}>check a result file</a> page, which re-computes the fingerprint and the analysis in their browser.</p>
      {!open
        ? <button className="btn btn-small" style={{ marginTop: 12 }} onClick={() => setOpen(true)}><Download size={15} /> Save a verifiable result file…</button>
        : (
          <div style={{ marginTop: 12 }}>
            <p className="note"><Info /><span>This file contains health data: {inSentence(e.protocol.outcome.name)}{e.protocol.secondary ? ` and ${inSentence(e.protocol.secondary.name)}` : ''} for each plan day, and the days you marked as unusual. It is made on this device and not uploaded anywhere. Share it only with people you choose.</span></p>
            <div className="row" style={{ gap: 8, marginTop: 10 }}>
              <button className="btn btn-small btn-primary" onClick={save}><Download size={15} /> Save result file</button>
              <button className="btn btn-small" onClick={() => { setOpen(false); setStatus('') }}>Cancel</button>
              <span className="faint" role="status" style={{ fontSize: 13 }}>{status}</span>
            </div>
          </div>
        )}
    </section>
  )
}

function Report({ e, r, ds, combined, checkins }: { e: Experiment; r: AnalysisResult; ds: Dataset; combined: CombinedRuns | null; checkins: Map<string, CheckIn> }) {
  const p = e.protocol
  const o = outcomeById(p.outcome.id)!
  const t = r.primary
  const [verified, setVerified] = useState<boolean | null>(null)
  const [status, setStatus] = useState('')
  useEffect(() => { let on = true; void verify(e).then((v) => { if (on) setVerified(v) }); return () => { on = false } }, [e])
  const nullDist = useMemo(() => (t ? nullDistribution(t.diffs, p.analysis.exactUpTo, 4000) : []), [t, p.analysis.exactUpTo])
  const { level: strength, label: strengthLabel } = evidenceStrength(r)
  const unit = o.unit
  const oLow = inSentence(p.outcome.name)
  const pp = r.perProtocol
  const daysA = r.days.filter((d) => d.condition === 'A' && !d.washout && d.value !== null).length
  const daysB = r.days.filter((d) => d.condition === 'B' && !d.washout && d.value !== null).length
  const text = verdictText(p, r)
  const cav = caveats(p, r)

  const exportPng = async () => {
    const name = await downloadReportPng(e, r, document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
    setStatus(name ? `Saved ${name} to your downloads.` : 'Your browser could not create the image.')
  }

  return (
    <>
      <section className={`card verdict verdict-${r.verdict}`} aria-labelledby="verdict-t">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <span className="eyebrow">The answer{r.exploratory ? ' (exploratory)' : ''}</span>
            <h2 id="verdict-t" className="verdict-title">{VERDICT_TITLE[r.verdict]}</h2>
          </div>
          <EvidenceMeter level={strength} label={strengthLabel} />
        </div>
        <p className="verdict-text">{text}</p>
        {t && t.ci && (
          <dl className="verdict-stats">
            <div><dt>Average difference, A − B</dt><dd className="num">{signedAmount(p, t.estimate)} <span>{o.unitWord}</span></dd></div>
            <div><dt>95% confidence interval</dt><dd className="num">{signedAmount(p, t.ci[0])} to {signedAmount(p, t.ci[1])}</dd></div>
            <div><dt>{t.pUncorrected !== undefined ? 'p-value, corrected for 2 outcomes' : 'Randomization p-value'}</dt><dd className="num">{fmtP(t.p)}{t.pUncorrected !== undefined && <span> (before: {fmtP(t.pUncorrected)})</span>}</dd></div>
            <div><dt>Pairs compared</dt><dd className="num">{t.n} <span>of {p.design.pairs}</span></dd></div>
          </dl>
        )}
        {cav.length > 0 && (
          <ul className="caveats">{cav.map((c) => <li key={c}>{c}</li>)}</ul>
        )}
        <div className="row" style={{ gap: 8, marginTop: 14 }}>
          <button className="btn btn-small" onClick={() => { void exportPng() }}><Download size={15} /> Save report as PNG</button>
          <button className="btn btn-small" onClick={() => window.print()}><Printer size={15} /> Print</button>
          {!r.exploratory && <a className="btn btn-small" href={`#/new?again=${encodeURIComponent(e.id)}`}><Flask size={15} /> Run it again</a>}
          <span className="faint" role="status" style={{ fontSize: 13 }}>{status}</span>
        </div>
      </section>

      {t && (
        <section className="card chart-card">
          <h2 className="chart-title">
            {t.ci ? `Pair by pair, ${r.pairs.filter((x) => x.diff !== null && x.diff > 0).length} of ${t.n} pairs had a ${o.id === 'sleep' ? 'longer' : 'higher'} ${oLow} on plan A` : 'Pair by pair'}
          </h2>
          <p className="chart-sub">Each dot is one pair: its plan A block’s average minus its plan B block’s average. The shaded band is ±{amount(p, p.outcome.smallestChange)}, the smallest change you said would matter; the bar and diamond show the average and its 95% interval.</p>
          <PairDiffChart pairs={r.pairs} estimate={t.estimate} ci={t.ci} smallest={p.outcome.smallestChange} digits={o.digits} unit={unit}
            summary={`Pair differences: ${r.pairs.map((x) => `pair ${x.pair + 1} ${x.diff === null ? 'missing' : signedAmount(p, x.diff)}`).join(', ')}. Average ${signedAmount(p, t.estimate)} ${unit}${t.ci ? `, 95% interval ${signedAmount(p, t.ci[0])} to ${signedAmount(p, t.ci[1])}` : ''}.`} />
          <details className="table-toggle">
            <summary>Show the numbers as a table</summary>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th scope="col">Pair</th><th scope="col">Order</th><th className="n" scope="col">Plan A ({unit})</th><th className="n" scope="col">Plan B ({unit})</th><th className="n" scope="col">A − B</th></tr></thead>
                <tbody>{r.pairs.map((x) => <tr key={x.pair}><td>{x.pair + 1}</td><td>{x.order}</td><td className="n">{x.a?.toFixed(o.digits) ?? '–'}</td><td className="n">{x.b?.toFixed(o.digits) ?? '–'}</td><td className="n">{x.diff === null ? 'missing' : signedAmount(p, x.diff)}</td></tr>)}</tbody>
              </table>
            </div>
          </details>
        </section>
      )}

      <section className="card chart-card">
        <h2 className="chart-title">Day by day, {oLow} the morning after each plan day</h2>
        <p className="chart-sub">Hatched blocks were plan A, plain blocks plan B. Hollow dots are washout days (not analyzed); lines show each block’s average. {daysA} plan A and {daysB} plan B days were analyzed.</p>
        <div className="legend">
          <LegendDot color="var(--plan-a)" label="Plan A day" />
          <LegendDot color="var(--plan-b)" label="Plan B day" />
          <span><i className="swatch" style={{ border: '1.5px solid var(--text-3)', borderRadius: 99, width: 8, height: 8 }} />Washout day</span>
        </div>
        <TimelineChart days={r.days} blocks={r.blocks} digits={o.digits} unit={unit}
          summary={`Daily ${oLow} over ${r.days.length} days, in ${r.blocks.length} blocks alternating plan A and plan B.`} />
      </section>

      {t && nullDist.length > 0 && (
        <section className="card chart-card">
          <h2 className="chart-title">{(t.pUncorrected ?? t.p) < 0.05 ? 'Few of the equally likely orders give a gap as large as yours' : 'Many of the equally likely orders give a gap as large as yours'}</h2>
          <p className="chart-sub">
            Before the experiment, a coin flip set the order of each pair. If the habit did nothing, any other set of flips was just as likely, and would only have swapped labels.
            The bars show the average difference under {t.exact ? `all ${t.patterns.toLocaleString('en-US')}` : `${nullDist.length.toLocaleString('en-US')} sampled`} possible orders; the darker ones are at least as far from zero as yours ({oneIn(t.pUncorrected ?? t.p)}).{t.pUncorrected !== undefined ? ' This is before the correction for checking a second outcome.' : ''}
          </p>
          <NullHistogram values={nullDist} observed={t.estimate} digits={o.digits} unit={unit} summary={`Randomization distribution. The observed average difference ${signedAmount(p, t.estimate)} ${unit} is as extreme as ${((t.pUncorrected ?? t.p) * 100).toFixed(1)}% of the possible orders.`} />
        </section>
      )}

      {r.secondary && <SecondaryCard p={p} r={r} />}

      {combined && <CombinedCard p={p} c={combined} />}

      {r.exclusion && <ExclusionCard p={p} r={r} />}

      <div className="grid grid-2 results-grid">
        <section className="card">
          <h2>Sticking to the plan</h2>
          <p className="big-figure num">{Math.round(r.adherence.rate * 100)}%</p>
          <p className="muted" style={{ fontSize: 14 }}>of {r.adherence.planned} plan days checked in as “stuck to it” ({r.adherence.answered} answered).</p>
          <ul className="mini-stats">
            <li><ConditionTag c="A" label={false} /> Plan A: <span className="num">{Math.round(r.adherence.byCondition.A.rate * 100)}%</span> of {r.adherence.byCondition.A.planned} days</li>
            <li><ConditionTag c="B" label={false} /> Plan B: <span className="num">{Math.round(r.adherence.byCondition.B.rate * 100)}%</span> of {r.adherence.byCondition.B.planned} days</li>
          </ul>
          <p className="muted" style={{ fontSize: 13.5, marginTop: 10 }}>
            {pp && pp.ci
              ? <>Using only the days you stuck to the plan, the difference is {signedAmount(p, pp.estimate)} {o.unitWord} (95% interval {signedAmount(p, pp.ci[0])} to {signedAmount(p, pp.ci[1])}, p = {fmtP(pp.p)}, {pp.n} pairs). This is a secondary check; the main answer counts every planned day.</>
              : <>Too few checked-in days for the secondary analysis that uses only days you stuck to the plan.</>}
          </p>
        </section>
        <section className="card">
          <h2>Why blocks, not single days</h2>
          {r.autocorrelation
            ? <p className="muted" style={{ fontSize: 14, marginTop: 6 }}>
                {r.autocorrelation.rho >= 0.1
                  ? <>Within blocks, one day’s {oLow} tended to resemble the next (lag-1 autocorrelation <span className="num">{r.autocorrelation.rho.toFixed(2)}</span>), so {r.autocorrelation.days} measured days carry roughly the information of <span className="num">{r.autocorrelation.effectiveDays}</span> independent ones.</>
                  : <>Within blocks, one day’s {oLow} said little about the next (lag-1 autocorrelation <span className="num">{r.autocorrelation.rho.toFixed(2)}</span>) in this experiment.</>}
                {' '}Pulse compares block averages and randomizes whole blocks, which keeps the p-value honest whatever the autocorrelation.
              </p>
            : <p className="muted" style={{ fontSize: 14, marginTop: 6 }}>Not enough measured days to estimate day-to-day autocorrelation.</p>}
          {r.naive && (
            <p className="muted" style={{ fontSize: 13.5, marginTop: 10 }}>
              For contrast, treating every day as an independent sample would give p = {fmtP(r.naive.p)}. That shortcut ignores autocorrelation and can be overconfident; <a href={href('trials')}>see the validation</a>.
            </p>
          )}
        </section>
      </div>

      <section className="card prereg" aria-labelledby="prereg-t">
        <h2 id="prereg-t"><Lock size={17} /> Pre-registration</h2>
        <p className="muted" style={{ fontSize: 14, marginTop: 4 }}>
          Locked on <strong>{new Date(e.registeredAt).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' })}</strong>, before the first plan day ({fmtDate(p.design.startDate, { month: 'long', day: 'numeric' })}).
        </p>
        <p className="fingerprint">
          <span className="mono">SHA-256 {e.fingerprint.slice(0, 16)}…{e.fingerprint.slice(-8)}</span>
          {verified === true && <span className="chip chip-ok"><Check size={12} /> Protocol unchanged since locking</span>}
          {verified === false && <span className="chip chip-warn">Protocol does not match its fingerprint</span>}
        </p>
        <dl className="lock-summary-dl">
          <div><dt>Plan A</dt><dd>{p.habit.change}</dd></div>
          <div><dt>Plan B</dt><dd>{p.habit.usual}</dd></div>
          <div><dt>Outcome</dt><dd>{p.outcome.name}, {p.outcome.measure === 'overnight' ? 'the night after, averaged over the readings taken between falling asleep and waking (a night with too few uses the daily value)' : 'the morning after'}; smallest change that matters {amount(p, p.outcome.smallestChange)}</dd></div>
          <div><dt>Design</dt><dd>{p.design.pairs} pairs of {p.design.blockDays}-day blocks, {p.design.washoutDays} washout day{p.design.washoutDays === 1 ? '' : 's'}, orders {p.design.order.join(' ')} (seed {p.design.seed})</dd></div>
          <div><dt>Planned power</dt><dd>{Math.round(p.estimate.power * 100)}% to detect {amount(p, p.outcome.smallestChange)}, from a baseline SD of {p.baseline.sd.toFixed(o.digits)} {unit} and autocorrelation {p.baseline.rho.toFixed(2)}</dd></div>
          {p.secondary && <div><dt>Second outcome</dt><dd>{p.secondary.name}{p.secondary.measure === 'overnight' ? ', measured while asleep' : ''}; smallest change that matters {p.secondary.smallestChange} {outcomeById(p.secondary.id)?.unitWord ?? p.secondary.unit}</dd></div>}
          <div><dt>Analysis</dt><dd>{describeAnalysis(p.analysis, oLow, p.design.pairs, p.secondary ? inSentence(p.secondary.name) : undefined)}</dd></div>
        </dl>
        <p className="faint" style={{ fontSize: 12.5, marginTop: 8 }}>Data: {ds.label}{ds.synthetic ? ' (synthetic)' : ''}, measurements to {r.coverage.lastMeasured ? fmtDate(addDays(r.coverage.lastMeasured, p.analysis.outcomeLagDays), { month: 'long', day: 'numeric', year: 'numeric' }) : '–'}. {r.coverage.measuredDays} of {r.coverage.analyzedDays} analyzed plan days have a measurement.{p.outcome.measure === 'overnight' && <> {r.coverage.fallbackDays === 0 ? 'Every one came from readings taken while asleep.' : `${r.coverage.fallbackDays} of them used the daily value because the night had too few readings while asleep.`}</>}</p>
      </section>
      <ResultFileSave e={e} ds={ds} checkins={checkins} />
      <DoctorNote />
    </>
  )
}

export function ResultsView({ ds, ex }: { ds: Dataset | null; ex: ExperimentsState }) {
  const id = routeParam()
  const e = id ? ex.all.find((x) => x.id === id) ?? null : ex.current
  const [checkins, setCheckins] = useState<Map<string, CheckIn> | null>(null)
  const today = localToday()
  useEffect(() => {
    let on = true
    if (e && e.id !== ex.current?.id) void ex.checkinsFor(e.id).then((m) => { if (on) setCheckins(m) })
    return () => { on = false }
  }, [e, ex.current, ex.checkinsFor])
  const cs = e && e.id === ex.current?.id ? ex.checkins : checkins
  const unlocked = e ? resultsUnlocked(e, today) : false
  const r = useMemo(() => (e && ds && cs && unlocked ? analyze(e, ds, cs, today) : null), [e, ds, cs, unlocked, today])
  const [combined, setCombined] = useState<CombinedRuns | null>(null)
  useEffect(() => {
    let on = true
    setCombined(null)
    if (!e || !ds || !r || e.endedEarlyAt) return
    const sibs = siblingRuns(e, ex.all, today)
    if (sibs.length < 2 || !sibs.some((x) => x.id === e.id)) return
    void Promise.all(sibs.map(async (x) => ({ e: x, r: x.id === e.id ? r : analyze(x, ds, x.id === ex.current?.id ? ex.checkins : await ex.checkinsFor(x.id), today) })))
      .then((items) => { if (on) setCombined(combineAnalyzed(items, { smallest: e.protocol.outcome.smallestChange, alpha: e.protocol.analysis.alpha, hintBelow: e.protocol.analysis.hintBelow })) })
    return () => { on = false }
  }, [e, ds, r, ex.all, ex.current, ex.checkins, ex.checkinsFor, today])

  if (!e) {
    return (
      <div className="fade-in narrow">
        <a className="back-link" href={href('home')}><Back size={16} /> Experiment</a>
        <h1 style={{ marginTop: 12 }}>No experiment to report on</h1>
        <a className="btn btn-primary" style={{ marginTop: 20 }} href={href('new')}>Plan an experiment</a>
      </div>
    )
  }
  const p = e.protocol
  const habit = habitById(p.habit.id)!
  const phase = phaseOf(e, today)
  return (
    <div className="fade-in stack results">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <a className="back-link" href={href('home')}><Back size={16} /> Experiment</a>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <span className="eyebrow">Results report</span>
            {e.demo && <span className="chip chip-synthetic">Synthetic demo</span>}
            {e.endedEarlyAt && <span className="chip">Ended early · exploratory</span>}
          </div>
          <h1 style={{ marginTop: 8 }}>Does “{p.habit.change.toLowerCase()}” change your {inSentence(p.outcome.name)}?</h1>
          <p>{habit.name} experiment, {fmtDate(p.design.startDate, { month: 'long', day: 'numeric' })} to {fmtDate(endDate(p.design), { month: 'long', day: 'numeric', year: 'numeric' })}: plan A ({p.habit.change.toLowerCase()}) against plan B ({p.habit.usual.toLowerCase()}), in {p.design.pairs * 2} randomized blocks.</p>
        </div>
      </div>
      {!unlocked && phase !== 'complete' && <Sealed e={e} ds={ds} onEndEarly={() => { void ex.endEarly() }} />}
      {unlocked && !ds && <p className="note"><Info /><span>Import your data to see the results: the analysis reads the measurements from your latest export.</span></p>}
      {unlocked && ds && r && cs && <Report e={e} r={r} ds={ds} combined={combined} checkins={cs} />}
    </div>
  )
}
