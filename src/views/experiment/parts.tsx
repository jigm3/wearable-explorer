import type { ComponentType } from 'react'
import { Clock, Coffee, Glass, Screen, Walk, Bolt } from '../../components/Icons'
import { fmtDate } from '../../lib/series'
import { addDays } from '../../lib/time'
import type { Condition, Design } from '../../experiment/design'
import type { Protocol } from '../../experiment/protocol'
import type { HabitId } from '../../experiment/templates'

export const HABIT_ICON: Record<HabitId, ComponentType<{ size?: number }>> = {
  'caffeine-cutoff': Coffee,
  alcohol: Glass,
  'late-workouts': Bolt,
  'screens-before-bed': Screen,
  'bedtime-consistency': Clock,
  'evening-walk': Walk,
}

export const conditionText = (p: Protocol, c: Condition) => (c === 'A' ? p.habit.change : p.habit.usual)
export const conditionName = (c: Condition) => (c === 'A' ? 'Plan A · the change' : 'Plan B · your usual')

/** A/B marker. Identity is carried by the letter and the fill pattern, never by color alone. */
export function ConditionTag({ c, label = true }: { c: Condition | null; label?: boolean }) {
  return (
    <span className={`cond cond-${c ?? 'unknown'}`}>
      <span className="cond-mark" aria-hidden="true">{c ?? '?'}</span>
      {label && <span>{c ? conditionName(c) : 'Order drawn at lock'}</span>}
    </span>
  )
}

/**
 * The whole plan as a strip of blocks. Washout days are the lighter part at the start of each
 * block. When `hideOrder` is set (before registration) the blocks show "?".
 */
export function PlanStrip({ design, today, hideOrder }: { design: Design; today?: string; hideOrder?: boolean }) {
  const blocks = Array.from({ length: design.pairs * 2 }, (_, b) => {
    const pair = Math.floor(b / 2)
    const c = hideOrder ? null : (design.order[pair]?.[b % 2] as Condition | undefined) ?? null
    const start = addDays(design.startDate, b * design.blockDays)
    return { b, pair, c, start, end: addDays(start, design.blockDays - 1) }
  })
  const end = addDays(design.startDate, design.pairs * 2 * design.blockDays - 1)
  const total = design.pairs * 2 * design.blockDays
  const todayIdx = today ? Math.round((Date.parse(today) - Date.parse(design.startDate)) / 86400000) : -1
  const washPct = (design.washoutDays / design.blockDays) * 100
  return (
    <figure className="plan-strip" aria-label={`Plan: ${design.pairs} pairs of ${design.blockDays}-day blocks from ${fmtDate(design.startDate, { month: 'long', day: 'numeric' })} to ${fmtDate(end, { month: 'long', day: 'numeric', year: 'numeric' })}`}>
      <div className="plan-strip-track">
        {blocks.map((x) => (
          <div key={x.b} className={`plan-block cond-${x.c ?? 'unknown'}${x.b % 2 === 1 ? ' pair-end' : ''}`} title={`Pair ${x.pair + 1}: ${x.c ? conditionName(x.c) : 'order drawn at lock'}, ${fmtDate(x.start)}–${fmtDate(x.end)}`}>
            {design.washoutDays > 0 && <span className="plan-wash" style={{ width: `${washPct}%` }} />}
            <span className="plan-letter" aria-hidden="true">{x.c ?? '?'}</span>
          </div>
        ))}
        {todayIdx >= 0 && todayIdx < total && <span className="plan-today" style={{ left: `${((todayIdx + 0.5) / total) * 100}%` }}><span>Today</span></span>}
      </div>
      <figcaption className="plan-strip-axis">
        <span>{fmtDate(design.startDate, { month: 'short', day: 'numeric' })}</span>
        <span>{design.pairs} pairs · {design.blockDays}-day blocks{design.washoutDays ? ` · first ${design.washoutDays === 1 ? 'day' : `${design.washoutDays} days`} of each block not analyzed` : ''}</span>
        <span>{fmtDate(end, { month: 'short', day: 'numeric' })}</span>
      </figcaption>
      {hideOrder && <p className="plan-strip-note">“?” blocks: a coin flip decides each pair’s order when you lock the plan.</p>}
    </figure>
  )
}
