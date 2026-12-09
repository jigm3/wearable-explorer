import { useState, type KeyboardEvent } from 'react'
import { linear, zeroTicks, useWidth } from './core'
import type { NightRecord } from '../model/types'
import { STAGES } from './Hypnogram'
import { fmtDate } from '../lib/series'

const M = { top: 10, right: 10, bottom: 26, left: 40 }
const ORDER = ['deep', 'light', 'rem', 'awake'] as const
const MIN: Record<(typeof ORDER)[number], (n: NightRecord) => number> = {
  deep: (n) => n.deepMin, light: (n) => n.lightMin + n.unspecifiedMin, rem: (n) => n.remMin, awake: (n) => n.awakeMin,
}
const color = (s: string) => STAGES.find((x) => x.stage === s)!.color

/** Stage minutes per night as stacked bars (deep at the base). Click or use arrow keys + Enter to open a night's hypnogram. */
export function StageBars({ nights, selected, onSelect }: { nights: NightRecord[]; selected?: string; onSelect: (date: string) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const height = 220
  const iw = width - M.left - M.right, ih = height - M.top - M.bottom
  const maxH = Math.max(8, ...nights.map((n) => (n.asleepMin + n.awakeMin) / 60))
  const ticks = zeroTicks(maxH, 4)
  const y = linear(0, ticks[ticks.length - 1] ?? maxH, M.top + ih, M.top)
  const bw = iw / Math.max(1, nights.length)
  const gap = bw > 6 ? 2 : 1
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      setHover((h) => Math.max(0, Math.min(nights.length - 1, (h ?? nights.length - 1) + (e.key === 'ArrowRight' ? 1 : -1))))
    } else if ((e.key === 'Enter' || e.key === ' ') && hover !== null) { e.preventDefault(); onSelect(nights[hover].date) }
  }
  const h = hover !== null ? nights[hover] : null
  return (
    <div className="chart-wrap" ref={ref}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height} tabIndex={0} onKeyDown={key} onBlur={() => setHover(null)}
        role="img" aria-label={`Sleep stages for ${nights.length} nights. Use arrow keys to move between nights and Enter to open one.`}>
        {ticks.map((t) => (
          <g key={t} className="tick">
            <line className="gridline" x1={M.left} x2={M.left + iw} y1={y(t)} y2={y(t)} />
            <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end">{t}h</text>
          </g>
        ))}
        {nights.map((n, i) => {
          let acc = 0
          const isSel = n.date === selected
          return (
            <g key={n.date} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onClick={() => onSelect(n.date)} style={{ cursor: 'pointer' }}
              >
              <rect x={M.left + i * bw} y={M.top} width={bw} height={ih} fill="transparent" />
              {ORDER.map((s) => {
                const v = MIN[s](n) / 60
                const y0 = y(acc), y1 = y(acc + v)
                acc += v
                return v > 0 ? <rect key={s} x={M.left + i * bw + gap / 2} y={y1 + 1} width={Math.max(1, bw - gap)} height={Math.max(0, y0 - y1 - 1)} rx={Math.min(3, bw / 4)} fill={color(s)} /> : null
              })}
              {(isSel || hover === i) && <rect x={M.left + i * bw + gap / 2 - 1} y={y(acc) - 1} width={Math.max(2, bw - gap + 2)} height={y(0) - y(acc) + 2} fill="none" stroke="var(--text)" strokeWidth={1.5} rx={3} />}
            </g>
          )
        })}
        {[0, Math.floor((nights.length - 1) / 2), nights.length - 1].filter((v, k, a) => nights.length && a.indexOf(v) === k).map((i) => (
          <text key={i} x={M.left + i * bw + bw / 2} y={height - 6} textAnchor={i === 0 ? 'start' : i === nights.length - 1 ? 'end' : 'middle'}>{fmtDate(nights[i].date)}</text>
        ))}
      </svg>
      {h && (
        <div className="tooltip" style={{ left: `${Math.min(84, Math.max(16, ((M.left + hover! * bw + bw / 2) / width) * 100))}%`, top: 4 }}>
          <div className="tt-date">Night ending {fmtDate(h.date, { weekday: 'short', month: 'short', day: 'numeric' })}</div>
          {[...ORDER].reverse().map((s) => (
            <div className="tt-row" key={s}><span className="row" style={{ gap: 6 }}><i className="swatch" style={{ background: color(s) }} />{STAGES.find((x) => x.stage === s)!.label}</span><span className="num">{Math.round(MIN[s](h))} min</span></div>
          ))}
        </div>
      )}
    </div>
  )
}
