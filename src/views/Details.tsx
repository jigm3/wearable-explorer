import { useMemo, useState } from 'react'
import { TimeChart } from '../charts/TimeChart'
import { ChartCard, LegendBand, LegendDot, LegendLine } from '../charts/ChartCard'
import { Hypnogram } from '../charts/Hypnogram'
import { StageBars } from '../charts/StageBars'
import { Heatmap } from '../charts/Heatmap'
import { Bars } from '../charts/Bars'
import { Bed, Bolt, Gauge, Heart, Steps } from '../components/Icons'
import { addDays, formatHour, weekday } from '../lib/time'
import { fmtDate, fmtDuration, mean, metricSeries, normalBand, rollingMean, sd, sliceRange, weeklyTraining, fullWeeks, type DateRange, type Indexed, type Num } from '../lib/series'
import type { Dataset } from '../model/types'
import { DetailHead, NotMedical, RangePicker } from './common'

interface P { ds: Dataset; ix: Indexed; range: DateRange; onRange: (r: DateRange) => void }

const r1 = (v: number) => (Math.round(v * 10) / 10).toString()
const signWord = (d: number, up: string, down: string) => (d >= 0 ? up : down)

/** Legend for weekly bar charts: only shown when the range cuts a week off at either end. */
function weekLegend(color: string, weeks: { days: number }[]) {
  if (weeks.every((w) => w.days === 7)) return undefined
  return (
    <>
      <span><i className="swatch" style={{ background: color }} />Full week</span>
      <span><i className="swatch swatch-partial" style={{ color }} />Partial week, not averaged</span>
    </>
  )
}
const weekTip = (w: { week: string; days: number }, extra = '') =>
  `Week of ${fmtDate(w.week, { month: 'short', day: 'numeric', year: 'numeric' })}${extra}${w.days < 7 ? ` · ${w.days} of 7 days in range` : ''}`
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Values in range plus rolling baselines and a personal band computed on the full history (so the start of a range still has a baseline). */
function prepared(ix: Indexed, values: Num[], range: DateRange) {
  const r7 = rollingMean(values, 7, 4), r30 = rollingMean(values, 30, 14), band = normalBand(values, 30, 14)
  return {
    dates: sliceRange(ix, ix.dates, range), raw: sliceRange(ix, values, range), r7: sliceRange(ix, r7, range), r30: sliceRange(ix, r30, range),
    band: { lo: sliceRange(ix, band.lo, range), hi: sliceRange(ix, band.hi, range) },
  }
}

function outsideCount(raw: Num[], lo: Num[], hi: Num[]): { n: number; of: number } {
  let n = 0, of = 0
  raw.forEach((v, i) => { if (v !== null && lo[i] !== null) { of++; if (v < lo[i]! || v > hi[i]!) n++ } })
  return { n, of }
}

function tableRows(dates: string[], cols: Num[][], fmts: ((v: number) => string)[]) {
  return dates.map((d, i) => [d, ...cols.map((c, k) => (c[i] === null ? '–' : fmts[k](c[i] as number)))]).filter((r) => r.slice(1).some((c) => c !== '–')).reverse()
}

// ---------------------------------------------------------------- Sleep
export function SleepView({ ds, ix, range, onRange }: P) {
  const p = prepared(ix, metricSeries(ix, 'sleep'), range)
  const nights = ds.nights.filter((n) => n.date >= range.from && n.date <= range.to)
  const avg = mean(p.raw)
  const wk = nights.filter((n) => weekday(n.date) === 0 || weekday(n.date) === 6), wd = nights.filter((n) => !(weekday(n.date) === 0 || weekday(n.date) === 6))
  const weekendDiff = wk.length > 3 && wd.length > 3 ? (mean(wk.map((n) => n.asleepMin))! - mean(wd.map((n) => n.asleepMin))!) : null
  const recent = nights.slice(-Math.min(60, nights.length))
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const sel = (selected && nights.find((n) => n.date === selected)) || [...recent].reverse().find((n) => n.segments.length)
  const totals = recent.reduce((a, n) => ({ deep: a.deep + n.deepMin, rem: a.rem + n.remMin, light: a.light + n.lightMin + n.unspecifiedMin, awake: a.awake + n.awakeMin }), { deep: 0, rem: 0, light: 0, awake: 0 })
  const asleepTot = totals.deep + totals.rem + totals.light
  const onset = sliceRange(ix, ix.night.map((n) => n?.onsetLocalH ?? null), range)
  const wake = sliceRange(ix, ix.night.map((n) => n?.wakeLocalH ?? null), range)
  const onset7 = sliceRange(ix, rollingMean(ix.night.map((n) => n?.onsetLocalH ?? null), 7, 4), range)
  const wake7 = sliceRange(ix, rollingMean(ix.night.map((n) => n?.wakeLocalH ?? null), 7, 4), range)
  const onsetSd = sd(onset)
  const firstOn = mean(onset.slice(0, 30)), lastOn = mean(onset.slice(-30))
  const drift = firstOn !== null && lastOn !== null && onset.length > 60 ? (lastOn - firstOn) * 60 : null
  const out = outsideCount(p.raw, p.band.lo, p.band.hi)
  const hasStages = recent.some((n) => n.segments.length)
  return (
    <div className="stack fade-in">
      <DetailHead eyebrow="Sleep" title="Sleep" icon={Bed} color="var(--sleep)"
        intro="How long you slept, how the night was structured, and how regular your timing was. Night dates are the morning you woke up."
        right={<RangePicker ds={ds} range={range} onChange={onRange} />} />
      <ChartCard id="sleep-dur"
        title={avg === null ? 'No sleep recorded in this range.' : `You slept ${fmtDuration(avg)} a night on average${weekendDiff !== null && Math.abs(weekendDiff) >= 10 ? `, with weekend nights about ${Math.round(Math.abs(weekendDiff))} min ${signWord(weekendDiff, 'longer', 'shorter')} than weeknights` : ''}.`}
        sub={`Time asleep per night (core/light + deep + REM; awake time excluded). ${out.of ? `${out.n} of ${out.of} nights fell outside your usual range (your prior 30-night mean ± 1 SD).` : ''}`}
        legend={<><LegendDot color="var(--sleep)" label="Each night" /><LegendLine color="var(--sleep)" label="7-night average" /><LegendLine color="var(--text-2)" label="30-night average" dashed /><LegendBand color="color-mix(in srgb, var(--sleep) 30%, transparent)" label="Your usual range" /></>}
        table={{ columns: ['Night ending', 'Asleep', '7-night avg'], rows: tableRows(p.dates, [p.raw, p.r7], [fmtDuration, fmtDuration]), numeric: [false, true, true] }}>
        <TimeChart dates={p.dates} summary={`Nightly sleep duration from ${range.from} to ${range.to}; average ${fmtDuration(avg)}.`}
          series={[
            { key: 'raw', label: 'Asleep', values: p.raw, color: 'var(--sleep)', kind: 'dots', fmt: fmtDuration },
            { key: 'r7', label: '7-night avg', values: p.r7, color: 'var(--sleep)', kind: 'line', fmt: fmtDuration },
            { key: 'r30', label: '30-night avg', values: p.r30, color: 'var(--text-2)', kind: 'dashed', fmt: fmtDuration },
          ]}
          band={{ ...p.band, color: 'var(--sleep)', label: 'Usual range' }} yFormat={(v) => `${r1(v)}h`} />
      </ChartCard>

      <div className="grid grid-2">
        <ChartCard id="stages"
          title={asleepTot ? `Over the last ${recent.length} nights, deep sleep was ${Math.round((totals.deep / asleepTot) * 100)}% and REM ${Math.round((totals.rem / asleepTot) * 100)}% of your sleep time.` : 'No stage data in this range.'}
          sub={hasStages ? 'Stage minutes per night. Select a night to see its hypnogram.' : 'This export has stage totals but no stage-by-stage timeline.'}
          legend={<>{[['var(--stage-deep)', 'Deep'], ['var(--stage-light)', 'Core / light'], ['var(--stage-rem)', 'REM'], ['var(--stage-awake)', 'Awake']].map(([c, l]) => <span key={l}><i className="swatch" style={{ background: c }} />{l}</span>)}</>}
          table={{ columns: ['Night ending', 'Deep', 'Core', 'REM', 'Awake'], rows: [...recent].reverse().map((n) => [n.date, Math.round(n.deepMin), Math.round(n.lightMin + n.unspecifiedMin), Math.round(n.remMin), Math.round(n.awakeMin)]), numeric: [false, true, true, true, true] }}>
          {recent.length ? <StageBars nights={recent} selected={sel?.date} onSelect={setSelected} /> : null}
        </ChartCard>
        <ChartCard id="hypno"
          title={sel ? `Night ending ${fmtDate(sel.date, { weekday: 'short', month: 'short', day: 'numeric' })}: asleep at ${formatHour(sel.onsetLocalH)}, awake at ${formatHour(sel.wakeLocalH)}, ${((k) => `${k} awakening${k === 1 ? '' : 's'}`)(sel.segments.filter((s) => s.stage === 'awake').length)}.` : 'No hypnogram available.'}
          sub="A hypnogram: which stage the device estimated, minute by minute. A night normally cycles through the stages several times, with longer deep-sleep periods early and longer REM periods late (NIH NINDS; see “How wearables measure”).">
          {sel && sel.segments.length ? <Hypnogram night={sel} /> : <p className="muted">Stage timelines come from Apple Watch sleep tracking (watchOS 9 or later).</p>}
        </ChartCard>
      </div>

      <ChartCard id="drift"
        title={onsetSd === null ? 'Not enough nights to measure timing.' : `You usually fell asleep around ${formatHour(mean(onset)!)} (±${Math.round(onsetSd * 60)} min)${drift !== null && Math.abs(drift) >= 10 ? ` and drifted ${Math.round(Math.abs(drift))} min ${signWord(drift, 'later', 'earlier')} across this period` : ''}.`}
        sub="Sleep onset and wake time each night, with 7-night averages. The spread (±) is the standard deviation of sleep onset across these nights."
        legend={<><LegendDot color="var(--sleep)" label="Each night" /><LegendLine color="var(--sleep)" label="7-night average" /></>}
        table={{ columns: ['Night ending', 'Asleep at', 'Woke at'], rows: tableRows(p.dates, [onset, wake], [formatHour, formatHour]), numeric: [false, true, true] }}>
        <div className="grid grid-2" style={{ gap: 8 }}>
          <div><p className="chart-sub" style={{ marginTop: 6 }}>Fell asleep</p>
            <TimeChart dates={p.dates} height={180} summary="Sleep onset time per night" yFormat={formatHour}
              series={[{ key: 'on', label: 'Asleep at', values: onset, color: 'var(--sleep)', kind: 'dots' }, { key: 'on7', label: '7-night avg', values: onset7, color: 'var(--sleep)', kind: 'line' }]} /></div>
          <div><p className="chart-sub" style={{ marginTop: 6 }}>Woke up</p>
            <TimeChart dates={p.dates} height={180} summary="Wake time per night" yFormat={formatHour}
              series={[{ key: 'wk', label: 'Woke at', values: wake, color: 'var(--sleep)', kind: 'dots' }, { key: 'wk7', label: '7-night avg', values: wake7, color: 'var(--sleep)', kind: 'line' }]} /></div>
        </div>
      </ChartCard>
      <NotMedical>Consumer sleep stages are estimated from movement and heart rate, not from brain activity as in a sleep lab, and agree with lab staging far less well than sleep/wake does (Chinoy et al. 2021; Miller et al. 2022; see “How wearables measure”). Treat single nights loosely and look at trends. Not a medical device.</NotMedical>
    </div>
  )
}

// ---------------------------------------------------------------- Heart
/** Day-to-day noise alone puts about 32% of days outside ±1 SD of a normal spread. */
export function outsideWords(n: number, of: number): string {
  // Too few days to compare a share with 32% meaningfully.
  if (of < 30) return ''
  const share = n / of
  if (share > 0.45) return 'That is more than the roughly 32% expected from ordinary day-to-day variation, so your numbers may have shifted recently.'
  if (share < 0.2) return 'That is fewer than the roughly 32% expected from ordinary day-to-day variation: a steady stretch.'
  return 'That is about the 32% expected from ordinary day-to-day variation.'
}

function BaselineChart({ ix, values, range, color, label, unit, id, intro, digits = 0 }: {
  ix: Indexed; values: Num[]; range: DateRange; color: string; label: string; unit: string; id: string; intro: string; digits?: number
}) {
  const p = prepared(ix, values, range)
  const avg = mean(p.raw), lo = Math.min(...p.raw.filter((v): v is number => v !== null)), hi = Math.max(...p.raw.filter((v): v is number => v !== null))
  const last7 = mean(p.raw.slice(-7)), base = mean(p.raw.slice(-37, -7))
  const out = outsideCount(p.raw, p.band.lo, p.band.hi)
  const f = (v: number) => v.toFixed(digits)
  const title = avg === null ? `No ${label.toLowerCase()} in this range.`
    : `${label} averaged ${f(avg)} ${unit} (range ${f(lo)}–${f(hi)})${last7 !== null && base !== null ? `; the last 7 days were ${r1(Math.abs(last7 - base))} ${unit === '%' ? 'points' : unit} ${signWord(last7 - base, 'above', 'below')} the 30 days before` : ''}.`
  return (
    <ChartCard id={id} title={title} sub={`${intro} ${out.of ? `${out.n} of ${out.of} days fell outside your usual range (prior 30-day mean ± 1 SD). ${outsideWords(out.n, out.of)}` : ''}`}
      legend={<><LegendDot color={color} label="Each day" /><LegendLine color={color} label="7-day average" /><LegendLine color="var(--text-2)" label="30-day baseline" dashed /><LegendBand color={`color-mix(in srgb, ${color} 30%, transparent)`} label="Your usual range" /></>}
      table={{ columns: ['Date', label, '7-day avg', '30-day avg'], rows: tableRows(p.dates, [p.raw, p.r7, p.r30], [f, (v) => v.toFixed(1), (v) => v.toFixed(1)]), numeric: [false, true, true, true] }}>
      <TimeChart dates={p.dates} summary={title}
        series={[
          { key: 'raw', label, values: p.raw, color, kind: 'dots', fmt: (v) => `${f(v)} ${unit}` },
          { key: 'r7', label: '7-day avg', values: p.r7, color, kind: 'line', fmt: (v) => `${v.toFixed(1)} ${unit}` },
          { key: 'r30', label: '30-day baseline', values: p.r30, color: 'var(--text-2)', kind: 'dashed', fmt: (v) => `${v.toFixed(1)} ${unit}` },
        ]}
        band={{ ...p.band, color, label: 'Usual range' }} yFormat={(v) => v.toFixed(0)} />
    </ChartCard>
  )
}

export function HeartView({ ds, ix, range, onRange }: P) {
  const method = ds.hrvMethod === 'sdnn' ? 'SDNN' : 'RMSSD'
  return (
    <div className="stack fade-in">
      <DetailHead eyebrow="Heart" title="Resting heart rate and HRV" icon={Heart} color="var(--heart)"
        intro="Both are most useful compared with your own recent baseline rather than with other people. Lines show 7-day and 30-day rolling averages; the shaded band is your usual range."
        right={<RangePicker ds={ds} range={range} onChange={onRange} />} />
      <BaselineChart ix={ix} values={metricSeries(ix, 'rhr')} range={range} color="var(--heart)" label="Resting heart rate" unit="bpm" id="rhr"
        intro={ds.kind === 'apple' ? 'Apple Watch estimates resting heart rate from sedentary readings through the day.' : 'Resting heart rate as reported in your WHOOP export.'} />
      <BaselineChart ix={ix} values={metricSeries(ix, 'hrv')} range={range} color="var(--hrv)" label={`HRV (${method})`} unit="ms" id="hrv" digits={0}
        intro={ds.hrvMethod === 'sdnn' ? 'Apple Watch records HRV automatically and reports it as SDNN. Single days vary a lot, so the 7-day line is more meaningful than any one day.' : 'WHOOP reports HRV as RMSSD. RMSSD and SDNN are different measures and are not directly comparable.'} />
      <NotMedical />
    </div>
  )
}

// ---------------------------------------------------------------- Recovery
export function RecoveryView({ ds, ix, range, onRange }: P) {
  const has = ds.days.some((d) => d.recovery !== undefined)
  const weeks = weeklyTraining(ds, range)
  return (
    <div className="stack fade-in">
      <DetailHead eyebrow="Recovery" title="Recovery and strain" icon={Gauge} color="var(--hrv)"
        intro="WHOOP's recovery score (a percentage from 0 to 100) and day strain are WHOOP's own proprietary calculations. Pulse shows them as exported and does not recompute or reinterpret them."
        right={has ? <RangePicker ds={ds} range={range} onChange={onRange} /> : undefined} />
      {has ? (
        <>
          <BaselineChart ix={ix} values={metricSeries(ix, 'recovery')} range={range} color="var(--hrv)" label="Recovery" unit="%" id="recovery" intro="Recovery score per morning, as exported by WHOOP." />
          <ChartCard id="strain" title={`Weekly strain added up to ${r1(mean(fullWeeks(weeks).map((w) => w.strain))!)} on average.`} sub="Sum of WHOOP day strain per week (Monday start)." legend={weekLegend('var(--training)', weeks)}>
            <Bars bars={weeks.map((w) => ({ key: w.week, label: fmtDate(w.week), value: w.strain ?? 0, tip: weekTip(w), partial: w.days < 7 }))} color="var(--training)" summary="Weekly WHOOP strain" yFormat={(v) => v.toFixed(0)} />
          </ChartCard>
        </>
      ) : (
        <div className="card"><h2 className="chart-title">No recovery score in this data</h2><p className="muted" style={{ marginTop: 6 }}>Recovery scores come from WHOOP exports. Apple Health does not compute one, and Pulse deliberately doesn’t invent its own: a made-up composite would look precise without being validated. Resting heart rate and HRV, which WHOOP lists among the measurements that factor into its recovery score, are on the Heart page.</p></div>
      )}
      <NotMedical />
    </div>
  )
}

// ---------------------------------------------------------------- Training
export function TrainingView({ ds, ix, range, onRange }: P) {
  const weeks = weeklyTraining(ds, range)
  const full = fullWeeks(weeks)
  const avgWeek = mean(full.map((w) => w.minutes)) ?? 0
  const recent = full.slice(-4)
  const recentAvg = mean(recent.map((w) => w.minutes)) ?? 0
  const heatFrom = range.from < addDays(range.to, -364) ? addDays(range.to, -364) : range.from
  const perDay = useMemo(() => {
    const m = new Map<string, number>()
    for (const w of ds.workouts) if (w.date >= heatFrom && w.date <= range.to) m.set(w.date, (m.get(w.date) ?? 0) + w.durationMin)
    return m
  }, [ds, heatFrom, range.to])
  const inRange = ds.workouts.filter((w) => w.date >= range.from && w.date <= range.to)
  const byType = new Map<string, { n: number; min: number }>()
  for (const w of inRange) { const t = byType.get(w.type) ?? { n: 0, min: 0 }; t.n++; t.min += w.durationMin; byType.set(w.type, t) }
  const types = [...byType].sort((a, b) => b[1].min - a[1].min)
  const vo2 = sliceRange(ix, ix.day.map((d) => d?.vo2max ?? null), range)
  const hasVo2 = vo2.some((v) => v !== null)
  const pretty = (t: string) => t.replace(/([a-z])([A-Z])/g, '$1 $2')
  return (
    <div className="stack fade-in">
      <DetailHead eyebrow="Training" title="Training" icon={Bolt} color="var(--training)"
        intro="Training load here is simply workout time per week: transparent and comparable across devices. Workouts logged by two apps at once are counted once."
        right={<RangePicker ds={ds} range={range} onChange={onRange} />} />
      <ChartCard id="cal" title={`You trained on ${perDay.size} of the ${Math.round((new Date(range.to).getTime() - new Date(heatFrom).getTime()) / 86400000) + 1} days shown.`}
        sub={heatFrom !== range.from ? 'Calendar shows the last 12 months of the selected range.' : 'Each square is a day; darker means more workout time.'}>
        <Heatmap from={heatFrom} to={range.to} values={perDay} />
      </ChartCard>
      <ChartCard id="weekly" legend={weekLegend('var(--training)', weeks)} title={`Your last ${recent.length === 1 ? 'week' : `${recent.length} full weeks`} averaged ${Math.round(recentAvg)} min of workouts a week, ${Math.abs(Math.round(recentAvg - avgWeek))} min ${signWord(recentAvg - avgWeek, 'above', 'below')} your average for this range.`}
        sub="Workout minutes per week (Monday start). The dashed line is the average full week in this range."
        table={{ columns: ['Week of', 'Minutes', 'Workouts'], rows: [...weeks].reverse().map((w) => [w.week, Math.round(w.minutes), w.workouts]), numeric: [false, true, true] }}>
        <Bars bars={weeks.map((w) => ({ key: w.week, label: fmtDate(w.week), value: w.minutes, tip: weekTip(w, ` · ${w.workouts} workouts`), partial: w.days < 7 }))}
          color="var(--training)" summary="Workout minutes per week" refLine={{ value: avgWeek, label: `avg ${Math.round(avgWeek)} min` }} />
      </ChartCard>
      <div className="grid grid-2">
        <ChartCard id="types" title={types.length ? `${pretty(types[0][0])} took the most time: ${Math.round(types[0][1].min / 60)} h over ${types[0][1].n} sessions.` : 'No workouts in this range.'} sub="Workouts in the selected range by activity type.">
          <table className="data-table">
            <thead><tr><th scope="col">Activity</th><th className="n" scope="col">Sessions</th><th className="n" scope="col">Hours</th><th className="n" scope="col"><abbr title="Average heart rate">Avg HR</abbr></th></tr></thead>
            <tbody>{types.map(([t, v]) => {
              const hr = mean(inRange.filter((w) => w.type === t).map((w) => w.avgHr ?? null))
              return <tr key={t}><td>{pretty(t)}</td><td className="n">{v.n}</td><td className="n">{(v.min / 60).toFixed(1)}</td><td className="n">{hr === null ? '–' : Math.round(hr)}</td></tr>
            })}</tbody>
          </table>
        </ChartCard>
        {hasVo2 ? (
          <ChartCard id="vo2" title={((a, b) => Math.abs(b - a) < 0.3 ? `Estimated VO₂ max held steady around ${r1(b)} mL/kg/min over this range.` : `Estimated VO₂ max moved from about ${r1(a)} to ${r1(b)} mL/kg/min over this range.`)(mean(vo2.slice(0, Math.ceil(vo2.length / 3)))!, mean(vo2.slice(-Math.ceil(vo2.length / 3)))!)}
            sub="Apple Watch estimates VO₂ max from heart rate during outdoor walks, runs and hikes; it is a sub-maximal prediction, not a lab test."
            legend={<><LegendDot color="var(--training)" label="Each estimate" /><LegendLine color="var(--training)" label="60-day average" /></>}>
            <TimeChart dates={sliceRange(ix, ix.dates, range)} height={200} summary="Estimated VO2 max" yFormat={(v) => v.toFixed(1)}
              series={[{ key: 'v', label: 'VO₂ max', values: vo2, color: 'var(--training)', kind: 'dots', fmt: (v) => `${v.toFixed(1)} mL/kg/min` },
                { key: 'v60', label: '60-day avg', values: sliceRange(ix, rollingMean(ix.day.map((d) => d?.vo2max ?? null), 60, 2), range), color: 'var(--training)', kind: 'line', fmt: (v) => v.toFixed(1) }]} />
          </ChartCard>
        ) : <div className="card"><h2 className="chart-title">No VO₂ max estimates in this export.</h2></div>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Steps
export function StepsView({ ds, ix, range, onRange }: P) {
  const values = metricSeries(ix, 'steps')
  const p = prepared(ix, values, range)
  const has = p.raw.some((v) => v !== null)
  const byWd = WEEKDAYS.map((_, k) => mean(p.raw.filter((_, i) => weekday(p.dates[i]) === k)))
  const order = [1, 2, 3, 4, 5, 6, 0]
  const top = order.reduce((a, k) => ((byWd[k] ?? 0) > (byWd[a] ?? 0) ? k : a), 1)
  const avg = mean(p.raw)
  return (
    <div className="stack fade-in">
      <DetailHead eyebrow="Activity" title="Steps" icon={Steps} color="var(--steps)"
        intro="Daily steps after de-duplication: when your phone and watch both count the same walk, each hour counts the larger of the two rather than the sum."
        right={has ? <RangePicker ds={ds} range={range} onChange={onRange} /> : undefined} />
      {has ? (
        <>
          <ChartCard id="steps" title={`You averaged ${Math.round(avg!).toLocaleString('en-US')} steps a day; ${WEEKDAY_NAMES[top]} was your most active day of the week.`}
            sub="Steps per day with 7-day average and your usual range."
            legend={<><LegendDot color="var(--steps)" label="Each day" /><LegendLine color="var(--steps)" label="7-day average" /><LegendBand color="color-mix(in srgb, var(--steps) 30%, transparent)" label="Your usual range" /></>}
            table={{ columns: ['Date', 'Steps', '7-day avg'], rows: tableRows(p.dates, [p.raw, p.r7], [(v) => Math.round(v).toLocaleString('en-US'), (v) => Math.round(v).toLocaleString('en-US')]), numeric: [false, true, true] }}>
            <TimeChart dates={p.dates} summary="Daily steps" zero yFormat={(v) => (v >= 1000 ? `${r1(v / 1000)}k` : String(v))}
              series={[{ key: 'raw', label: 'Steps', values: p.raw, color: 'var(--steps)', kind: 'dots', fmt: (v) => Math.round(v).toLocaleString('en-US') },
                { key: 'r7', label: '7-day avg', values: p.r7, color: 'var(--steps)', kind: 'line', fmt: (v) => Math.round(v).toLocaleString('en-US') }]}
              band={{ ...p.band, color: 'var(--steps)', label: 'Usual range' }} />
          </ChartCard>
          <ChartCard id="wd" title={`${WEEKDAY_NAMES[top]}s averaged ${Math.round(byWd[top]!).toLocaleString('en-US')} steps, your highest day of the week.`} sub="Average steps by day of the week in this range.">
            <Bars bars={order.map((k) => ({ key: String(k), label: WEEKDAYS[k], value: byWd[k] ?? 0 }))} color="var(--steps)" summary="Average steps by weekday" yFormat={(v) => (v >= 1000 ? `${r1(v / 1000)}k` : String(Math.round(v)))} />
          </ChartCard>
        </>
      ) : (
        <div className="card"><h2 className="chart-title">No step data in this export</h2><p className="muted" style={{ marginTop: 6 }}>WHOOP’s data export does not include step counts. Apple Health exports do.</p></div>
      )}
    </div>
  )
}

