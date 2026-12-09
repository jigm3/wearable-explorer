import { useEffect, useMemo, useRef, useState } from 'react'
import { Back, Download } from '../components/Icons'
import type { Dataset } from '../model/types'
import type { Indexed, MetricKey } from '../lib/series'
import { CARD_H, CARD_W, MAX_TILES, cardMetrics, drawSummaryCard, loadCardFonts, summarySpec, type CardTheme } from '../lib/summaryCard'
import { href } from '../state/router'

const SCALE = 2 // 2400 × 1260 px: sharp on high-density screens and in chat apps

export function SummaryCardView({ ds, ix, appTheme }: { ds: Dataset; ix: Indexed; appTheme: CardTheme }) {
  const options = useMemo(() => cardMetrics(ds, ix), [ds, ix])
  const [picked, setPicked] = useState<MetricKey[]>(() => options.slice(0, MAX_TILES).map((o) => o.key))
  const [theme, setTheme] = useState<CardTheme>(appTheme)
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const spec = useMemo(() => summarySpec(ds, ix, picked), [ds, ix, picked])

  useEffect(() => { loadCardFonts().then(() => setReady(true)) }, [])
  useEffect(() => {
    const cv = canvas.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx || !ready) return
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0)
    drawSummaryCard(ctx, spec, theme)
  }, [spec, theme, ready])

  const toggle = (k: MetricKey) => setPicked((p) => {
    if (p.includes(k)) return p.length > 1 ? p.filter((x) => x !== k) : p
    return p.length >= MAX_TILES ? p : [...p, k]
  })

  const download = () => {
    canvas.current?.toBlob((blob) => {
      if (!blob) { setStatus('Your browser could not create the image.'); return }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `pulse-summary-${ix.dates[ix.dates.length - 1] ?? 'card'}.png`
      document.body.append(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setStatus(`Saved ${a.download} to your downloads.`)
    }, 'image/png')
  }

  const description = `Summary image for ${spec.period}: ${spec.tiles.map((t) => `${t.title} ${t.value}${t.unit ? ` ${t.unit}` : ''}, ${t.delta}`).join('; ')}.`

  return (
    <div className="stack fade-in">
      <div className="page-head">
        <div>
          <a className="back-link" href={href('baseline')}><Back size={16} /> Baseline</a>
          <h1 style={{ marginTop: 8 }}>Summary image</h1>
          <p>Choose up to {MAX_TILES} metrics for a picture of your last 7 days. The image is drawn in this browser and saved straight to your device; Pulse never uploads it. Think before sharing it: it is health data.</p>
        </div>
      </div>
      <div className="summary-layout">
        <section className="card summary-controls" aria-label="Image options">
          <fieldset>
            <legend>Metrics <span className="muted">({picked.length} of {MAX_TILES})</span></legend>
            {options.map((o) => (
              <label key={o.key} className="check">
                <input type="checkbox" checked={picked.includes(o.key)} onChange={() => toggle(o.key)}
                  disabled={(!picked.includes(o.key) && picked.length >= MAX_TILES) || (picked.includes(o.key) && picked.length === 1)} />
                {o.title}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Theme</legend>
            <div className="seg" role="group" aria-label="Image theme">
              {(['dark', 'light'] as const).map((t) => (
                <button key={t} aria-pressed={theme === t} className={theme === t ? 'on' : ''} onClick={() => setTheme(t)}>{t === 'dark' ? 'Dark' : 'Light'}</button>
              ))}
            </div>
          </fieldset>
          <button className="btn btn-primary" onClick={download} disabled={!ready}><Download size={16} /> Download PNG</button>
          <p className="muted summary-status" role="status">{status}</p>
        </section>
        <div className="summary-preview">
          <canvas ref={canvas} width={CARD_W * SCALE} height={CARD_H * SCALE} role="img" aria-label={description} />
        </div>
      </div>
    </div>
  )
}
