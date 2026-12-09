import { Arrow, Calendar, Check, Cross, Flask, Info, Lock, Sparkle, Upload } from '../../components/Icons'
import { fmtDate } from '../../lib/series'
import { addDays, daysBetween } from '../../lib/time'
import type { Dataset } from '../../model/types'
import { href } from '../../state/router'
import type { ExperimentsState } from '../../state/useExperiments'
import { planFor, totalDays } from '../../experiment/design'
import { UNUSUAL_LABEL, lastPlanDay, localToday, phaseOf, resultsOpenOn, type Experiment, type UnusualKind } from '../../experiment/protocol'
import { habitById, inSentence } from '../../experiment/templates'
import { CalendarExport, ConditionTag, HABIT_ICON, PlanStrip, TimeCommitment, conditionText } from './parts'

export const DoctorNote = () => (
  <p className="note doctor-note"><Info /><span>Pulse is not a medical device and this is not medical advice. If you have a health condition, take medication, are pregnant, or are unsure whether a change is right for you, check with your doctor before changing anything health-related.</span></p>
)

export function CheckInButtons({ date, value, onSet, compact }: { date: string; value: boolean | null; onSet: (d: string, v: boolean | null) => void; compact?: boolean }) {
  const label = fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric' })
  return (
    <div className={`checkin${compact ? ' compact' : ''}`} role="group" aria-label={`Did you stick to the plan on ${label}?`}>
      <button className={`btn checkin-yes${value === true ? ' on' : ''}`} aria-pressed={value === true} onClick={() => onSet(date, value === true ? null : true)}><Check size={16} /> {compact ? 'Yes' : 'Yes, I stuck to it'}</button>
      <button className={`btn checkin-no${value === false ? ' on' : ''}`} aria-pressed={value === false} onClick={() => onSet(date, value === false ? null : false)}><Cross size={16} /> {compact ? 'No' : 'Not today'}</button>
    </div>
  )
}

const UNUSUAL_KINDS: UnusualKind[] = ['ill', 'travel', 'other']

/** E2: mark a day as not a normal day. Only shown when the locked plan has an exclusion rule. */
export function UnusualDay({ date, value, onSet }: { date: string; value: UnusualKind | null; onSet: (d: string, v: UnusualKind | null) => void }) {
  const label = fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric' })
  return (
    <div className="unusual">
      <div className="unusual-row" role="group" aria-label={`Was ${label} not a normal day?`}>
        <span className="unusual-q">Not a normal day?</span>
        {UNUSUAL_KINDS.map((k) => (
          <button key={k} className={`btn btn-small unusual-btn${value === k ? ' on' : ''}`} aria-pressed={value === k} onClick={() => onSet(date, value === k ? null : k)}>{value === k && <Check size={14} />}{UNUSUAL_LABEL[k]}</button>
        ))}
      </div>
      <p className="faint unusual-help">{value
        ? 'Marked. As your plan says, this day and the next are left out of the main answer. Tap again to undo.'
        : 'For illness, travel or a big disruption. Your plan leaves out a marked day and the day after. Don’t mark a day because of the habit itself.'}</p>
    </div>
  )
}

/** A static picture of what a finished experiment gives you (numbers from the synthetic demo). */
function ExampleAnswer() {
  const order = 'ABABABABBAABABAB'.split('') as ('A' | 'B')[] // the demo's plan
  return (
    <aside className="card example-answer" aria-label="Example of an answer, from the synthetic demo">
      <span className="eyebrow">Example answer · synthetic demo</span>
      <div className="example-strip" aria-hidden="true">
        {order.map((c, i) => <span key={i} className={`plan-block cond-${c}${i % 2 ? ' pair-end' : ''}`}><span className="plan-letter">{c}</span></span>)}
      </div>
      <p className="example-q">Does “no caffeine after 12:00” change my HRV?</p>
      <p className="example-verdict">A clear difference</p>
      <div className="meter" aria-hidden="true"><span className="on" /><span className="on" /><span /><span className="meter-label">Moderate evidence</span></div>
      <p className="example-text">HRV was <strong>3.9 ms higher</strong> after plan A days (95% interval +0.4 to +7.5 ms). By chance alone, about 1 in 30.</p>
    </aside>
  )
}

function Intro({ ds, onDemo }: { ds: Dataset | null; onDemo: (mode: 'finished' | 'running') => void }) {
  return (
    <div className="fade-in">
      <div className="exp-top">
      <section className="exp-hero" aria-labelledby="exp-title">
        <p className="eyebrow">Personal experiments</p>
        <h1 id="exp-title">Does this habit actually change your sleep?</h1>
        <p className="lede">
          Looking back at your data shows what goes together, not what causes what. Pulse helps you run a small, planned experiment on yourself
          (an <em>n-of-1 trial</em>) and gives an honest answer, including “we can’t tell yet”. Everything stays in this browser.
        </p>
        <div className="actions">
          {ds
            ? <a className="btn btn-primary" href={href('new')}><Flask size={17} /> Plan an experiment</a>
            : <a className="btn btn-primary" href={href('import')}><Upload size={17} /> Import your data</a>}
          <button className="btn" onClick={() => onDemo('finished')}><Sparkle size={17} /> See a finished demo experiment</button>
        </div>
        {!ds && <p className="faint" style={{ fontSize: 13, marginTop: 12 }}>The demo uses synthetic data generated on your device, with a planted effect. <button className="linklike" onClick={() => onDemo('running')}>Or see one still in progress.</button></p>}
      </section>
      <ExampleAnswer />
      </div>
      {ds && <div style={{ marginTop: 20 }}><TimeCommitment ds={ds} /></div>}
      <ol className="how-steps" aria-label="How it works">
        <li><span className="how-n">1</span><div><h2>Pick one habit and one measure</h2><p>Six everyday habits, judged on sleep duration, HRV, resting heart rate or WHOOP recovery.</p></div></li>
        <li><span className="how-n">2</span><div><h2>Pulse plans randomized blocks</h2><p>A coin flip orders blocks of “the change” and “your usual”. The length comes from how much your own numbers vary.</p></div></li>
        <li><span className="how-n">3</span><div><h2>Lock it, then live it</h2><p>The plan is locked with a timestamp before any result shows. One tap a day records whether you stuck to it.</p></div></li>
        <li><span className="how-n">4</span><div><h2>Re-import and get the answer</h2><p>A randomization test compares the blocks and says how strong the evidence is, in plain words.</p></div></li>
      </ol>
      <p className="muted" style={{ marginTop: 18, fontSize: 14 }}><a href={href('trials')}>Why a planned experiment beats looking back at correlations <Arrow size={14} /></a></p>
      <DoctorNote />
    </div>
  )
}

function Running({ e, ex, ds }: { e: Experiment; ex: ExperimentsState; ds: Dataset | null }) {
  const today = localToday()
  const p = e.protocol
  const d = p.design
  const phase = phaseOf(e, today)
  const habit = habitById(p.habit.id)!
  const Icon = HABIT_ICON[p.habit.id]
  const todayPlan = planFor(d, today)
  const yesterday = addDays(today, -1)
  const yPlan = planFor(d, yesterday)
  const n = totalDays(d)
  const dayNo = todayPlan ? todayPlan.index + 1 : phase === 'not-started' ? 0 : n
  const past = [...Array(Math.max(0, Math.min(n, daysBetween(d.startDate, today))))].map((_, i) => addDays(d.startDate, i))
  const answered = past.filter((x) => ex.checkins.get(x)?.stuck != null).length
  const dataEnds = ds?.stats.lastDate
  return (
    <div className="fade-in">
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 8 }}>
            <span className="eyebrow">Experiment</span>
            {e.demo && <span className="chip chip-synthetic">Synthetic demo</span>}
            <span className="chip"><Lock size={12} /> Locked {fmtDate(e.registeredAt.slice(0, 10), { month: 'short', day: 'numeric' })}</span>
          </div>
          <h1 style={{ marginTop: 8 }}><span className="h1-icon"><Icon size={22} /></span> {habit.name} and your {inSentence(p.outcome.name)}</h1>
          <p>{phase === 'not-started' ? `Starts ${fmtDate(d.startDate, { weekday: 'long', month: 'long', day: 'numeric' })}.` : `Day ${dayNo} of ${n}. Results stay sealed until ${fmtDate(resultsOpenOn(e), { month: 'long', day: 'numeric' })}.`}</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <a className="btn btn-small" href={href('plan')}><Calendar size={15} /> Full plan</a>
          <a className="btn btn-small" href={href('results')}><Lock size={15} /> Results</a>
        </div>
      </div>

      {todayPlan && (
        <section className={`card today-card cond-bg-${todayPlan.condition}`} aria-labelledby="today-title">
          <div className="today-head">
            <span className="eyebrow" id="today-title">Today · {fmtDate(today, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
            <ConditionTag c={todayPlan.condition} />
          </div>
          <p className="today-plan">{conditionText(p, todayPlan.condition)}</p>
          <p className="muted" style={{ fontSize: 14 }}>
            {todayPlan.washout ? 'A washout day: live on this plan, but today is not counted in the comparison. ' : ''}
            Block {todayPlan.block + 1} of {d.pairs * 2}, day {todayPlan.dayInBlock + 1} of {d.blockDays}.
          </p>
          <h2 className="checkin-q">Did you stick to today’s plan?</h2>
          <CheckInButtons date={today} value={ex.checkins.get(today)?.stuck ?? null} onSet={ex.checkIn} />
          {p.analysis.exclusion && <UnusualDay date={today} value={ex.checkins.get(today)?.unusual ?? null} onSet={ex.markUnusual} />}
          {yPlan && ex.checkins.get(yesterday)?.stuck == null && (
            <div className="checkin-yesterday">
              <span className="muted">Yesterday ({yPlan.condition === 'A' ? 'plan A' : 'plan B'}) has no answer yet:</span>
              <CheckInButtons date={yesterday} value={null} onSet={ex.checkIn} compact />
            </div>
          )}
          <p className="faint" style={{ fontSize: 12.5, marginTop: 10 }}>Answers are saved only in this browser.</p>
        </section>
      )}
      {phase === 'not-started' && (
        <section className="card today-card">
          <span className="eyebrow">Before it starts</span>
          <p className="today-plan">First block: {conditionText(p, d.order[0][0] as 'A' | 'B')}</p>
          <p className="muted">Live as usual until {fmtDate(d.startDate, { weekday: 'long', month: 'long', day: 'numeric' })}.</p>
        </section>
      )}
      {phase === 'awaiting-last-measurement' && (
        <section className="card today-card">
          <span className="eyebrow">Plan complete</span>
          <p className="today-plan">The last plan day was {fmtDate(lastPlanDay(e), { weekday: 'long', month: 'long', day: 'numeric' })}.</p>
          <p className="muted">Its measurement arrives tomorrow morning. After that, export your data again and import it here to see the results.</p>
          {yPlan && ex.checkins.get(yesterday)?.stuck == null && <><h2 className="checkin-q">Did you stick to yesterday’s plan?</h2><CheckInButtons date={yesterday} value={null} onSet={ex.checkIn} /></>}
        </section>
      )}

      <section className="card" style={{ marginTop: 16 }} aria-label="Progress">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="chart-title">The plan</h2>
          <span className="muted num" style={{ fontSize: 13 }}>{answered} of {past.length} past days checked in</span>
        </div>
        <PlanStrip design={d} today={today} />
        {dataEnds && phase !== 'not-started' && <p className="faint" style={{ fontSize: 13, marginTop: 10 }}>Imported data runs to {fmtDate(dataEnds, { month: 'long', day: 'numeric', year: 'numeric' })}. Import a fresh export after the last day to get your results.</p>}
      </section>
      {(phase === 'not-started' || phase === 'running') && <div style={{ marginTop: 16 }}><CalendarExport e={e} /></div>}
      <div className="row" style={{ marginTop: 16, gap: 8 }}>
        <a className="btn btn-small" href={href('import')}><Upload size={15} /> Import a newer export</a>
      </div>
      <DoctorNote />
    </div>
  )
}

function Finished({ e, ex }: { e: Experiment; ex: ExperimentsState }) {
  const p = e.protocol
  const habit = habitById(p.habit.id)!
  const Icon = HABIT_ICON[p.habit.id]
  return (
    <div className="fade-in">
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 8 }}>
            <span className="eyebrow">Experiment</span>
            {e.demo && <span className="chip chip-synthetic">Synthetic demo</span>}
            {e.endedEarlyAt && <span className="chip">Ended early</span>}
          </div>
          <h1 style={{ marginTop: 8 }}><span className="h1-icon"><Icon size={22} /></span> {habit.name} and your {inSentence(p.outcome.name)}</h1>
          <p>{e.endedEarlyAt ? 'You ended this experiment early. Its results are shown as exploratory.' : `Finished ${fmtDate(lastPlanDay(e), { month: 'long', day: 'numeric', year: 'numeric' })}. The results are unsealed.`}</p>
        </div>
      </div>
      <section className="card today-card">
        <span className="eyebrow">Results ready</span>
        <p className="today-plan">See what {p.design.pairs * 2} randomized blocks say about {p.habit.change.toLowerCase()}.</p>
        <div className="row" style={{ gap: 10, marginTop: 8 }}>
          <a className="btn btn-primary" href={href('results')}>Open the report <Arrow size={16} /></a>
          <a className="btn" href={href('plan')}><Calendar size={16} /> Plan and check-ins</a>
          {!e.endedEarlyAt && <a className="btn" href={`#/new?again=${encodeURIComponent(e.id)}`}><Flask size={16} /> Run it again</a>}
        </div>
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <PlanStrip design={p.design} />
      </section>
      <div className="row" style={{ marginTop: 16, gap: 8 }}>
        <a className="btn btn-small" href={href('new')}><Flask size={15} /> Plan a new experiment</a>
        <button className="btn btn-small" onClick={() => { void ex.archive() }}>Put this experiment away</button>
      </div>
    </div>
  )
}

export function ExperimentHome({ ds, ex, onDemo }: { ds: Dataset | null; ex: ExperimentsState; onDemo: (mode: 'finished' | 'running') => void }) {
  const e = ex.current
  const past = ex.all.filter((x) => x.archivedAt)
  let body
  if (!e) body = <Intro ds={ds} onDemo={onDemo} />
  else {
    const ph = phaseOf(e, localToday())
    body = ph === 'complete' || ph === 'ended-early' ? <Finished e={e} ex={ex} /> : <Running e={e} ex={ex} ds={ds} />
  }
  return (
    <>
      {body}
      {past.length > 0 && (
        <section className="past-list" aria-labelledby="past-title">
          <h2 id="past-title" className="eyebrow">Earlier experiments</h2>
          <ul>
            {past.map((x) => (
              <li key={x.id}>
                <a href={href('results', x.id)}>{habitById(x.protocol.habit.id)?.name} and {inSentence(x.protocol.outcome.name)}</a>
                <span className="faint"> · locked {fmtDate(x.registeredAt.slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}{x.demo ? ' · synthetic demo' : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
