import { useState } from 'react'
import { useWidth } from './core'
import { addDays, weekday } from '../lib/time'
import { fmtDate } from '../lib/series'

const LEVELS = [0, 1, 30, 60, 90] // minute thresholds for the 5 steps
const OPACITY = [0, 0.3, 0.55, 0.8, 1]

/** Calendar heatmap of daily training minutes: one column per week (Mon at top), one hue light→dark. */
export function Heatmap({ from, to, values }: { from: string; to: string; values: Map<string, number> }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<{ date: string; x: number; y: number } | null>(null)
  const start = addDays(from, -((weekday(from) + 6) % 7))
  const weeks: string[][] = []
  for (let d = start; d <= to; d = addDays(d, 7)) weeks.push([...Array(7)].map((_, k) => addDays(d, k)))
  const left = 30, top = 18
  const cell = Math.max(6, Math.min(30, Math.floor((width - left) / Math.max(1, weeks.length)) - 2))
  const pitch = cell + 2
  const height = top + 7 * pitch + 4
  const level = (v: number) => LEVELS.reduce((acc, t, i) => (v >= t ? i : acc), 0)
  const v = hover ? values.get(hover.date) ?? 0 : 0
  return (
    <div className="chart-wrap" ref={ref}>
      <svg viewBox={`0 0 ${Math.max(width, left + weeks.length * pitch)} ${height}`} height={height} role="img"
        aria-label={`Training calendar from ${from} to ${to}: ${[...values.values()].filter((x) => x > 0).length} days with a workout.`}>
        {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((l, k) => l && <text key={k} x={0} y={top + k * pitch + cell / 2} dy="0.32em">{l}</text>)}
        {weeks.map((w, c) => (
          <g key={w[0]}>
            {w[0].slice(8) <= '07' && <text x={left + c * pitch} y={10}>{fmtDate(w[0], { month: 'short' })}</text>}
            {w.map((d, r) => {
              if (d < from || d > to) return null
              const val = values.get(d) ?? 0
              const lv = level(val)
              return (
                <rect key={d} x={left + c * pitch} y={top + r * pitch} width={cell} height={cell} rx={Math.min(4, cell / 3)}
                  fill={lv === 0 ? 'var(--surface-2)' : 'var(--training)'} fillOpacity={lv === 0 ? 1 : OPACITY[lv]}
                  stroke={hover?.date === d ? 'var(--text)' : 'none'} strokeWidth={1.5}
                  onPointerEnter={() => setHover({ date: d, x: left + c * pitch + cell / 2, y: top + r * pitch })} onPointerLeave={() => setHover(null)} />
              )
            })}
          </g>
        ))}
      </svg>
      <div className="legend heatmap-legend" aria-hidden="true">
        {OPACITY.map((o, i) => (
          <span key={i}><i className="swatch" style={{ background: i ? 'var(--training)' : 'var(--surface-2)', opacity: i ? o : 1, width: 12, height: 12, border: i ? undefined : '1px solid var(--border)' }} />{['No workout', '1–29 min', '30–59 min', '60–89 min', '90+ min'][i]}</span>
        ))}
      </div>
      {hover && (
        <div className="tooltip" style={{ left: `${Math.min(86, Math.max(14, (hover.x / Math.max(width, 1)) * 100))}%`, top: hover.y }}>
          <div className="tt-date">{fmtDate(hover.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</div>
          <div className="tt-row"><span>Workout time</span><span className="num">{Math.round(v)} min</span></div>
        </div>
      )}
    </div>
  )
}
