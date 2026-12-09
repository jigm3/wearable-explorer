import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { Arrow, Back, Bed, Bolt, Gauge, Heart, Image, Sparkle, Steps } from '../components/Icons'
import type { Dataset } from '../model/types'
import { fmtDate, fmtDuration, type Indexed, type Num } from '../lib/series'
import { useWidth } from '../charts/core'
import { availableMonths, compareWords, defaultMonth, monthReview, type MonthReview } from '../lib/monthReview'
import { href } from '../state/router'
import { NotMedical, SyntheticBadge } from './common'

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Counts up to `value` when a slide appears (instant with reduced motion). */
function CountUp({ value, format }: { value: number; format: (v: number) => string }) {
  const [shown, setShown] = useState(() => (reduceMotion() ? value : 0))
  useEffect(() => {
    if (reduceMotion()) { setShown(value); return }
    let raf = 0
    const t0 = performance.now(), dur = 900
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur)
      setShown(value * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])
  // Screen readers get the final value straight away, not every frame.
  return <><span aria-hidden="true">{format(shown)}</span><span className="sr-only">{format(value)}</span></>
}

/** One bar per day of the month; days without data are left as gaps. Bars grow in, staggered. */
function DayBars({ values, dates, color, label, fmt, refValue }: { values: Num[]; dates: string[]; color: string; label: string; fmt: (v: number) => string; refValue?: number | null }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const W = Math.min(width, 760), H = 150, top = 8, base = H - 18
  const max = Math.max(1, ...values.map((v) => v ?? 0), refValue ?? 0) * 1.08
  const bw = W / Math.max(1, values.length), gap = Math.min(4, bw * 0.28)
  const y = (v: number) => base - (v / max) * (base - top)
  return (
    <div ref={ref} className="mr-chart-wrap">
    <svg className="mr-chart" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <line x1={0} x2={W} y1={base} y2={base} className="axisline" />
      {values.map((v, i) => v !== null && v > 0 && (
        <rect key={dates[i]} className="mr-bar" style={{ animationDelay: `${120 + i * 18}ms` }} x={i * bw + gap / 2} y={y(v)} width={Math.max(1, bw - gap)} height={base - y(v)} rx={Math.min(3, (bw - gap) / 2)} fill={color}>
          <title>{`${fmtDate(dates[i], { weekday: 'short', month: 'short', day: 'numeric' })}: ${fmt(v)}`}</title>
        </rect>
      ))}
      {refValue != null && <line x1={0} x2={W} y1={y(refValue)} y2={y(refValue)} className="mr-ref" />}
      {[0, Math.floor((values.length - 1) / 2), values.length - 1].map((i) => dates[i] && (
        <text key={i} x={Math.min(W - 2, Math.max(2, i * bw + bw / 2))} y={H - 3} textAnchor={i === 0 ? 'start' : i === values.length - 1 ? 'end' : 'middle'}>{fmtDate(dates[i])}</text>
      ))}
    </svg>
    </div>
  )
}

interface Slide { id: string; title: string; color: string; icon: ComponentType<{ size?: number }>; body: ReactNode }

function Stat({ value, unit, format, note }: { value: number | null; unit?: string; format: (v: number) => string; note?: string | null }) {
  return (
    <div className="mr-stat mr-in" style={{ animationDelay: '60ms' }}>
      <div className="mr-big"><span className="num">{value === null ? '–' : <CountUp value={value} format={format} />}</span>{unit && <span className="unit">{unit}</span>}</div>
      {note && <p className="mr-note">{note}</p>}
    </div>
  )
}

function buildSlides(r: MonthReview, ds: Dataset): Slide[] {
  const s: Slide[] = []
  const partial = r.daysWithData < r.daysInMonth
  const hrvName = ds.hrvMethod === 'sdnn' ? 'SDNN' : 'RMSSD'
  s.push({
    id: 'intro', title: r.label, color: 'var(--heart)', icon: Sparkle, body: (
      <>
        <p className="mr-lede mr-in">Your {r.label}, one slide at a time.</p>
        <div className="mr-trio mr-in" style={{ animationDelay: '140ms' }}>
          <div><span className="num"><CountUp value={r.daysWithData} format={(v) => Math.round(v).toString()} /></span><span>days with data{partial ? ` of ${r.daysInMonth}` : ''}</span></div>
          <div><span className="num"><CountUp value={r.sleep.nightsTracked} format={(v) => Math.round(v).toString()} /></span><span>nights of sleep</span></div>
          <div><span className="num"><CountUp value={r.training.workouts} format={(v) => Math.round(v).toString()} /></span><span>workouts</span></div>
        </div>
        <p className="mr-note mr-in" style={{ animationDelay: '260ms' }}>Each slide compares {r.label.split(' ')[0]} with {r.prevLabel ?? 'the month before (not in this export, so there are no comparisons)'}. These describe your data; they are not verdicts on your health.</p>
      </>
    ),
  })
  s.push({
    id: 'sleep', title: 'Sleep', color: 'var(--sleep)', icon: Bed, body: (
      <>
        <Stat value={r.sleep.value} format={(v) => fmtDuration(v)} note={r.sleep.value !== null ? `asleep per night on average${(() => { const w = compareWords(r.sleep, r.prevLabel, 10 / 60, (v) => `${Math.round(v * 60)} min`); return w ? `, ${w}` : '' })()}.` : 'No sleep recorded this month.'} />
        {r.sleep.nightsTracked > 0 && <DayBars values={r.sleep.nights} dates={r.dates} color="var(--sleep)" fmt={(v) => fmtDuration(v)} refValue={r.sleep.value} label={`Hours asleep each night of ${r.label}`} />}
        {r.sleep.longest && <p className="mr-note mr-in" style={{ animationDelay: '400ms' }}>Longest night: {fmtDuration(r.sleep.longest.hours)}, ending {fmtDate(r.sleep.longest.date, { weekday: 'long', month: 'long', day: 'numeric' })}. The line marks your monthly average.</p>}
      </>
    ),
  })
  s.push({
    id: 'heart', title: 'Heart', color: 'var(--heart)', icon: Heart, body: (
      <>
        <div className="mr-pair">
          <Stat value={r.heart.rhr.value} unit="bpm" format={(v) => v.toFixed(0)} note={r.heart.rhr.value !== null ? `resting heart rate${(() => { const w = compareWords(r.heart.rhr, r.prevLabel, 1, (v) => `${v.toFixed(1)} bpm`, 'higher than', 'lower than'); return w ? `, ${w}` : '' })()}.` : 'No resting heart rate this month.'} />
          <Stat value={r.heart.hrv.value} unit="ms" format={(v) => v.toFixed(0)} note={r.heart.hrv.value !== null ? `HRV (${hrvName})${(() => { const w = compareWords(r.heart.hrv, r.prevLabel, 2, (v) => `${v.toFixed(1)} ms`, 'higher than', 'lower than'); return w ? `, ${w}` : '' })()}.` : 'No HRV this month.'} />
        </div>
        {r.heart.rhrDays.some((v) => v !== null) && <DayBars values={r.heart.rhrDays} dates={r.dates} color="var(--heart)" fmt={(v) => `${v.toFixed(0)} bpm`} refValue={r.heart.rhr.value} label={`Resting heart rate each day of ${r.label}`} />}
        <p className="mr-note mr-in" style={{ animationDelay: '400ms' }}>Both move with sleep, training, illness, alcohol and stress, so a month-to-month change has many possible reasons.</p>
      </>
    ),
  })
  s.push({
    id: 'training', title: 'Training', color: 'var(--training)', icon: Bolt, body: (
      <>
        <Stat value={r.training.value} unit="min" format={(v) => Math.round(v).toString()} note={`of workouts a week on average (${r.training.workouts} sessions on ${r.training.activeDays} days)${(() => { const w = compareWords(r.training, r.prevLabel, Math.max(10, (r.training.prev ?? 0) * 0.1), (v) => `${Math.round(v)} min a week`); return w ? `, ${w}` : '' })()}.`} />
        <div className="mr-cal mr-in" style={{ animationDelay: '140ms' }} role="img" aria-label={`Calendar of ${r.label}: workouts on ${r.training.activeDays} of ${r.dates.length} days`}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, k) => <b key={k} aria-hidden="true">{d}</b>)}
          {r.dates.map((d, i) => (
            <span key={d} className={r.training.perDay[i] > 0 ? 'on' : ''}
              style={{ animationDelay: `${160 + i * 22}ms`, ...(i === 0 ? { gridColumnStart: ((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7) + 1 } : {}) }}
              title={`${fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' })}: ${Math.round(r.training.perDay[i])} min`} />
          ))}
        </div>
        {r.training.top && <p className="mr-note mr-in" style={{ animationDelay: '400ms' }}>Most time went to {r.training.top.type.replace(/([a-z])([A-Z])/g, '$1 $2')}: {Math.round(r.training.top.minutes / 6) / 10} h over {r.training.top.sessions} sessions.</p>}
      </>
    ),
  })
  if (r.steps) {
    s.push({
      id: 'steps', title: 'Steps', color: 'var(--steps)', icon: Steps, body: (
        <>
          <Stat value={r.steps.value} unit="a day" format={(v) => Math.round(v).toLocaleString('en-US')} note={`steps on average${(() => { const w = compareWords(r.steps!, r.prevLabel, Math.max(200, (r.steps!.prev ?? 0) * 0.05), (v) => Math.round(v).toLocaleString('en-US')); return w ? `, ${w}` : '' })()}.`} />
          <DayBars values={r.steps.perDay} dates={r.dates} color="var(--steps)" fmt={(v) => `${Math.round(v).toLocaleString('en-US')} steps`} refValue={r.steps.value} label={`Steps each day of ${r.label}`} />
          {r.steps.best && <p className="mr-note mr-in" style={{ animationDelay: '400ms' }}>Busiest day: {Math.round(r.steps.best.steps).toLocaleString('en-US')} steps on {fmtDate(r.steps.best.date, { weekday: 'long', month: 'long', day: 'numeric' })}.</p>}
        </>
      ),
    })
  }
  if (r.recovery) {
    s.push({
      id: 'recovery', title: 'Recovery', color: 'var(--hrv)', icon: Gauge, body: (
        <>
          <Stat value={r.recovery.value} unit="%" format={(v) => v.toFixed(0)} note={`average WHOOP recovery score${(() => { const w = compareWords(r.recovery!, r.prevLabel, 3, (v) => `${v.toFixed(0)} points`, 'higher than', 'lower than'); return w ? `, ${w}` : '' })()}. The score is WHOOP's own calculation, shown as exported.`} />
          <DayBars values={r.recovery.perDay} dates={r.dates} color="var(--hrv)" fmt={(v) => `${v.toFixed(0)} %`} refValue={r.recovery.value} label={`WHOOP recovery each day of ${r.label}`} />
        </>
      ),
    })
  }
  s.push({
    id: 'end', title: `That was ${r.label.split(' ')[0]}`, color: 'var(--hrv)', icon: Sparkle, body: (
      <>
        <p className="mr-lede mr-in">One month is a short window. Patterns that matter tend to show up over several months, against your own baseline.</p>
        <div className="row mr-in" style={{ gap: 10, flexWrap: 'wrap', animationDelay: '140ms' }}>
          <a className="btn" href={href('patterns')}>Look for patterns <Arrow size={15} /></a>
          <a className="btn" href={href('summary')}><Image size={15} /> Make a summary image</a>
        </div>
        <NotMedical />
      </>
    ),
  })
  return s
}

export function MonthReviewView({ ds, ix }: { ds: Dataset; ix: Indexed }) {
  const months = useMemo(() => availableMonths(ix), [ix])
  const [month, setMonth] = useState<string | null>(() => defaultMonth(months))
  const [state, setState] = useState({ i: 0, dir: 1 })
  const review = useMemo(() => (month ? monthReview(ds, ix, month) : null), [ds, ix, month])
  const slides = useMemo(() => (review ? buildSlides(review, ds) : []), [review, ds])
  const stage = useRef<HTMLDivElement>(null)
  const i = Math.min(state.i, Math.max(0, slides.length - 1))
  const go = (n: number) => { if (n >= 0 && n < slides.length && n !== i) setState({ i: n, dir: n > i ? 1 : -1 }) }

  useEffect(() => { setState({ i: 0, dir: 1 }) }, [month])

  if (!review || !slides.length) {
    return (
      <div className="stack fade-in">
        <div className="page-head"><div><h1>Month in review</h1><p>There isn’t a month with at least a week of data in this export yet.</p></div></div>
      </div>
    )
  }
  const s = slides[i]
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1) }
  }
  return (
    <div className="stack fade-in">
      <div className="page-head">
        <div>
          <a className="back-link" href={href('home')}><Back size={16} /> Overview</a>
          <div className="row" style={{ gap: 8, marginTop: 8 }}><h1>Month in review</h1><SyntheticBadge ds={ds} /></div>
          <p>A short story of one month of your data. Use the arrows, the dots or your keyboard’s ← and → keys.</p>
        </div>
        <label className="mr-month">
          <span>Month</span>
          <select value={month ?? ''} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </label>
      </div>

      <section className="card mr-story" aria-roledescription="carousel" aria-label={`${review.label} in review`} onKeyDown={onKey}>
        <div className="mr-progress" role="group" aria-label="Slides">
          {slides.map((x, n) => (
            <button key={x.id} className={n === i ? 'on' : n < i ? 'done' : ''} style={n === i ? { background: s.color } : undefined}
              aria-label={`Slide ${n + 1} of ${slides.length}: ${x.title}`} aria-current={n === i ? 'step' : undefined} onClick={() => go(n)} />
          ))}
        </div>
        <p className="sr-only" aria-live="polite">{`Slide ${i + 1} of ${slides.length}: ${s.title}`}</p>
        <div ref={stage} className="mr-stage">
          <div key={`${review.key}-${s.id}`} className={`mr-slide ${state.dir > 0 ? 'from-right' : 'from-left'}`}
            role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}: ${s.title}`}
            style={{ ['--mr-color' as string]: s.color }}>
            <div className="mr-head mr-in">
              <span className="metric-icon" style={{ background: `color-mix(in srgb, ${s.color} 16%, transparent)`, color: s.color }}><s.icon size={18} /></span>
              <h2>{s.title}</h2>
              <span className="mr-count">{i + 1} / {slides.length}</span>
            </div>
            {s.body}
          </div>
        </div>
        <div className="mr-nav">
          <button className="btn" onClick={() => go(i - 1)} disabled={i === 0}><Back size={15} /> Previous</button>
          <button className="btn btn-primary" onClick={() => go(i + 1)} disabled={i === slides.length - 1}>Next <Arrow size={15} /></button>
        </div>
      </section>
    </div>
  )
}
