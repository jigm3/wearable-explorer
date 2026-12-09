import { useMemo, useState } from 'react'
import { computePatterns, MIN_PER_GROUP, MIN_WEEKS, STRENGTH_LABEL, type Finding, type Strength } from '../stats/patterns'
import type { Dataset } from '../model/types'
import { Flask, Info, Sparkle } from '../components/Icons'
import { patternTestHref } from '../experiment/prefill'
import { NotMedical, SyntheticBadge } from './common'
import { href } from '../state/router'
import { linear, niceTicks, useWidth } from '../charts/core'

const DOTS: Record<Strength, number> = { clear: 3, some: 2, weak: 1, none: 0, insufficient: 0 }

function StrengthBadge({ s }: { s: Strength }) {
  return (
    <span className={`strength strength-${s}`}>
      <span className="dots" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} className={i < DOTS[s] ? 'on' : ''} />)}</span>
      {STRENGTH_LABEL[s]}
    </span>
  )
}

/** Effect estimate with its 95 % CI on an axis that always includes zero ("no difference"). */
function CiPlot({ f }: { f: Finding }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const height = 64
  const pad = 16
  const span = Math.max(Math.abs(f.ci[0]), Math.abs(f.ci[1]), Math.abs(f.effect)) * 1.15 || 1
  const lo = f.kind === 'correlation' ? -1 : -span, hi = f.kind === 'correlation' ? 1 : span
  const x = linear(lo, hi, pad, width - pad)
  const ticks = f.kind === 'correlation' ? [-1, -0.5, 0, 0.5, 1] : niceTicks(lo, hi, 4)
  const fmt = (v: number) => (v === 0 ? '0' : f.kind === 'correlation' ? v.toFixed(1) : `${v > 0 ? '+' : ''}${Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(1)}`)
  return (
    <div className="chart-wrap" ref={ref}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height} role="img"
        aria-label={`Estimate ${fmt(f.effect)} ${f.unit}, 95% interval ${fmt(f.ci[0])} to ${fmt(f.ci[1])}. Zero means no ${f.kind === 'correlation' ? 'association' : 'difference'}.`}>
        {ticks.map((t) => <g key={t} className="tick"><line className="gridline" x1={x(t)} x2={x(t)} y1={8} y2={40} /><text x={x(t)} y={58} textAnchor="middle">{fmt(t)}</text></g>)}
        <line x1={x(0)} x2={x(0)} y1={4} y2={44} stroke="var(--text-2)" strokeWidth={1.5} />
        <line x1={x(f.ci[0])} x2={x(f.ci[1])} y1={24} y2={24} stroke="var(--text)" strokeWidth={3} strokeLinecap="round" />
        <line x1={x(f.ci[0])} x2={x(f.ci[0])} y1={17} y2={31} stroke="var(--text)" strokeWidth={2} />
        <line x1={x(f.ci[1])} x2={x(f.ci[1])} y1={17} y2={31} stroke="var(--text)" strokeWidth={2} />
        <circle cx={x(f.effect)} cy={24} r={6.5} fill="var(--surface)" stroke="var(--text)" strokeWidth={2.5} />
      </svg>
    </div>
  )
}

function FindingCard({ f, lateHour }: { f: Finding; lateHour: number }) {
  const test = patternTestHref(f.id, lateHour)
  const fmtE = (v: number) => (f.kind === 'correlation' ? v.toFixed(2) : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(Math.abs(v) >= 10 ? 0 : 1)} ${f.unit}`)
  return (
    <article className="card finding fade-in" aria-labelledby={`f-${f.id}`}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <h2 id={`f-${f.id}`} className="chart-title" style={{ flex: 1, minWidth: 220 }}>{f.question}</h2>
        <StrengthBadge s={f.strength} />
      </div>
      <p className="finding-sentence">{f.sentence}</p>
      <div className="finding-stats">
        <div><span className="lbl">{f.kind === 'correlation' ? 'Correlation (r)' : 'Difference'}</span><span className="num">{fmtE(f.effect)}</span></div>
        <div><span className="lbl">95% interval</span><span className="num">{fmtE(f.ci[0])} to {fmtE(f.ci[1])}</span></div>
        <div><span className="lbl">Compared</span><span className="num">{f.nLabel}</span></div>
        <div><span className="lbl">FDR-adjusted q</span><span className="num">{f.q < 0.001 ? '< 0.001' : f.q.toFixed(3)}</span></div>
      </div>
      {f.kind === 'difference' && f.meanA !== undefined && (
        <p className="faint" style={{ fontSize: 13 }}>{f.labelA}: <span className="mono">{f.meanA.toFixed(1)} {f.unit}</span> · {f.labelB}: <span className="mono">{f.meanB!.toFixed(1)} {f.unit}</span></p>
      )}
      <CiPlot f={f} />
      {test && <a className="btn btn-small test-properly" href={test}><Flask size={15} /> Test this properly</a>}
      <details className="table-toggle"><summary>How this was measured</summary><p className="muted" style={{ marginTop: 6 }}>{f.method} {f.kind === 'difference' ? 'Test: Welch’s t-test (does not assume equal variances); effect size Hedges’ g = ' + f.standardized.toFixed(2) + '.' : 'Test: Pearson correlation with a Fisher-z interval.'} Unadjusted p = {f.p < 0.001 ? f.p.toExponential(1) : f.p.toFixed(3)}.</p></details>
    </article>
  )
}

export function PatternsView({ ds }: { ds: Dataset }) {
  const [lateHour, setLateHour] = useState(20)
  const findings = useMemo(() => computePatterns(ds, { lateHour }), [ds, lateHour])
  const shown = findings.filter((f) => f.strength !== 'insufficient')
  const hidden = findings.filter((f) => f.strength === 'insufficient')
  return (
    <div className="stack fade-in">
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 8 }}><span className="eyebrow">Patterns</span><SyntheticBadge ds={ds} /></div>
          <h1 style={{ marginTop: 8 }}>Patterns in your own data, done honestly</h1>
          <p>Five questions, fixed in advance and tested on your data only. Each shows the size of the effect, how uncertain it is, and how many days it rests on.</p>
        </div>
        <label className="select-label">Late workout means starting at or after
          <select value={lateHour} onChange={(e) => setLateHour(+e.target.value)}>
            {[18, 19, 20, 21, 22].map((h) => <option key={h} value={h}>{h}:00</option>)}
          </select>
        </label>
      </div>
      <div className="note"><Info /><div>
        <strong>Correlation in one person’s data, not cause and effect.</strong> A late workout and a short night might both come from a busy day; these results can’t tell which explains which.
        Because several questions are tested at once, the q-values use the Benjamini–Hochberg false discovery rate correction, and the wording (<em>clear</em>, <em>some evidence</em>, <em>weak hint</em>, <em>no clear pattern</em>) follows the corrected result and the effect size.
        Consecutive days are not fully independent, so these intervals are too narrow and the p-values too small, sometimes by a lot. Questions with fewer than {MIN_PER_GROUP} days per group ({MIN_WEEKS} weeks for the correlation) are not shown.
        {' '}To find out whether a habit actually changes your sleep, <a href={href('trials')}>run a planned experiment</a> instead.
      </div></div>
      {shown.length === 0 && <div className="card"><p className="muted">Not enough data for any question yet. A few months of sleep, resting heart rate and workouts are needed.</p></div>}
      <div className="grid grid-2">{shown.map((f) => <FindingCard key={f.id} f={f} lateHour={lateHour} />)}</div>
      {hidden.length > 0 && (
        <details className="card">
          <summary className="chart-title" style={{ cursor: 'pointer' }}>{hidden.length} question{hidden.length > 1 ? 's' : ''} hidden: not enough data</summary>
          <ul className="muted" style={{ marginTop: 10 }}>{hidden.map((f) => <li key={f.id}><strong>{f.question}</strong> {f.sentence}</li>)}</ul>
        </details>
      )}
      {ds.synthetic && <div className="note"><Sparkle /><div>This is synthetic demo data. The generator deliberately planted four of these patterns, plus one “no effect” (weekend resting heart rate), so you can check that the method finds the real ones and doesn’t invent the null one.</div></div>}
      <NotMedical>These are statistical descriptions of your past data, not advice. Pulse is not a medical device.</NotMedical>
    </div>
  )
}
