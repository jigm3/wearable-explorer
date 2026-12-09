import type { ComponentType } from 'react'
import { Bed, Bolt, Gauge, Heart, Steps, Wave, Arrow, Image, Sparkle } from '../components/Icons'
import { Sparkline } from '../charts/Sparkline'
import { Hypnogram } from '../charts/Hypnogram'
import { fmtDate, fmtDuration, headline, metricSeries, type Indexed, type MetricKey } from '../lib/series'
import type { Dataset } from '../model/types'
import { href, type Route } from '../state/router'
import { Delta, NotMedical, SyntheticBadge } from './common'

interface MetricDef {
  key: MetricKey
  title: string
  sub: string
  unit: string
  icon: ComponentType<{ size?: number }>
  color: string
  route: Route
  fmt: (v: number) => string
  deltaFmt: (v: number) => string
  deltaUnit?: string
  kind?: 'mean' | 'weeklySum'
  big?: (v: number) => string
}

export function metricDefs(ds: Dataset): MetricDef[] {
  const hrvName = ds.hrvMethod === 'sdnn' ? 'SDNN' : 'RMSSD'
  const defs: MetricDef[] = [
    { key: 'sleep', title: 'Sleep', sub: 'Avg. last 7 nights', unit: '', icon: Bed, color: 'var(--sleep)', route: 'sleep', fmt: (v) => fmtDuration(v), deltaFmt: (v) => `${Math.round(v * 60)}`, deltaUnit: 'min' },
    { key: 'consistency', title: 'Sleep consistency', sub: 'Bedtime spread, 14 nights', unit: 'min', icon: Bed, color: 'var(--sleep)', route: 'sleep', fmt: (v) => `±${Math.round(v)}`, deltaFmt: (v) => `${Math.round(v)}`, deltaUnit: 'min' },
    { key: 'rhr', title: 'Resting heart rate', sub: 'Avg. last 7 days', unit: 'bpm', icon: Heart, color: 'var(--heart)', route: 'heart', fmt: (v) => v.toFixed(0), deltaFmt: (v) => v.toFixed(1), deltaUnit: 'bpm' },
    { key: 'hrv', title: `HRV (${hrvName})`, sub: 'Avg. last 7 days', unit: 'ms', icon: Wave, color: 'var(--hrv)', route: 'heart', fmt: (v) => v.toFixed(0), deltaFmt: (v) => v.toFixed(1), deltaUnit: 'ms' },
    { key: 'recovery', title: 'Recovery', sub: 'WHOOP score, avg. 7 days', unit: '%', icon: Gauge, color: 'var(--hrv)', route: 'recovery', fmt: (v) => v.toFixed(0), deltaFmt: (v) => v.toFixed(0), deltaUnit: 'pts' },
    { key: 'load', title: 'Training', sub: 'Workout time, last 7 days', unit: 'min', icon: Bolt, color: 'var(--training)', route: 'training', fmt: (v) => v.toFixed(0), deltaFmt: (v) => v.toFixed(0), deltaUnit: 'min', kind: 'weeklySum' },
    { key: 'steps', title: 'Steps', sub: 'Daily avg. last 7 days', unit: '/ day', icon: Steps, color: 'var(--steps)', route: 'steps', fmt: (v) => Math.round(v).toLocaleString('en-US'), deltaFmt: (v) => Math.round(v).toLocaleString('en-US') },
  ]
  return defs.filter((d) => (d.key === 'recovery' ? ds.days.some((x) => x.recovery !== undefined) : true))
}

export function Overview({ ds, ix }: { ds: Dataset; ix: Indexed }) {
  // A card for a metric this export never contains is just an empty box: list those once, below the grid, instead.
  const all = metricDefs(ds).map((d) => ({ d, values: metricSeries(ix, d.key) }))
  const shown = all.filter((x) => x.values.some((v) => v !== null))
  const missing = all.filter((x) => !shown.includes(x)).map((x) => x.d.title.toLowerCase())
  const lastNight = [...ds.nights].reverse().find((n) => n.segments.length)
  return (
    <div className="fade-in">
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 8 }}><span className="eyebrow">Baseline</span><SyntheticBadge ds={ds} /></div>
          <h1 style={{ marginTop: 8 }}>Your baseline: the last 7 days against your own normal</h1>
          <p>Each card compares the past week with the 30 days before it. Data through {fmtDate(ds.stats.lastDate!, { month: 'long', day: 'numeric', year: 'numeric' })}. Select a card for the full history.</p>
        </div>
        {shown.length > 0 && (
          <div className="row" style={{ gap: 8 }}>
            <a className="btn btn-small" href={href('review')}><Sparkle size={15} /> Month in review</a>
            <a className="btn btn-small" href={href('summary')}><Image size={15} /> Summary image</a>
          </div>
        )}
      </div>
      <div className="grid grid-cards grid-metrics">
        {shown.map(({ d, values }) => {
          const h = headline(values, d.kind)
          return (
            <a key={d.key} className="card metric" href={href(d.route)}>
              <div className="metric-head">
                <span className="metric-icon" style={{ background: `color-mix(in srgb, ${d.color} 16%, transparent)`, color: d.color }}><d.icon size={17} /></span>
                <span className="metric-title">{d.title}</span>
                <span className="metric-sub">{d.sub}</span>
              </div>
              <div className="metric-value"><span className="num">{h.current === null ? '–' : d.fmt(h.current)}</span><span className="unit">{d.unit}</span></div>
              <div className="metric-foot">
                <Delta delta={h.delta} fmt={d.deltaFmt} unit={d.deltaUnit} />
                <Sparkline values={h.spark} color={d.color} />
              </div>
            </a>
          )
        })}
      </div>
      {missing.length > 0 && <p className="muted" style={{ fontSize: 14, marginTop: 12 }}>Not in this export: {missing.join(', ')}.</p>}
      {lastNight && (
        <section className="card chart-card" style={{ marginTop: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <h2 className="chart-title">Last night: {fmtDuration(lastNight.asleepMin / 60)} asleep, with {Math.round(lastNight.deepMin)} min deep and {Math.round(lastNight.remMin)} min REM</h2>
              <p className="chart-sub">Night ending {fmtDate(lastNight.date, { weekday: 'long', month: 'long', day: 'numeric' })}. Wrist-based stage estimates are approximate; see “How wearables measure”.</p>
            </div>
            <a className="btn btn-small" href={href('sleep')}>Sleep details <Arrow size={15} /></a>
          </div>
          <Hypnogram night={lastNight} />
        </section>
      )}
      <NotMedical />
    </div>
  )
}
