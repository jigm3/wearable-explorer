import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { bandPath, dateTicks, linear, linePath, niceDomain, niceTicks, useWidth } from './core'
import { fmtDate, type Num } from '../lib/series'

export interface Series {
  key: string
  label: string
  values: Num[]
  color: string
  kind: 'dots' | 'line' | 'dashed'
  /** Format for the tooltip. */
  fmt?: (v: number) => string
}

interface Props {
  dates: string[]
  series: Series[]
  band?: { lo: Num[]; hi: Num[]; color: string; label: string }
  height?: number
  yFormat?: (v: number) => string
  /** One-sentence screen-reader summary. */
  summary: string
  zero?: boolean
  yInvert?: boolean
}

const M = { top: 12, right: 14, bottom: 26, left: 44 }

/** A daily time-series chart: raw values as dots, rolling baselines as lines, a personal band, a hover/keyboard crosshair. */
export function TimeChart({ dates, series, band, height = 240, yFormat = (v) => String(Math.round(v)), summary, zero, yInvert }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const n = dates.length
  const iw = width - M.left - M.right, ih = height - M.top - M.bottom
  const { x, y, ticksY, xs } = useMemo(() => {
    const all: number[] = []
    for (const s of series) for (const v of s.values) if (v !== null) all.push(v)
    if (band) for (const arr of [band.lo, band.hi]) for (const v of arr) if (v !== null) all.push(v)
    const [lo, hi] = niceDomain(all, 0.06, zero)
    const x = linear(0, Math.max(1, n - 1), M.left, M.left + iw)
    const y = yInvert ? linear(lo, hi, M.top, M.top + ih) : linear(lo, hi, M.top + ih, M.top)
    return { x, y, ticksY: niceTicks(lo, hi, Math.max(3, Math.floor(ih / 48))), xs: dates.map((_, i) => x(i)) }
  }, [series, band, n, iw, ih, zero, yInvert, dates])
  const ticksX = dateTicks(dates, iw)
  const dotR = n > 240 ? 1.6 : n > 90 ? 2.2 : 3

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * width
    const i = Math.round(x.invert(px))
    setHover(i >= 0 && i < n ? i : null)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      setHover((h) => Math.max(0, Math.min(n - 1, (h ?? n - 1) + (e.key === 'ArrowRight' ? 1 : -1))))
    } else if (e.key === 'Home') setHover(0)
    else if (e.key === 'End') setHover(n - 1)
    else if (e.key === 'Escape') setHover(null)
  }

  return (
    <div className="chart-wrap" ref={ref}>
      <svg
        viewBox={`0 0 ${width} ${height}`} height={height} role="img" aria-label={summary} tabIndex={0}
        onPointerMove={pick} onPointerLeave={() => setHover(null)} onKeyDown={key} onBlur={() => setHover(null)}
      >
        <title>{summary}</title>
        {ticksY.map((t) => (
          <g key={t} className="tick">
            <line className="gridline" x1={M.left} x2={M.left + iw} y1={y(t)} y2={y(t)} />
            <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end">{yFormat(t)}</text>
          </g>
        ))}
        {ticksX.map((t) => (
          <text key={t.i} x={x(t.i)} y={height - 6} textAnchor="middle">{t.label}</text>
        ))}
        <line className="axisline" x1={M.left} x2={M.left + iw} y1={M.top + ih} y2={M.top + ih} />
        {band && <path d={bandPath(xs, band.lo.map((v) => (v === null ? null : y(v))), band.hi.map((v) => (v === null ? null : y(v))))} fill={band.color} opacity={0.16} className="anim-path" />}
        {series.map((s) => s.kind === 'dots' ? (
          <g key={s.key} fill={s.color} opacity={0.55}>
            {s.values.map((v, i) => v === null ? null : <circle key={i} cx={xs[i]} cy={y(v)} r={dotR} />)}
          </g>
        ) : (
          <path key={s.key} className="series-line anim-path" stroke={s.color} strokeDasharray={s.kind === 'dashed' ? '5 4' : undefined}
            style={{ d: `path('${linePath(xs, s.values.map((v) => (v === null ? null : y(v)))) || 'M0,0'}')` } as React.CSSProperties} />
        ))}
        {hover !== null && (
          <g pointerEvents="none">
            <line x1={xs[hover]} x2={xs[hover]} y1={M.top} y2={M.top + ih} stroke="var(--text-3)" strokeDasharray="3 3" />
            {series.map((s) => s.values[hover] === null ? null : (
              <circle key={s.key} cx={xs[hover]} cy={y(s.values[hover] as number)} r={4.5} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="tooltip" role="status" style={{ left: `${Math.min(86, Math.max(14, (xs[hover] / width) * 100))}%`, top: M.top + 4 }}>
          <div className="tt-date">{fmtDate(dates[hover], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</div>
          {series.map((s) => (
            <div className="tt-row" key={s.key}>
              <span className="row" style={{ gap: 6 }}><i className="swatch" style={{ background: s.color }} />{s.label}</span>
              <span className="num">{s.values[hover] === null ? '–' : (s.fmt ?? yFormat)(s.values[hover] as number)}</span>
            </div>
          ))}
          {band && band.lo[hover] !== null && (
            <div className="tt-row"><span className="faint">{band.label}</span><span className="num">{yFormat(band.lo[hover] as number)}–{yFormat(band.hi[hover] as number)}</span></div>
          )}
        </div>
      )}
    </div>
  )
}
