// E9: check a Pulse result file in this browser. The file is read with the File API; nothing is
// uploaded.
import { useRef, useState } from 'react'
import { Back, Check, Cross, Info, Upload } from '../../components/Icons'
import { fmtDate } from '../../lib/series'
import { href } from '../../state/router'
import { endDate } from '../../experiment/design'
import { checkResultFile, type CheckReport } from '../../experiment/resultFile'
import { outcomeById } from '../../experiment/templates'
import { VERDICT_TITLE, fmtP, signedAmount } from '../../experiment/words'

export function VerifyView() {
  const input = useRef<HTMLInputElement>(null)
  const [report, setReport] = useState<CheckReport | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const onFile = async (f: File | undefined) => {
    if (!f) return
    setBusy(true); setName(f.name); setReport(null)
    try { setReport(await checkResultFile(await f.text())) } finally { setBusy(false) }
  }
  const file = report?.file ?? null
  const p = file?.experiment.protocol
  const r = report?.recomputed
  const o = p ? outcomeById(p.outcome.id) : null

  return (
    <div className="fade-in narrow verify">
      <a className="back-link" href={href('home')}><Back size={16} /> Experiment</a>
      <div className="page-head" style={{ marginTop: 10 }}>
        <div>
          <span className="eyebrow">Check a result file</span>
          <h1 style={{ marginTop: 8 }}>Was this experiment run as it was planned?</h1>
          <p>Open a Pulse result file (<span className="mono">.json</span>). This page re-checks the plan’s fingerprint and re-runs the analysis on the values inside, in this browser. Nothing is uploaded.</p>
        </div>
      </div>
      <div className="row" style={{ gap: 10 }}>
        <button className="btn btn-primary" onClick={() => input.current?.click()} disabled={busy}><Upload size={16} /> {busy ? 'Checking…' : 'Choose a result file'}</button>
        <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = '' }} />
        {name && <span className="faint mono" style={{ fontSize: 13 }}>{name}</span>}
      </div>

      {report && (
        <section className={`card verify-result ${report.ok ? 'verify-ok' : 'verify-bad'}`} aria-live="polite" aria-labelledby="verify-t" style={{ marginTop: 18 }}>
          <h2 id="verify-t">{report.ok ? 'Everything checks out' : 'Something does not match'}</h2>
          <ul className="verify-checks">
            {report.checks.map((c) => (
              <li key={c.id}>
                <span className={`verify-icon ${c.pass ? 'pass' : 'fail'}`} aria-hidden="true">{c.pass ? <Check size={14} /> : <Cross size={14} />}</span>
                <span><span className="sr-only">{c.pass ? 'Passed: ' : 'Failed: '}</span>{c.text}</span>
              </li>
            ))}
          </ul>
          {p && o && r && (
            <dl className="lock-summary-dl" style={{ marginTop: 14 }}>
              {file.experiment.demo && <div><dt>Data</dt><dd>Synthetic demo</dd></div>}
              <div><dt>Plan A</dt><dd>{p.habit.change}</dd></div>
              <div><dt>Plan B</dt><dd>{p.habit.usual}</dd></div>
              <div><dt>Outcome</dt><dd>{p.outcome.name}{p.secondary ? `; second outcome ${p.secondary.name}` : ''}</dd></div>
              <div><dt>Dates</dt><dd>{fmtDate(p.design.startDate, { month: 'long', day: 'numeric', year: 'numeric' })} to {fmtDate(endDate(p.design), { month: 'long', day: 'numeric', year: 'numeric' })}, {p.design.pairs} pairs of {p.design.blockDays}-day blocks{file.experiment.endedEarlyAt ? ', ended early (exploratory)' : ''}</dd></div>
              <div><dt>Result, recomputed</dt><dd>{VERDICT_TITLE[r.verdict]}{r.primary ? `: ${signedAmount(p, r.primary.estimate)} ${o.unitWord}${r.primary.ci ? ` (95% interval ${signedAmount(p, r.primary.ci[0])} to ${signedAmount(p, r.primary.ci[1])})` : ''}, p = ${fmtP(r.primary.p)}` : ''}</dd></div>
            </dl>
          )}
          <p className="note" style={{ marginTop: 14 }}><Info /><span>These checks show that the plan was not changed after it was locked, that it was locked before the experiment began, and that the stated result follows from the values in the file. They cannot show that the values came from a real wearable, or that the person followed the plan.</span></p>
        </section>
      )}
    </div>
  )
}
