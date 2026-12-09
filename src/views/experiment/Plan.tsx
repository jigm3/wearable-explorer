import { useState } from 'react'
import { Back, Check, Cross, Lock } from '../../components/Icons'
import { fmtDate } from '../../lib/series'
import { addDays, weekday } from '../../lib/time'
import { href } from '../../state/router'
import type { ExperimentsState } from '../../state/useExperiments'
import { endDate, planFor, schedule } from '../../experiment/design'
import { UNUSUAL_LABEL, localToday } from '../../experiment/protocol'
import { CheckInButtons, UnusualDay } from './Home'
import { CalendarExport, ConditionTag, conditionText } from './parts'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function PlanView({ ex }: { ex: ExperimentsState }) {
  const e = ex.current
  const today = localToday()
  const [selected, setSelected] = useState<string | null>(null)
  if (!e) {
    return (
      <div className="fade-in narrow">
        <a className="back-link" href={href('home')}><Back size={16} /> Experiment</a>
        <h1 style={{ marginTop: 12 }}>No experiment yet</h1>
        <p className="muted" style={{ marginTop: 8 }}>Plan one first; its calendar appears here.</p>
        <a className="btn btn-primary" style={{ marginTop: 20 }} href={href('new')}>Plan an experiment</a>
      </div>
    )
  }
  const p = e.protocol
  const d = p.design
  const days = schedule(d)
  const first = addDays(d.startDate, -((weekday(d.startDate) + 6) % 7))
  const last = endDate(d)
  const lastCell = addDays(last, (7 - ((weekday(last) + 6) % 7) - 1))
  const cells: string[] = []
  for (let x = first; x <= lastCell; x = addDays(x, 1)) cells.push(x)
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
  const sel = selected ?? (today >= d.startDate && today <= last ? today : null)
  const selPlan = sel ? planFor(d, sel) : null
  const counts = { A: 0, B: 0, yes: 0, no: 0, unusual: 0 }
  for (const x of days) {
    counts[x.condition]++
    const c = ex.checkins.get(x.date)
    if (c?.stuck != null) counts[c.stuck ? 'yes' : 'no']++
    if (c?.unusual) counts.unusual++
  }
  return (
    <div className="fade-in">
      <a className="back-link" href={href('home')}><Back size={16} /> Experiment</a>
      <div className="page-head" style={{ marginTop: 10 }}>
        <div>
          <div className="row" style={{ gap: 8 }}>
            <span className="eyebrow">Daily plan</span>
            {e.demo && <span className="chip chip-synthetic">Synthetic demo</span>}
          </div>
          <h1 style={{ marginTop: 8 }}>{fmtDate(d.startDate, { month: 'long', day: 'numeric' })} to {fmtDate(last, { month: 'long', day: 'numeric', year: 'numeric' })}</h1>
          <p>{counts.A} days on plan A and {counts.B} on plan B, in {d.pairs * 2} blocks. Select a day to see its plan or change its check-in. Check-ins are saved only in this browser.</p>
        </div>
      </div>
      <div className="legend-row" aria-hidden="true">
        <ConditionTag c="A" /><span className="legend-text">{p.habit.change}</span>
        <ConditionTag c="B" /><span className="legend-text">{p.habit.usual}</span>
        <span className="cal-legend-wash">Washout day (not analyzed)</span>
        <span className="cal-legend-check"><Check size={13} /> stuck to it</span>
        <span className="cal-legend-check"><Cross size={13} /> did not</span>
        {(p.analysis.exclusion || counts.unusual > 0) && <span className="cal-legend-unusual">not a normal day</span>}
      </div>
      <div className="calendar-wrap card">
        <table className="calendar">
          <caption className="sr-only">Experiment calendar, one row per week</caption>
          <thead><tr>{WEEKDAYS.map((w) => <th key={w} scope="col">{w}</th>)}</tr></thead>
          <tbody>
            {weeks.map((wk) => (
              <tr key={wk[0]}>
                {wk.map((date) => {
                  const pd = planFor(d, date)
                  if (!pd) return <td key={date} className="cal-out"><span className="cal-date">{Number(date.slice(8))}</span></td>
                  const c = ex.checkins.get(date)
                  const future = date > today
                  const label = `${fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}: plan ${pd.condition}${pd.washout ? ', washout day' : ''}${c?.stuck != null ? (c.stuck ? ', stuck to it' : ', did not stick to it') : future ? '' : ', no check-in'}${c?.unusual ? `, marked not a normal day (${UNUSUAL_LABEL[c.unusual].toLowerCase()})` : ''}${date === today ? ', today' : ''}`
                  return (
                    <td key={date}>
                      <button className={`cal-day cond-${pd.condition}${pd.washout ? ' wash' : ''}${date === today ? ' today' : ''}${sel === date ? ' sel' : ''}${future ? ' future' : ''}`}
                        aria-pressed={sel === date} onClick={() => setSelected(date)}>
                        <span className="sr-only">{label}</span>
                        <span className="cal-date" aria-hidden="true">{Number(date.slice(8))}{date.slice(8) === '01' || date === d.startDate ? <span className="cal-mon"> {fmtDate(date, { month: 'short' })}</span> : null}</span>
                        <span className="cal-cond" aria-hidden="true">{pd.condition}</span>
                        <span className="cal-check" aria-hidden="true">{c?.stuck != null ? (c.stuck ? <Check size={13} /> : <Cross size={13} />) : null}</span>
                        {c?.unusual && <span className="cal-unusual" aria-hidden="true">!</span>}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sel && selPlan && (
        <section className="card day-detail" aria-live="polite">
          <div className="today-head">
            <span className="eyebrow">{fmtDate(sel, { weekday: 'long', month: 'long', day: 'numeric' })}{sel === today ? ' · today' : ''}</span>
            <ConditionTag c={selPlan.condition} />
          </div>
          <p className="today-plan">{conditionText(p, selPlan.condition)}</p>
          <p className="muted" style={{ fontSize: 14 }}>{selPlan.washout ? 'Washout day: lived on this plan, not counted. ' : ''}Pair {selPlan.pair + 1}, block {selPlan.block + 1}, day {selPlan.dayInBlock + 1} of {d.blockDays}.</p>
          {sel <= today
            ? <><h2 className="checkin-q">Did you stick to the plan that day?</h2><CheckInButtons date={sel} value={ex.checkins.get(sel)?.stuck ?? null} onSet={ex.checkIn} />
                {p.analysis.exclusion && <UnusualDay date={sel} value={ex.checkins.get(sel)?.unusual ?? null} onSet={ex.markUnusual} />}</>
            : <p className="faint" style={{ marginTop: 10 }}>You can check in once the day arrives.</p>}
        </section>
      )}
      {last >= today && <div style={{ marginTop: 16 }}><CalendarExport e={e} /></div>}
      <p className="faint" style={{ fontSize: 13, marginTop: 16 }}><Lock size={13} /> The plan was locked on {new Date(e.registeredAt).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' })}. Check-ins record what happened; they never change the plan.</p>
    </div>
  )
}
