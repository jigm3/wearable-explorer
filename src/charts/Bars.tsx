import { useState } from 'react'
import { linear, zeroTicks, useWidth } from './core'

/** `partial` bars are drawn faded and say so in the tooltip (e.g. a week cut off by the range). */
export interface Bar { key: string; label: string; value: number; tip?: string; partial?: boolean }

/** Simple vertical bars (one series, one color) with a hover tooltip and a baseline-anchored rounded top. */
export function Bars({ bars, color, height = 200, yFormat = (v) => String(Math.round(v)), summary, refLine }: {
  bars: Bar[]; color: string; height?: number; yFormat?: (v: number) => string; summary: string; refLine?: { value: number; label: string }
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const M = { top: 12, right: 10, bottom: 26, left: 44 }
  const iw = width - M.left - M.right, ih = height - M.top - M.bottom
  const max = Math.max(1, ...bars.map((b) => b.value), refLine?.value ?? 0)
  const ticks = zeroTicks(max, 4)
  const y = linear(0, ticks[ticks.length - 1] ?? max, M.top + ih, M.top)
  const bw = iw / Math.max(1, bars.length)
  const gap = Math.min(8, bw * 0.25)
  const labelEvery = Math.max(1, Math.ceil(bars.length / Math.max(2, Math.floor(iw / 64))))
  const h = hover !== null ? bars[hover] : null
  return (
    <div className="chart-wrap" ref={ref}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height} role="img" aria-label={summary}>
        {ticks.map((t) => (
          <g key={t} className="tick">
            <line className="gridline" x1={M.left} x2={M.left + iw} y1={y(t)} y2={y(t)} />
            <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end">{yFormat(t)}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          const x0 = M.left + i * bw + gap / 2, w = Math.max(1, bw - gap)
          const top = y(b.value), r = Math.min(4, w / 2, (y(0) - top) / 2)
          return (
            <g key={b.key} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <rect x={M.left + i * bw} y={M.top} width={bw} height={ih} fill="transparent" />
              {b.value > 0 && <path d={`M${x0},${y(0)}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x0 + w - r}Q${x0 + w},${top} ${x0 + w},${top + r}V${y(0)}Z`} fill={color} fillOpacity={b.partial ? 0.22 : 1} stroke={b.partial ? color : 'none'} strokeWidth={1.5} strokeDasharray={b.partial ? '4 3' : undefined} opacity={hover === null || hover === i ? 1 : 0.6} />}
              {i % labelEvery === 0 && <text x={x0 + w / 2} y={height - 6} textAnchor="middle">{b.label}</text>}
            </g>
          )
        })}
        {refLine && (
          <g pointerEvents="none">
            <line x1={M.left} x2={M.left + iw} y1={y(refLine.value)} y2={y(refLine.value)} stroke="var(--text-2)" strokeDasharray="5 4" />
            <text x={M.left + iw} y={y(refLine.value) - 6} textAnchor="end" style={{ fill: 'var(--text-2)' }}>{refLine.label}</text>
          </g>
        )}
        <line className="axisline" x1={M.left} x2={M.left + iw} y1={y(0)} y2={y(0)} />
      </svg>
      {h && (
        <div className="tooltip" style={{ left: `${Math.min(86, Math.max(14, ((M.left + hover! * bw + bw / 2) / width) * 100))}%`, top: y(h.value) }}>
          <div className="tt-date">{h.tip ?? h.label}</div>
          <div className="tt-row"><span>Value</span><span className="num">{yFormat(h.value)}</span></div>
          {h.partial && <div className="tt-row"><span>Partial week, not in the average</span></div>}
        </div>
      )}
    </div>
  )
}
