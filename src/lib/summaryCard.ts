// Shareable summary image, drawn entirely in the browser on a <canvas>. Nothing is uploaded:
// the PNG is handed to the user as a local download (a blob: URL), and they decide where it goes.
import { fmtDate, headline, metricSeries, type Indexed, type MetricKey, type Num } from './series'
import { metricDefs } from '../views/Overview'
import type { Dataset } from '../model/types'

export type CardTheme = 'dark' | 'light'
type ColorToken = 'sleep' | 'heart' | 'hrv' | 'training' | 'steps'

/** Mirrors src/styles/tokens.css (checked by tests/summaryCard.test.ts), so the image matches the app. */
export const CARD_PALETTE: Record<CardTheme, Record<'bg' | 'surface' | 'border' | 'text' | 'text2' | 'text3' | ColorToken, string>> = {
  dark: { bg: '#121417', surface: '#1c1f23', border: 'rgba(255, 255, 255, 0.08)', text: '#eceef1', text2: '#a6adb7', text3: '#8a929d', sleep: '#9887ef', heart: '#ec6a78', hrv: '#22a9c4', training: '#43ad4f', steps: '#c99010' },
  light: { bg: '#f4f5f7', surface: '#ffffff', border: 'rgba(16, 24, 40, 0.09)', text: '#15181d', text2: '#4b5360', text3: '#5f6773', sleep: '#6a4ce2', heart: '#d63d55', hrv: '#0a87a6', training: '#1f8a2e', steps: '#a87300' },
}

export interface CardTile {
  key: MetricKey
  title: string
  /** What the number is, e.g. "Workout time, last 7 days" (as on the Overview card). */
  sub: string
  color: ColorToken
  value: string
  unit: string
  /** e.g. "+26 min vs 30-day baseline", or a note when there is no baseline yet. */
  delta: string
  spark: Num[]
}

export interface CardSpec {
  period: string
  tiles: CardTile[]
  synthetic: boolean
}

export const MAX_TILES = 6

/** The metrics that can go on a card: the same ones, with the same numbers, as the Overview. */
export function cardMetrics(ds: Dataset, ix: Indexed): { key: MetricKey; title: string }[] {
  return metricDefs(ds)
    .filter((d) => metricSeries(ix, d.key).some((v) => v !== null))
    .map((d) => ({ key: d.key, title: d.title }))
}

export function summarySpec(ds: Dataset, ix: Indexed, keys: MetricKey[]): CardSpec {
  const defs = metricDefs(ds).filter((d) => keys.includes(d.key)).slice(0, MAX_TILES)
  const tiles = defs.map((d): CardTile => {
    const h = headline(metricSeries(ix, d.key), d.kind)
    let delta = 'No 30-day baseline yet'
    if (h.delta !== null) {
      const flat = d.deltaFmt(Math.abs(h.delta)) === d.deltaFmt(0)
      delta = `${flat ? '' : h.delta > 0 ? '+' : '−'}${d.deltaFmt(Math.abs(h.delta))}${d.deltaUnit ? ` ${d.deltaUnit}` : ''} vs 30-day baseline`
    }
    return {
      key: d.key, title: d.title, sub: d.sub, color: d.color.replace(/^var\(--|\)$/g, '') as ColorToken,
      value: h.current === null ? '–' : d.fmt(h.current), unit: d.unit, delta, spark: h.spark,
    }
  })
  const last = ix.dates[ix.dates.length - 1]
  const first = ix.dates[Math.max(0, ix.dates.length - 7)]
  const period = last ? `${fmtDate(first)} – ${fmtDate(last, { month: 'short', day: 'numeric', year: 'numeric' })}` : ''
  return { period, tiles, synthetic: ds.synthetic }
}

export const CARD_W = 1200
export const CARD_H = 630

/** Draws the card at CARD_W × CARD_H logical pixels (the caller scales the context for sharpness). */
export function drawSummaryCard(ctx: CanvasRenderingContext2D, spec: CardSpec, theme: CardTheme) {
  const c = CARD_PALETTE[theme]
  const sans = (w: number, s: number) => `${w} ${s}px Inter, system-ui, sans-serif`
  const mono = (w: number, s: number) => `${w} ${s}px "JetBrains Mono", ui-monospace, monospace`
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = c.bg
  ctx.fillRect(0, 0, CARD_W, CARD_H)

  // Header: logo mark, name, subtitle, period.
  const P = 56
  roundRect(ctx, P, 48, 40, 40, 11); ctx.fillStyle = c.surface; ctx.fill(); ctx.strokeStyle = c.border; ctx.lineWidth = 1; ctx.stroke()
  ctx.save(); ctx.translate(P, 48); ctx.scale(40 / 32, 40 / 32)
  ctx.beginPath(); ctx.moveTo(5, 17); ctx.lineTo(10, 17); ctx.lineTo(12.5, 11); ctx.lineTo(16.5, 23); ctx.lineTo(19.5, 14); ctx.lineTo(21.5, 17); ctx.lineTo(27, 17)
  ctx.strokeStyle = c.heart; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore()
  ctx.fillStyle = c.text; ctx.font = sans(600, 24); ctx.fillText('Pulse', P + 54, 76)
  ctx.fillStyle = c.text2; ctx.font = sans(400, 18)
  ctx.textAlign = 'right'; ctx.fillText(spec.period, CARD_W - P, 66)
  ctx.fillStyle = c.text3; ctx.font = sans(400, 15); ctx.fillText('Last 7 days vs the 30 days before', CARD_W - P, 90)
  ctx.textAlign = 'left'

  // Tiles: up to 3 per row, 1–2 rows, filling the space between header and footer.
  const n = spec.tiles.length
  const cols = Math.min(3, Math.max(1, n)), rows = Math.max(1, Math.ceil(n / 3))
  const top = 126, bottom = CARD_H - 84, gap = 20
  const tw = (CARD_W - 2 * P - gap * (cols - 1)) / cols
  const th = (bottom - top - gap * (rows - 1)) / rows
  spec.tiles.forEach((t, i) => {
    const x = P + (i % cols) * (tw + gap), y = top + Math.floor(i / cols) * (th + gap)
    const col = c[t.color]
    roundRect(ctx, x, y, tw, th, 18); ctx.fillStyle = c.surface; ctx.fill(); ctx.strokeStyle = c.border; ctx.lineWidth = 1; ctx.stroke()
    const pad = 24
    ctx.beginPath(); ctx.arc(x + pad + 5, y + pad + 9, 5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill()
    ctx.fillStyle = c.text; ctx.font = sans(600, 17); ctx.fillText(fit(ctx, t.title, tw - pad * 2 - 18), x + pad + 18, y + pad + 15)
    // The tile's subtitle goes on the right of the title when there's room, as on the Overview cards.
    const titleW = ctx.measureText(t.title).width
    ctx.font = sans(400, 14); ctx.fillStyle = c.text3
    const room = tw - pad * 2 - 18 - titleW - 16
    if (room > 90) { ctx.textAlign = 'right'; ctx.fillText(fit(ctx, t.sub, room), x + tw - pad, y + pad + 15); ctx.textAlign = 'left' }
    const big = rows === 1 ? 64 : 48
    const vy = y + pad + 30 + big
    ctx.font = mono(600, big); ctx.fillStyle = c.text; ctx.fillText(t.value, x + pad, vy)
    const vw = ctx.measureText(t.value).width
    ctx.font = sans(400, 17); ctx.fillStyle = c.text2; ctx.fillText(t.unit, x + pad + vw + 10, vy)
    ctx.font = sans(400, 15); ctx.fillStyle = c.text2; ctx.fillText(fit(ctx, t.delta, tw - pad * 2), x + pad, y + th - pad)
    // Sparkline of the last 30 days, between the value and the delta line.
    const sx = x + pad, sw = tw - pad * 2, sy0 = vy + 18, sy1 = y + th - pad - 26
    if (sy1 - sy0 > 14) sparkline(ctx, t.spark, sx, sy0, sw, sy1 - sy0, col)
  })

  // Footer: provenance and the medical-device note, always present.
  ctx.font = sans(400, 15); ctx.fillStyle = c.text3
  ctx.fillText('Made on-device with Pulse. Not a medical device.', P, CARD_H - 40)
  if (spec.synthetic) {
    const label = 'Synthetic demo data, not a real person'
    ctx.font = sans(500, 14)
    const w = ctx.measureText(label).width + 24
    roundRect(ctx, CARD_W - P - w, CARD_H - 62, w, 32, 16); ctx.fillStyle = theme === 'dark' ? 'rgba(224,166,58,0.16)' : 'rgba(131,82,0,0.1)'; ctx.fill()
    ctx.fillStyle = theme === 'dark' ? '#e0a63a' : '#835200'; ctx.textAlign = 'right'; ctx.fillText(label, CARD_W - P - 12, CARD_H - 41); ctx.textAlign = 'left'
  }
}

function sparkline(ctx: CanvasRenderingContext2D, vals: Num[], x: number, y: number, w: number, h: number, color: string) {
  const pts = vals.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null)
  if (pts.length < 2) return
  let lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]))
  if (hi - lo < 1e-9) { lo -= 1; hi += 1 }
  const X = (i: number) => x + (i / Math.max(1, vals.length - 1)) * w
  const Y = (v: number) => y + h - ((v - lo) / (hi - lo)) * h
  ctx.beginPath()
  pts.forEach(([i, v], k) => (k ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))))
  ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke()
  const [li, lv] = pts[pts.length - 1]
  ctx.beginPath(); ctx.arc(X(li), Y(lv), 4, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill()
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
}

/** Shortens text with an ellipsis so it never runs out of its tile. */
export function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text
  let s = text
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1)
  return `${s.trimEnd()}…`
}

/** Waits for the bundled fonts so the first draw doesn't fall back to a system face. */
export async function loadCardFonts() {
  if (!('fonts' in document)) return
  await Promise.all(['400 16px Inter', '500 16px Inter', '600 16px Inter', '600 16px "JetBrains Mono"'].map((f) => document.fonts.load(f).catch(() => [])))
}
