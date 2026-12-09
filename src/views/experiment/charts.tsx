// Charts for the experiment report. Plan A is the accent color with a hatched fill, plan B a
// neutral gray with a plain outline, and every mark is also labeled A/B, so condition is never
// shown by color alone.
import { useState } from 'react'
import { linear, niceDomain, niceTicks, useWidth } from '../../charts/core'
import { fmtDate } from '../../lib/series'
import type { BlockSummary, DayValue, PairSummary } from '../../experiment/analysis'

const fmt = (v: number, d: number) => v.toFixed(d)
const sgn = (v: number, d: number) => { const s = Math.abs(v).toFixed(d); return Number(s) === 0 ? s : `${v > 0 ? '+' : '−'}${s}` }

export function HatchDefs({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="var(--plan-a-soft)" />
        <line x1="0" y1="0" x2="0" y2="6" stroke="var(--plan-a)" strokeOpacity="0.35" strokeWidth="2" />
      </pattern>
    </defs>
  )
}

/** One dot per pair (its A − B difference), the average with its confidence interval, and the ±smallest band. */
export function PairDiffChart({ pairs, estimate, ci, smallest, digits, unit, summary }: {
  pairs: PairSummary[]; estimate: number; ci: [number, number] | null; smallest: number; digits: number; unit: string; summary: string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const rowH = 26
  const rows = pairs.length + 2
  const M = { top: 10, right: 16, bottom: 34, left: 78 }
  const height = M.top + rows * rowH + M.bottom
  const vals = [...pairs.map((p) => p.diff).filter((x): x is number => x !== null), estimate, smallest, -smallest, ...(ci ?? [])]
  const [lo, hi] = niceDomain(vals, 0.06)
  const x = linear(lo, hi, M.left, width - M.right)
  const ticks = niceTicks(lo, hi, Math.max(3, Math.floor((width - M.left - M.right) / 80)))
  const yRow = (i: number) => M.top + (i + 0.5) * rowH
  const avgY = yRow(pairs.length + 1)
  const h = hover !== null ? pairs[hover] : null
  return (
    <div className="chart-wrap" ref={ref}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height} role="img" aria-label={summary}>
        <rect x={x(-smallest)} y={M.top} width={Math.max(0, x(smallest) - x(-smallest))} height={rows * rowH} fill="var(--surface-2)" />
        {ticks.map((t) => (
          <g key={t} className="tick">
            <line className="gridline" x1={x(t)} x2={x(t)} y1={M.top} y2={M.top + rows * rowH} />
            <text x={x(t)} y={height - 16} textAnchor="middle">{sgn(t, Math.abs(t) < 10 && t % 1 ? 1 : 0)}</text>
          </g>
        ))}
        <text className="axis-label" x={(M.left + width - M.right) / 2} y={height - 2} textAnchor="middle">Plan A minus plan B ({unit})</text>
        <line x1={x(0)} x2={x(0)} y1={M.top} y2={M.top + rows * rowH} stroke="var(--axis)" strokeWidth={1.5} />
        {pairs.map((p, i) => (
          <g key={p.pair} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <rect x={0} y={yRow(i) - rowH / 2} width={width} height={rowH} fill="transparent" />
            <text x={M.left - 10} y={yRow(i)} dy="0.32em" textAnchor="end">Pair {p.pair + 1}</text>
            {p.diff !== null
              ? <circle cx={x(p.diff)} cy={yRow(i)} r={hover === i ? 6 : 5} fill="var(--plan-a)" stroke="var(--surface)" strokeWidth={2} />
              : <text x={x(0) + 8} y={yRow(i)} dy="0.32em" style={{ fill: 'var(--text-3)' }}>missing data</text>}
          </g>
        ))}
        <line x1={M.left - 70} x2={width - M.right} y1={avgY - rowH / 2 - 1} y2={avgY - rowH / 2 - 1} className="gridline" />
        <text x={M.left - 10} y={avgY} dy="0.32em" textAnchor="end" style={{ fill: 'var(--text)', fontWeight: 600 }}>Average</text>
        {ci && <line x1={x(ci[0])} x2={x(ci[1])} y1={avgY} y2={avgY} stroke="var(--text)" strokeWidth={2.5} strokeLinecap="round" />}
        {ci && [ci[0], ci[1]].map((c, k) => <line key={k} x1={x(c)} x2={x(c)} y1={avgY - 6} y2={avgY + 6} stroke="var(--text)" strokeWidth={2} />)}
        <rect x={x(estimate) - 6} y={avgY - 6} width={12} height={12} transform={`rotate(45 ${x(estimate)} ${avgY})`} fill="var(--text)" stroke="var(--surface)" strokeWidth={2} />
      </svg>
      {h && h.diff !== null && (
        <div className="tooltip" style={{ left: `${Math.min(86, Math.max(14, (x(h.diff) / width) * 100))}%`, top: yRow(hover!) - 6 }}>
          <div className="tt-date">Pair {h.pair + 1} · order {h.order[0]} then {h.order[1]}</div>
          <div className="tt-row"><span>Plan A block</span><span className="num">{fmt(h.a!, digits)} {unit}</span></div>
          <div className="tt-row"><span>Plan B block</span><span className="num">{fmt(h.b!, digits)} {unit}</span></div>
          <div className="tt-row"><span>Difference</span><span className="num">{sgn(h.diff, digits)} {unit}</span></div>
        </div>
      )}
    </div>
  )
}

/** Every day's measurement over the experiment, with block backgrounds and block means. */
export function TimelineChart({ days, blocks, digits, unit, summary, height = 240 }: {
  days: DayValue[]; blocks: BlockSummary[]; digits: number; unit: string; summary: string; height?: number
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const M = { top: 22, right: 12, bottom: 26, left: 44 }
  const vals = days.map((d) => d.value).filter((v): v is number => v !== null)
  const [lo, hi] = niceDomain(vals, 0.08)
  const n = days.length
  const x = linear(0, n, M.left, width - M.right)
  const y = linear(lo, hi, height - M.bottom, M.top)
  const ticks = niceTicks(lo, hi, 4)
  const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((width - M.left - M.right) / 70))))
  const h = hover !== null ? days[hover] : null
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.floor(((e.clientX - r.left) / r.width) * n)
    setHover(i >= 0 && i < n ? i : null)
  }
  return (
    <div className="chart-wrap" ref={ref}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height} role="img" aria-label={summary}>
        <HatchDefs id="hatch-tl" />
        {blocks.map((b) => {
          const i0 = days.findIndex((d) => d.block === b.block)
          const len = days.filter((d) => d.block === b.block).length
          return (
            <g key={b.block}>
              <rect x={x(i0)} y={M.top} width={x(i0 + len) - x(i0)} height={height - M.top - M.bottom} fill={b.condition === 'A' ? 'url(#hatch-tl)' : 'transparent'} />
              {len > 0 && x(i0 + len) - x(i0) > 12 && <text x={(x(i0) + x(i0 + len)) / 2} y={M.top - 8} textAnchor="middle" style={{ fill: b.condition === 'A' ? 'var(--plan-a)' : 'var(--text-3)', fontWeight: 600 }}>{b.condition}</text>}
            </g>
          )
        })}
        {ticks.map((t) => (
          <g key={t} className="tick">
            <line className="gridline" x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} />
            <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end">{fmt(t, Math.abs(hi - lo) < 10 ? 1 : 0)}</text>
          </g>
        ))}
        {days.map((d, i) => (i % step === 0 ? <text key={d.date} x={x(i + 0.5)} y={height - 8} textAnchor="middle">{fmtDate(d.date)}</text> : null))}
        {days.map((d, i) => d.value === null ? null : (
          <circle key={d.date} cx={x(i + 0.5)} cy={y(d.value)} r={hover === i ? 4.5 : 3}
            fill={d.washout ? 'var(--surface)' : d.condition === 'A' ? 'var(--plan-a)' : 'var(--plan-b)'}
            stroke={d.condition === 'A' ? 'var(--plan-a)' : 'var(--plan-b)'} strokeWidth={1.5} />
        ))}
        {blocks.map((b) => {
          if (b.mean === null) return null
          const i0 = days.findIndex((d) => d.block === b.block)
          const len = days.filter((d) => d.block === b.block).length
          const wash = days.filter((d) => d.block === b.block && d.washout).length
          return <line key={b.block} x1={x(i0 + wash) + 2} x2={x(i0 + len) - 2} y1={y(b.mean)} y2={y(b.mean)} stroke={b.condition === 'A' ? 'var(--plan-a)' : 'var(--text-2)'} strokeWidth={2.5} strokeLinecap="round" />
        })}
        <rect x={M.left} y={M.top} width={width - M.left - M.right} height={height - M.top - M.bottom} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
      {h && (
        <div className="tooltip" style={{ left: `${Math.min(86, Math.max(14, (x(hover! + 0.5) / width) * 100))}%`, top: h.value !== null ? y(h.value) - 4 : M.top + 20 }}>
          <div className="tt-date">{fmtDate(h.date, { weekday: 'short', month: 'short', day: 'numeric' })} · plan {h.condition}{h.washout ? ' · washout' : ''}</div>
          <div className="tt-row"><span>Next morning</span><span className="num">{h.value === null ? 'no data' : `${fmt(h.value, digits)} ${unit}`}</span></div>
          <div className="tt-row"><span>Check-in</span><span>{h.stuck === null ? 'none' : h.stuck ? 'stuck to it' : 'did not'}</span></div>
        </div>
      )}
    </div>
  )
}

/** Histogram of the average difference under every equally likely order, with the observed value marked. */
export function NullHistogram({ values, observed, digits, unit, summary }: { values: number[]; observed: number; digits: number; unit: string; summary: string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const height = 190
  const M = { top: 26, right: 12, bottom: 34, left: 12 }
  const ext = Math.max(Math.abs(observed), ...values.map(Math.abs)) * 1.05 || 1
  const bins = 31
  const bw = (2 * ext) / bins
  const counts = new Array(bins).fill(0)
  for (const v of values) counts[Math.min(bins - 1, Math.max(0, Math.floor((v + ext) / bw)))]++
  const max = Math.max(...counts, 1)
  const x = linear(-ext, ext, M.left, width - M.right)
  const y = linear(0, max, height - M.bottom, M.top)
  const ticks = niceTicks(-ext, ext, Math.max(3, Math.floor(width / 110)))
  const extreme = (v: number) => Math.abs(v) >= Math.abs(observed) - 1e-9
  return (
    <div className="chart-wrap" ref={ref}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height} role="img" aria-label={summary}>
        {counts.map((c, i) => {
          const x0 = x(-ext + i * bw), x1 = x(-ext + (i + 1) * bw)
          const mid = -ext + (i + 0.5) * bw
          return c ? <rect key={i} x={x0 + 1} y={y(c)} width={Math.max(1, x1 - x0 - 2)} height={y(0) - y(c)} rx={2} fill={extreme(mid) ? 'var(--plan-a)' : 'var(--plan-b)'} fillOpacity={extreme(mid) ? 0.9 : 0.45} /> : null
        })}
        <line className="axisline" x1={M.left} x2={width - M.right} y1={y(0)} y2={y(0)} />
        {ticks.map((t) => <text key={t} x={x(t)} y={height - 18} textAnchor="middle">{sgn(t, Math.abs(ext) < 5 ? 1 : 0)}</text>)}
        <text className="axis-label" x={width / 2} y={height - 2} textAnchor="middle">Average difference if the A/B labels had been flipped ({unit})</text>
        <line x1={x(observed)} x2={x(observed)} y1={M.top - 6} y2={y(0)} stroke="var(--text)" strokeWidth={2} />
        <text x={x(observed)} y={M.top - 12} textAnchor={observed > ext * 0.6 ? 'end' : observed < -ext * 0.6 ? 'start' : 'middle'} style={{ fill: 'var(--text)', fontWeight: 600 }}>Yours: {sgn(observed, digits)} {unit}</text>
      </svg>
    </div>
  )
}

export interface ForestRow { label: string; sub: string; estimate: number; ci: [number, number] | null; weight: number }

/** E3: each run's average difference with its interval, and the combined estimate as a diamond. */
export function ForestChart({ rows, combined, smallest, digits, unit, summary }: {
  rows: ForestRow[]; combined: { estimate: number; ci: [number, number] | null }; smallest: number; digits: number; unit: string; summary: string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const rowH = 34
  const n = rows.length + 1
  const M = { top: 10, right: 16, bottom: 34, left: 92 }
  const height = M.top + n * rowH + M.bottom
  const vals = [...rows.flatMap((r) => [r.estimate, ...(r.ci ?? [])]), combined.estimate, ...(combined.ci ?? []), smallest, -smallest]
  const [lo, hi] = niceDomain(vals, 0.06)
  const x = linear(lo, hi, M.left, width - M.right)
  const ticks = niceTicks(lo, hi, Math.max(3, Math.floor((width - M.left - M.right) / 80)))
  const yRow = (i: number) => M.top + (i + 0.5) * rowH
  const cy = yRow(rows.length)
  const h = hover !== null ? rows[hover] : null
  return (
    <div className="chart-wrap" ref={ref}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height} role="img" aria-label={summary}>
        <rect x={x(-smallest)} y={M.top} width={Math.max(0, x(smallest) - x(-smallest))} height={n * rowH} fill="var(--surface-2)" />
        {ticks.map((t) => (
          <g key={t} className="tick">
            <line className="gridline" x1={x(t)} x2={x(t)} y1={M.top} y2={M.top + n * rowH} />
            <text x={x(t)} y={height - 16} textAnchor="middle">{sgn(t, Math.abs(t) < 10 && t % 1 ? 1 : 0)}</text>
          </g>
        ))}
        <text className="axis-label" x={(M.left + width - M.right) / 2} y={height - 2} textAnchor="middle">Plan A minus plan B ({unit})</text>
        <line x1={x(0)} x2={x(0)} y1={M.top} y2={M.top + n * rowH} stroke="var(--axis)" strokeWidth={1.5} />
        {rows.map((r, i) => (
          <g key={r.label} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <rect x={0} y={yRow(i) - rowH / 2} width={width} height={rowH} fill="transparent" />
            <text x={M.left - 10} y={yRow(i)} dy="0.32em" textAnchor="end">{r.label}</text>
            {r.ci && <line x1={x(r.ci[0])} x2={x(r.ci[1])} y1={yRow(i)} y2={yRow(i)} stroke="var(--plan-a)" strokeWidth={2} strokeLinecap="round" />}
            <circle cx={x(r.estimate)} cy={yRow(i)} r={hover === i ? 4 + 4 * Math.sqrt(r.weight) + 1 : 4 + 4 * Math.sqrt(r.weight)} fill="var(--plan-a)" stroke="var(--surface)" strokeWidth={2} />
          </g>
        ))}
        <line x1={M.left - 84} x2={width - M.right} y1={cy - rowH / 2} y2={cy - rowH / 2} className="gridline" />
        <text x={M.left - 10} y={cy} dy="0.32em" textAnchor="end" style={{ fill: 'var(--text)', fontWeight: 600 }}>Combined</text>
        {combined.ci
          ? <polygon points={`${x(combined.ci[0])},${cy} ${x(combined.estimate)},${cy - 8} ${x(combined.ci[1])},${cy} ${x(combined.estimate)},${cy + 8}`} fill="var(--text)" stroke="var(--surface)" strokeWidth={1.5} />
          : <rect x={x(combined.estimate) - 6} y={cy - 6} width={12} height={12} transform={`rotate(45 ${x(combined.estimate)} ${cy})`} fill="var(--text)" />}
      </svg>
      {h && (
        <div className="tooltip" style={{ left: `${Math.min(86, Math.max(14, (x(h.estimate) / width) * 100))}%`, top: yRow(hover!) - 6 }}>
          <div className="tt-date">{h.label} · {h.sub}</div>
          <div className="tt-row"><span>Average A − B</span><span className="num">{sgn(h.estimate, digits)} {unit}</span></div>
          {h.ci && <div className="tt-row"><span>95% interval</span><span className="num">{sgn(h.ci[0], digits)} to {sgn(h.ci[1], digits)}</span></div>}
          <div className="tt-row"><span>Weight</span><span className="num">{Math.round(h.weight * 100)}%</span></div>
        </div>
      )}
    </div>
  )
}
