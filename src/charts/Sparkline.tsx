import { linear, linePath } from './core'
import type { Num } from '../lib/series'

/** Tiny trend line for metric cards (last 30 days). Decorative: the card text carries the numbers. */
export function Sparkline({ values, color, width = 120, height = 34 }: { values: Num[]; color: string; width?: number; height?: number }) {
  const v = values.filter((x): x is number => x !== null)
  if (v.length < 2) return <svg width={width} height={height} aria-hidden="true" />
  const lo = Math.min(...v), hi = Math.max(...v)
  const x = linear(0, values.length - 1, 2, width - 4)
  const y = linear(lo, hi === lo ? lo + 1 : hi, height - 4, 4)
  const xs = values.map((_, i) => x(i))
  const ys = values.map((val) => (val === null ? null : y(val)))
  let last = values.length - 1
  while (last > 0 && values[last] === null) last--
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" style={{ overflow: 'visible' }}>
      <path d={linePath(xs, ys)} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {ys[last] !== null && <circle cx={xs[last]} cy={ys[last] as number} r={3.5} fill={color} stroke="var(--surface)" strokeWidth={2} />}
    </svg>
  )
}
