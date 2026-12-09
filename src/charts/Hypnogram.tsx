import { useState } from 'react'
import { linear, useWidth } from './core'
import type { NightRecord, SleepStage } from '../model/types'
import { formatHour } from '../lib/time'

export const STAGES: { stage: SleepStage; label: string; color: string }[] = [
  { stage: 'awake', label: 'Awake', color: 'var(--stage-awake)' },
  { stage: 'rem', label: 'REM', color: 'var(--stage-rem)' },
  { stage: 'light', label: 'Core / light', color: 'var(--stage-light)' },
  { stage: 'deep', label: 'Deep', color: 'var(--stage-deep)' },
]
const ROW: Record<SleepStage, number> = { awake: 0, rem: 1, light: 2, deep: 3, unspecified: 2 }
const M = { top: 8, right: 12, bottom: 26, left: 92 }

/** One night as a hypnogram: stage on the vertical axis (so stage never depends on color alone), clock time across. */
export function Hypnogram({ night }: { night: NightRecord }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const height = 200
  const iw = width - M.left - M.right, rowH = (height - M.top - M.bottom) / 4
  const total = (night.inBedEnd - night.inBedStart) / 60000
  const x = linear(0, total, M.left, M.left + iw)
  const startLocalH = night.onsetLocalH - (night.sleepOnset - night.inBedStart) / 3600000
  const hourTicks: number[] = []
  for (let h = Math.ceil(startLocalH); h <= startLocalH + total / 60; h++) hourTicks.push(h)
  const tickStep = iw < 360 ? 2 : 1
  let path = ''
  night.segments.forEach((s, i) => {
    const yy = M.top + ROW[s.stage] * rowH + rowH / 2
    path += `${i ? 'L' : 'M'}${x(s.start).toFixed(1)},${yy.toFixed(1)}L${x(s.start + s.dur).toFixed(1)},${yy.toFixed(1)}`
  })
  const seg = hover !== null ? night.segments[hover] : null
  return (
    <div className="chart-wrap" ref={ref}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height} role="img" aria-label={`Hypnogram for the night ending ${night.date}: ${Math.round(night.deepMin)} min deep, ${Math.round(night.remMin)} min REM, ${Math.round(night.lightMin)} min core, ${Math.round(night.awakeMin)} min awake.`}>
        {STAGES.map((s, r) => (
          <g key={s.stage}>
            <rect x={M.left} y={M.top + r * rowH + 1} width={iw} height={rowH - 2} rx={6} fill="var(--surface-2)" />
            <text x={M.left - 10} y={M.top + r * rowH + rowH / 2} dy="0.32em" textAnchor="end" style={{ fill: 'var(--text-2)', fontSize: 12 }}>{s.label}</text>
          </g>
        ))}
        {hourTicks.filter((h) => h % tickStep === 0).map((h) => (
          <text key={h} x={x((h - startLocalH) * 60)} y={height - 6} textAnchor="middle">{formatHour(h)}</text>
        ))}
        <path d={path} fill="none" stroke="var(--text-3)" strokeWidth={1} opacity={0.6} />
        {night.segments.map((s, i) => (
          <rect key={i} x={x(s.start)} y={M.top + ROW[s.stage] * rowH + rowH * 0.2} width={Math.max(1.5, x(s.start + s.dur) - x(s.start) - 1)} height={rowH * 0.6} rx={3}
            fill={STAGES[ROW[s.stage]].color} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />
        ))}
      </svg>
      {seg && (
        <div className="tooltip" style={{ left: `${Math.min(86, Math.max(14, (x(seg.start + seg.dur / 2) / width) * 100))}%`, top: M.top + ROW[seg.stage] * rowH }}>
          <div className="tt-date">{formatHour(startLocalH + seg.start / 60)} – {formatHour(startLocalH + (seg.start + seg.dur) / 60)}</div>
          <div className="tt-row"><span>{STAGES[ROW[seg.stage]].label}</span><span className="num">{Math.round(seg.dur)} min</span></div>
        </div>
      )}
    </div>
  )
}
