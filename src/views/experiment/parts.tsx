import { useMemo, useState, type ComponentType } from 'react'
import { Bolt, Calendar, Clock, Coffee, Download, Glass, Screen, Walk } from '../../components/Icons'
import { REMINDER_TIMES, downloadPlanIcs, type ReminderTime } from '../../experiment/calendar'
import { outcomeCommitments } from '../../experiment/commitment'
import { durationWords, MAX_PAIRS } from '../../experiment/design'
import type { Dataset } from '../../model/types'
import { fmtDate } from '../../lib/series'
import { addDays } from '../../lib/time'
import type { Condition, Design } from '../../experiment/design'
import type { Experiment, Protocol } from '../../experiment/protocol'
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

/** E6: download the plan as a calendar file, with a daily check-in reminder at the chosen time. */
export function CalendarExport({ e }: { e: Experiment }) {
  const [time, setTime] = useState<ReminderTime>('21:00')
  const [status, setStatus] = useState('')
  return (
    <section className="card calendar-export" aria-labelledby="ics-t">
      <h2 id="ics-t" className="chart-title"><Calendar size={16} /> Reminders in your own calendar</h2>
      <p className="muted" style={{ fontSize: 14, marginTop: 4 }}>
        A calendar file with one all-day event per block (“Plan A: {e.protocol.habit.change}”) and a daily check-in reminder. It is made on this device and your calendar app delivers the reminders; Pulse never sees them. If your calendar syncs online, the plan’s wording goes with it (no health data).
      </p>
      <div className="row" style={{ gap: 10, marginTop: 10, alignItems: 'flex-end' }}>
        <label className="field">
          <span>Check-in reminder at</span>
          <select value={time} onChange={(ev) => setTime(ev.target.value as ReminderTime)}>
            {REMINDER_TIMES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <button className="btn btn-small" onClick={() => setStatus(`Saved ${downloadPlanIcs(e, time)} to your downloads. Open it to add the events.`)}><Download size={15} /> Add to calendar (.ics)</button>
      </div>
      <p className="faint" role="status" style={{ fontSize: 13, marginTop: 8 }}>{status}</p>
    </section>
  )
}

/** E7: how long each outcome would take with this person's data, before any choice is made. */
export function TimeCommitment({ ds, compact }: { ds: Dataset; compact?: boolean }) {
  const rows = useMemo(() => outcomeCommitments(ds), [ds])
  if (rows.length === 0) return null
  return (
    <section className={`card commitment${compact ? ' compact' : ''}`} aria-labelledby="commit-t">
      <h2 id="commit-t" className="chart-title"><Clock size={16} /> How long it would take, with your data</h2>
      <ul className="commitment-list">
        {rows.map((r) => (
          <li key={r.id}>
            <span className="commitment-name">{r.name}</span>
            <span className="commitment-time">
              {r.days === null
                ? 'not enough recent data'
                : r.underpowered
                  ? <>more than {durationWords(MAX_PAIRS * 14).replace('about ', '')}</>
                  : <>{durationWords(r.days)}</>}
            </span>
            {r.days !== null && <span className="commitment-sub">to detect a {r.delta} {r.unitWord} change{r.underpowered ? (r.alternative ? `; a ${r.alternative.delta} ${r.unitWord} change would take ${durationWords(r.alternative.days)}` : ' (even the longest plan would likely miss it)') : ''}</span>}
          </li>
        ))}
      </ul>
      <p className="faint" style={{ fontSize: 12.5, marginTop: 8 }}>Estimated from how much each measure varied over your last 120 days, with one-week blocks and an 80% chance of a clear answer if the change is real. You can pick a bigger change to detect, which shortens the plan.</p>
    </section>
  )
}
