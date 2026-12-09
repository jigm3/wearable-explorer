import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import type { Dataset, EcgRecording } from '../model/types'
import { detectQrs } from '../ecg/panTompkins'
import { ecgMetrics } from '../ecg/metrics'
import { matchBeats } from '../ecg/evaluate'
import { parseEcgCsv } from '../parsers/ecgCsv'
import { makeSyntheticEcg } from '../synthetic/generator'
import { ChartCard, LegendDot } from '../charts/ChartCard'
import { useWidth } from '../charts/core'
import { Info, Upload, Wave } from '../components/Icons'
import { NotMedical } from './common'
import { href } from '../state/router'
import summary from '../ecg/validation-summary.json'

/** A recording plus, for MIT-BIH excerpts, the reference beat annotations. */
interface Trace {
  key: string
  title: string
  detail: string
  fs: number
  /** Microvolts. */
  samples: ArrayLike<number>
  reference?: number[]
  synthetic?: boolean
}

const EXCERPTS = [
  { record: '100', title: 'MIT-BIH record 100', load: () => import('../ecg/excerpts/100.json') },
  { record: '119', title: 'MIT-BIH record 119', load: () => import('../ecg/excerpts/119.json') },
  { record: '208', title: 'MIT-BIH record 208', load: () => import('../ecg/excerpts/208.json') },
]

function fromRecording(r: EcgRecording, synthetic: boolean): Trace {
  const when = r.recordedAt ? new Date(r.recordedAt) : null
  return {
    key: `ds:${r.id}`, title: when && !Number.isNaN(+when) ? `Recording ${when.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : r.id,
    detail: `${r.lead}, ${r.sampleRateHz} Hz, ${(r.samples.length / r.sampleRateHz).toFixed(0)} s${synthetic ? ' · synthetic' : ''}`,
    fs: r.sampleRateHz, samples: r.samples, synthetic,
  }
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

/** Canvas ECG trace on a light grid, with detected beats and (optionally) reference beats. */
function TraceCanvas({ trace, peaks, viewS, startS, onPan }: { trace: Trace; peaks: number[]; viewS: number; startS: number; onPan: (s: number) => void }) {
  const [wrap, width] = useWidth<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [themeTick, setThemeTick] = useState(0)
  const height = 240
  const durS = trace.samples.length / trace.fs

  useEffect(() => {
    const mo = new MutationObserver(() => setThemeTick((t) => t + 1))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => mo.disconnect()
  }, [])

  // Vertical scale: robust range of the whole recording so panning does not rescale.
  const [lo, hi] = useMemo(() => {
    const s = Array.from(trace.samples).sort((a, b) => a - b)
    const q = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]
    const a = q(0.001), b = q(0.999), pad = (b - a) * 0.12 || 100
    return [a - pad, b + pad]
  }, [trace])

  useEffect(() => {
    const c = canvas.current
    if (!c || !width) return
    const dpr = window.devicePixelRatio || 1
    c.width = Math.round(width * dpr); c.height = Math.round(height * dpr)
    const g = c.getContext('2d')
    if (!g) return
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, width, height)
    const x = (t: number) => ((t - startS) / viewS) * width
    const y = (v: number) => height - ((v - lo) / (hi - lo)) * height
    // ECG-paper style grid: minor every 0.2 s / 0.5 mV, major every 1 s / 1 mV (thin, recessive).
    g.lineWidth = 1
    for (const [step, color] of [[0.2, css('--grid')], [1, css('--border-strong')]] as const) {
      if (width / (viewS / step) < 8) continue // lines closer than 8 px become a blur
      g.strokeStyle = color
      g.beginPath()
      for (let t = Math.ceil(startS / step) * step; t <= startS + viewS; t += step) { const px = Math.round(x(t)) + 0.5; g.moveTo(px, 0); g.lineTo(px, height) }
      const vStep = step === 1 ? 1000 : 500
      for (let v = Math.ceil(lo / vStep) * vStep; v <= hi; v += vStep) { const py = Math.round(y(v)) + 0.5; g.moveTo(0, py); g.lineTo(width, py) }
      g.stroke()
    }
    // Trace.
    const i0 = Math.max(0, Math.floor(startS * trace.fs)), i1 = Math.min(trace.samples.length, Math.ceil((startS + viewS) * trace.fs) + 1)
    g.strokeStyle = css('--text'); g.lineWidth = 1.4; g.lineJoin = 'round'
    g.beginPath()
    const stride = Math.max(1, Math.floor((i1 - i0) / (width * 3)))
    for (let i = i0; i < i1; i += stride) {
      const px = x(i / trace.fs)
      if (stride > 1) { // min/max per bucket so peaks survive decimation
        let mn = Infinity, mx = -Infinity
        for (let j = i; j < Math.min(i1, i + stride); j++) { mn = Math.min(mn, trace.samples[j]); mx = Math.max(mx, trace.samples[j]) }
        if (i === i0) g.moveTo(px, y(mn)); g.lineTo(px, y(mn)); g.lineTo(px, y(mx))
      } else if (i === i0) g.moveTo(px, y(trace.samples[i])); else g.lineTo(px, y(trace.samples[i]))
    }
    g.stroke()
    // Reference beats (MIT-BIH): small ticks along the bottom.
    if (trace.reference) {
      g.strokeStyle = css('--text-3'); g.lineWidth = 2
      g.beginPath()
      for (const r of trace.reference) { const t = r / trace.fs; if (t < startS || t > startS + viewS) continue; const px = x(t); g.moveTo(px, height - 14); g.lineTo(px, height - 2) }
      g.stroke()
    }
    // Detected beats: dots above each R peak with a surface ring.
    const heart = css('--heart'), surface = css('--surface')
    for (const p of peaks) {
      const t = p / trace.fs
      if (t < startS || t > startS + viewS) continue
      const px = x(t)
      g.beginPath(); g.arc(px, 10, 5, 0, Math.PI * 2); g.fillStyle = surface; g.fill()
      g.beginPath(); g.arc(px, 10, 4, 0, Math.PI * 2); g.fillStyle = heart; g.fill()
    }
    if (hover !== null) {
      const px = x(hover)
      g.strokeStyle = css('--text-2'); g.lineWidth = 1; g.setLineDash([3, 3])
      g.beginPath(); g.moveTo(px + 0.5, 0); g.lineTo(px + 0.5, height); g.stroke(); g.setLineDash([])
    }
  }, [trace, peaks, viewS, startS, width, lo, hi, hover, themeTick])

  const tAt = (clientX: number) => {
    const r = canvas.current!.getBoundingClientRect()
    return startS + ((clientX - r.left) / r.width) * viewS
  }
  const nearest = hover === null ? null : peaks.reduce<number | null>((best, p) => (best === null || Math.abs(p / trace.fs - hover) < Math.abs(best / trace.fs - hover) ? p : best), null)
  const idx = nearest === null ? -1 : peaks.indexOf(nearest)
  const rrPrev = idx > 0 ? ((peaks[idx] - peaks[idx - 1]) / trace.fs) * 1000 : null
  const drag = useRef<{ x: number; s: number } | null>(null)

  return (
    <div className="ecg-trace" ref={wrap}>
      <canvas ref={canvas} style={{ width: '100%', height }} tabIndex={0}
        role="img" aria-label={`ECG trace from ${startS.toFixed(1)} to ${(startS + viewS).toFixed(1)} seconds of ${durS.toFixed(0)}. ${peaks.length} beats detected. Use the left and right arrow keys to move through the recording.`}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') { onPan(startS + viewS / 4); e.preventDefault() }
          if (e.key === 'ArrowLeft') { onPan(startS - viewS / 4); e.preventDefault() }
          if (e.key === 'Home') { onPan(0); e.preventDefault() }
          if (e.key === 'End') { onPan(durS); e.preventDefault() }
        }}
        onPointerDown={(e) => { drag.current = { x: e.clientX, s: startS }; (e.target as HTMLElement).setPointerCapture(e.pointerId) }}
        onPointerMove={(e) => {
          if (drag.current) { const r = canvas.current!.getBoundingClientRect(); onPan(drag.current.s - ((e.clientX - drag.current.x) / r.width) * viewS) }
          setHover(tAt(e.clientX))
        }}
        onPointerUp={() => { drag.current = null }}
        onPointerLeave={() => { drag.current = null; setHover(null) }} />
      {hover !== null && nearest !== null && (
        <div className="tooltip ecg-tip" style={{ left: `${Math.min(86, Math.max(14, ((hover - startS) / viewS) * 100))}%` }} role="status">
          <div className="num">{hover.toFixed(2)} s</div>
          <div>Beat {idx + 1} at {(nearest / trace.fs).toFixed(2)} s</div>
          {rrPrev !== null && <div>RR {Math.round(rrPrev)} ms · {Math.round(60000 / rrPrev)} bpm</div>}
        </div>
      )}
    </div>
  )
}

/** RR interval for each beat: a tachogram. Premature beats show as a short interval then a long one. */
function Tachogram({ rr, excludedTol }: { rr: number[]; excludedTol: number }) {
  const [wrap, width] = useWidth<HTMLDivElement>()
  const h = 140, pad = { l: 44, r: 8, t: 8, b: 22 }
  const [hover, setHover] = useState<number | null>(null)
  if (!rr.length) return <div ref={wrap} />
  const sorted = [...rr].sort((a, b) => a - b)
  const med = sorted[Math.floor(sorted.length / 2)]
  const mn = Math.min(...rr, med * (1 - excludedTol)) * 0.95, mx = Math.max(...rr, med * (1 + excludedTol)) * 1.05
  const W = Math.max(0, width - pad.l - pad.r), H = h - pad.t - pad.b
  const x = (i: number) => pad.l + (rr.length === 1 ? W / 2 : (i / (rr.length - 1)) * W)
  const y = (v: number) => pad.t + H - ((v - mn) / (mx - mn)) * H
  const ticks = [mn, (mn + mx) / 2, mx].map((v) => Math.round(v / 50) * 50)
  return (
    <div ref={wrap} className="chart-wrap" onMouseLeave={() => setHover(null)}
      onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.round(((e.clientX - r.left - pad.l) / W) * (rr.length - 1)); setHover(i >= 0 && i < rr.length ? i : null) }}>
      {width > 0 && (
        <svg width={width} height={h} role="img" aria-label={`RR interval of each of ${rr.length} beat pairs, from ${Math.round(sorted[0])} to ${Math.round(sorted[sorted.length - 1])} ms.`}>
          <rect x={pad.l} width={W} y={y(med * (1 + excludedTol))} height={y(med * (1 - excludedTol)) - y(med * (1 + excludedTol))} fill="var(--heart-soft)" />
          {ticks.map((t) => <g key={t}><line className="gridline" x1={pad.l} x2={pad.l + W} y1={y(t)} y2={y(t)} /><text x={pad.l - 6} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
          <text x={pad.l} y={h - 4}>first beat</text>
          <text x={pad.l + W} y={h - 4} textAnchor="end">last beat</text>
          <path d={rr.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('')} fill="none" stroke="var(--heart)" strokeWidth={2} strokeLinejoin="round" opacity={0.5} />
          {rr.map((v, i) => {
            const off = Math.abs(v - med) > excludedTol * med
            return <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 6 : 4} fill={off ? 'var(--surface)' : 'var(--heart)'} stroke={off ? 'var(--heart)' : 'var(--surface)'} strokeWidth={2} />
          })}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + H} stroke="var(--text-3)" strokeDasharray="3 3" />}
        </svg>
      )}
      {hover !== null && (
        <div className="tooltip" style={{ left: `${Math.min(86, Math.max(14, (x(hover) / width) * 100))}%`, top: 0 }} role="status">
          <div>Interval {hover + 1}</div><div className="num">{Math.round(rr[hover])} ms</div>
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub?: string }) {
  return (
    <div className="ecg-stat">
      <div className="ecg-stat-label">{label}</div>
      <div className="ecg-stat-value num">{value}{unit && <span className="unit">{unit}</span>}</div>
      {sub && <div className="ecg-stat-sub">{sub}</div>}
    </div>
  )
}

export function EcgLabView({ ds }: { ds: Dataset | null }) {
  const own = useMemo(() => (ds?.ecgs ?? []).map((r) => fromRecording(r, ds!.synthetic)), [ds])
  const demo = useMemo<Trace[]>(() => own.length ? [] : [64, 96].map((hr, i) => {
    const syn = makeSyntheticEcg(101 + i, hr, undefined, i ? { ectopicEvery: 5 } : {})
    const rec = parseEcgCsv(syn.csv, `synthetic-${i}`)
    return { key: `syn:${i}`, title: i ? 'Synthetic: 96 bpm with early beats' : 'Synthetic: 64 bpm', detail: 'Generated in this browser · not a real person', fs: rec.sampleRateHz, samples: rec.samples, synthetic: true }
  }), [own.length])
  const [uploaded, setUploaded] = useState<Trace[]>([])
  const [mit, setMit] = useState<Record<string, Trace>>({})
  const [sel, setSel] = useState<string>('')
  const [err, setErr] = useState<string | null>(null)
  const [viewS, setViewS] = useState(() => (typeof matchMedia !== 'undefined' && matchMedia('(max-width: 640px)').matches ? 5 : 10))
  const [startS, setStartS] = useState(0)

  const options = [...uploaded, ...own, ...demo]
  const trace = mit[sel] ?? options.find((o) => o.key === sel) ?? options[0]

  const pick = async (key: string) => {
    setErr(null); setStartS(0)
    if (key.startsWith('mit:') && !mit[key]) {
      const ex = EXCERPTS.find((e) => `mit:${e.record}` === key)!
      const j = (await ex.load()).default
      setMit((m) => ({ ...m, [key]: { key, title: ex.title, detail: `${j.label} · ${j.lead}, ${j.fs} Hz, 60 s from ${j.startS} s · reference beats shown as ticks`, fs: j.fs, samples: j.samples, reference: j.beats } }))
    }
    setSel(key)
  }

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      if (f.size > 20_000_000) throw new Error('That file is larger than 20 MB, which is far bigger than a 30-second ECG. Choose one of the CSV files in the electrocardiograms folder of your export.')
      const rec = parseEcgCsv(await f.text(), f.name)
      const t = { ...fromRecording(rec, false), key: `up:${f.name}:${Date.now()}`, title: f.name }
      setUploaded((u) => [t, ...u]); setSel(t.key); setStartS(0); setErr(null)
    } catch (x) { setErr(`${f.name}: ${(x as Error).message}`) }
  }

  const result = useMemo(() => {
    if (!trace) return null
    const t0 = performance.now()
    const { peaks } = detectQrs(trace.samples, trace.fs)
    const metrics = ecgMetrics(peaks, trace.fs, trace.samples.length)
    const agreement = trace.reference ? matchBeats(trace.reference, peaks, trace.fs) : null
    return { peaks, metrics, agreement, ms: performance.now() - t0 }
  }, [trace])

  const durS = trace ? trace.samples.length / trace.fs : 0
  const view = Math.min(viewS, durS)
  const start = Math.max(0, Math.min(startS, durS - view))
  const m = result?.metrics
  const fmt = (v: number | null | undefined, d = 0) => (v === null || v === undefined ? '—' : v.toFixed(d))

  return (
    <div className="fade-in ecg-lab">
      <header className="page-head">
        <div>
          <p className="eyebrow">ECG lab</p>
          <h1>Find every heartbeat in an ECG</h1>
          <p>Pulse runs the Pan–Tompkins beat detector on a single-lead recording, right here in your browser, and works out heart rate and beat-to-beat variability. It does not classify rhythms.</p>
        </div>
      </header>

      <div className="card ecg-sources">
        <label className="select-label">Recording
          <select value={trace?.key && !trace.key.startsWith('mit:') ? trace.key : sel} onChange={(e) => pick(e.target.value)}>
            {options.length > 0 && <optgroup label={own.length ? 'Your recordings' : 'Synthetic (generated here)'}>
              {options.map((o) => <option key={o.key} value={o.key}>{o.title}</option>)}
            </optgroup>}
            <optgroup label="Real reference recordings (MIT-BIH, public)">
              {EXCERPTS.map((e) => <option key={e.record} value={`mit:${e.record}`}>{e.title}</option>)}
            </optgroup>
          </select>
        </label>
        <label className="btn ecg-upload"><Upload /> Open an ECG CSV
          <input type="file" accept=".csv,text/csv" onChange={onFile} className="sr-only" />
        </label>
        <p className="muted ecg-hint">Apple Health exports keep each ECG as a CSV in <code>electrocardiograms/</code>. Files are read in this browser and never uploaded.</p>
      </div>
      {err && <div className="note error-box" role="alert"><Info /> <span>{err}</span></div>}

      {trace && result && m && (
        <>
          <div className="ecg-stats" aria-live="polite">
            <Stat label="Heart rate" value={fmt(m.hrBpm)} unit="bpm" sub={`${m.beats} beats in ${durS.toFixed(0)} s`} />
            <Stat label="Mean RR interval" value={fmt(m.meanRrMs)} unit="ms" sub="time between beats" />
            <Stat label="SDNN" value={fmt(m.sdnnMs, 1)} unit="ms" sub="spread of normal intervals" />
            <Stat label="RMSSD" value={fmt(m.rmssdMs, 1)} unit="ms" sub="beat-to-beat change" />
            <Stat label="Left out of HRV" value={String(m.excluded)} unit={m.excluded === 1 ? 'interval' : 'intervals'} sub=">20% from the median RR" />
          </div>

          <ChartCard id="trace"
            title={`${trace.title}: ${m.beats} beats found, average ${fmt(m.hrBpm)} bpm.`}
            sub={<>{trace.detail}. {result.agreement && <strong>Agreement with the reference annotations: {result.agreement.tp} of {result.agreement.tp + result.agreement.fn} beats found, {result.agreement.fp} false.</strong>} Drag or use the arrow keys to move; detection took {Math.max(1, Math.round(result.ms))} ms.</>}
            legend={<><LegendDot color="var(--heart)" label="Beat found by Pulse" />{trace.reference && <span><i className="swatch" style={{ background: 'var(--text-3)', width: 3, height: 12 }} />Reference beat (cardiologist-annotated)</span>}</>}
            actions={<div className="seg" role="group" aria-label="Zoom">
              {[5, 10, 30].filter((s) => s <= Math.max(5, durS)).map((s) => <button key={s} className={view === Math.min(s, durS) ? 'on' : ''} aria-pressed={view === Math.min(s, durS)} onClick={() => setViewS(s)}>{s} s</button>)}
              {durS > 30 && <button className={view === durS ? 'on' : ''} aria-pressed={view === durS} onClick={() => setViewS(durS)}>All</button>}
            </div>}
            table={{ columns: ['Beat', 'Time (s)', 'RR before (ms)'], rows: result.peaks.map((p, i) => [i + 1, (p / trace.fs).toFixed(3), i ? Math.round(((p - result.peaks[i - 1]) / trace.fs) * 1000) : '—']), numeric: [true, true, true] }}>
            <TraceCanvas trace={trace} peaks={result.peaks} viewS={view} startS={start} onPan={(s) => setStartS(Math.max(0, Math.min(durS - view, s)))} />
            {durS > view && (
              <input className="ecg-scroll" type="range" min={0} max={durS - view} step={0.1} value={start} aria-label="Position in recording (seconds)"
                onChange={(e) => setStartS(Number(e.target.value))} />
            )}
          </ChartCard>

          <ChartCard id="rr"
            title={m.excluded ? `${m.excluded} of ${m.rrMs.length} intervals sit more than 20% from the typical interval; HRV leaves them out.` : `All ${m.rrMs.length} intervals are within 20% of the typical interval.`}
            sub="Each dot is the time from one beat to the next. The shaded band is ±20% of the median; hollow dots fall outside it (an early beat shows as a short interval followed by a long one)."
            legend={<><LegendDot color="var(--heart)" label="Interval used for HRV" /><span><i className="swatch" style={{ background: 'transparent', border: '2px solid var(--heart)', borderRadius: 99, width: 8, height: 8 }} />Left out</span></>}>
            <Tachogram rr={m.rrMs} excludedTol={0.2} />
          </ChartCard>
        </>
      )}

      <section className="card ecg-validation">
        <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
          <span className="explain-icon" style={{ ['--accent' as string]: 'var(--heart)' }}><Wave /></span>
          <div>
            <h2>How accurate is the beat detector?</h2>
            <p className="muted">On {summary.records} recordings from the MIT-BIH Arrhythmia Database ({summary.referenceBeats.toLocaleString()} cardiologist-annotated beats, including many premature and abnormal beats), Pulse found <strong className="num">{(summary.se * 100).toFixed(2)}%</strong> of beats (sensitivity), and <strong className="num">{(summary.ppv * 100).toFixed(2)}%</strong> of its detections were real beats (positive predictive value), counting a match within {summary.windowMs} ms and leaving out ventricular flutter and fibrillation episodes, as the standard (EC57) evaluation does. Full method and per-record results: <code>docs/ECG-VALIDATION.md</code>. Watch ECGs differ from these lab recordings, so treat this as a check of the algorithm, not of your device.</p>
          </div>
        </div>
      </section>

      <NotMedical>
        Pulse is not a medical device. It counts beats and measures the time between them; it does not detect or rule out atrial fibrillation or any other condition. For that, use your device’s own ECG feature, if it has one, or see a clinician. See <a href={href('learn')}>how wearables measure</a> for why 30-second HRV is noisy.
      </NotMedical>
    </div>
  )
}
