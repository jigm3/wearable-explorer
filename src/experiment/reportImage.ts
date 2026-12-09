// The experiment report as a PNG, drawn in the browser on a <canvas> and handed over as a local
// download (a blob: URL). Nothing is uploaded.
import { CARD_PALETTE, fit, loadCardFonts, roundRect, type CardTheme } from '../lib/summaryCard'
import { fmtDate } from '../lib/series'
import { niceTicks } from '../charts/core'
import type { AnalysisResult } from './analysis'
import { endDate } from './design'
import type { Experiment } from './protocol'
import { inSentence, outcomeById } from './templates'
import { VERDICT_TITLE, evidenceStrength, fmtP, signedAmount, verdictText } from './words'

export const REPORT_W = 1200
export const REPORT_H = 1200

/** Mirrors --plan-a / --plan-b in src/styles/tokens.css. */
export const PLAN_PALETTE: Record<CardTheme, { a: string; b: string; aSoft: string }> = {
  dark: { a: '#7aa2ff', b: '#8a929d', aSoft: 'rgba(122, 162, 255, 0.16)' },
  light: { a: '#2f5fd0', b: '#6b7280', aSoft: 'rgba(47, 95, 208, 0.1)' },
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const words = text.split(' ')
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const t = line ? `${line} ${w}` : w
    if (ctx.measureText(t).width > max && line) { lines.push(line); line = w } else line = t
  }
  if (line) lines.push(line)
  return lines
}

export function drawReport(ctx: CanvasRenderingContext2D, e: Experiment, r: AnalysisResult, theme: CardTheme) {
  const c = CARD_PALETTE[theme], pl = PLAN_PALETTE[theme]
  const p = e.protocol
  const o = outcomeById(p.outcome.id)!
  const sans = (w: number, s: number) => `${w} ${s}px Inter, system-ui, sans-serif`
  const mono = (w: number, s: number) => `${w} ${s}px "JetBrains Mono", ui-monospace, monospace`
  const P = 64, W = REPORT_W - 2 * P
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'
  ctx.fillStyle = c.bg; ctx.fillRect(0, 0, REPORT_W, REPORT_H)

  // Header
  roundRect(ctx, P, 52, 40, 40, 11); ctx.fillStyle = c.surface; ctx.fill(); ctx.strokeStyle = c.border; ctx.lineWidth = 1; ctx.stroke()
  ctx.save(); ctx.translate(P, 52); ctx.scale(40 / 32, 40 / 32)
  ctx.beginPath(); ctx.moveTo(5, 17); ctx.lineTo(10, 17); ctx.lineTo(12.5, 11); ctx.lineTo(16.5, 23); ctx.lineTo(19.5, 14); ctx.lineTo(21.5, 17); ctx.lineTo(27, 17)
  ctx.strokeStyle = c.heart; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore()
  ctx.fillStyle = c.text; ctx.font = sans(600, 24); ctx.fillText('Pulse experiment report', P + 54, 80)
  ctx.textAlign = 'right'; ctx.fillStyle = c.text2; ctx.font = sans(400, 18)
  ctx.fillText(`${fmtDate(p.design.startDate, { month: 'short', day: 'numeric' })} – ${fmtDate(endDate(p.design), { month: 'short', day: 'numeric', year: 'numeric' })}`, REPORT_W - P, 80)
  ctx.textAlign = 'left'

  // Question
  let y = 164
  ctx.fillStyle = c.text; ctx.font = sans(600, 38)
  for (const l of wrap(ctx, `Does “${p.habit.change.toLowerCase()}” change my ${inSentence(p.outcome.name)}?`, W)) { ctx.fillText(l, P, y); y += 48 }
  ctx.fillStyle = c.text2; ctx.font = sans(400, 19)
  ctx.fillText(fit(ctx, `Plan A: ${p.habit.change}   ·   Plan B: ${p.habit.usual}`, W), P, y + 4)
  y += 52

  // Verdict card
  const vh = 330
  roundRect(ctx, P, y, W, vh, 22); ctx.fillStyle = c.surface; ctx.fill(); ctx.strokeStyle = c.border; ctx.stroke()
  const pad = 32
  ctx.fillStyle = c.text3; ctx.font = sans(600, 14); ctx.fillText(r.exploratory ? 'THE ANSWER (EXPLORATORY)' : 'THE ANSWER', P + pad, y + 44)
  ctx.fillStyle = c.text; ctx.font = sans(600, 34); ctx.fillText(VERDICT_TITLE[r.verdict], P + pad, y + 88)
  // Evidence meter
  const { level: lvl, label: strengthLabel } = evidenceStrength(r)
  for (let k = 0; k < 3; k++) {
    roundRect(ctx, REPORT_W - P - pad - 3 * 34 + k * 34, y + 66, 28, 10, 5)
    ctx.fillStyle = k < lvl ? c.text : c.border; ctx.fill()
  }
  ctx.textAlign = 'right'; ctx.fillStyle = c.text3; ctx.font = sans(400, 14); ctx.fillText('strength of evidence', REPORT_W - P - pad, y + 50)
  ctx.fillStyle = c.text2; ctx.font = sans(600, 15); ctx.fillText(strengthLabel, REPORT_W - P - pad, y + 100); ctx.textAlign = 'left'
  ctx.fillStyle = c.text2; ctx.font = sans(400, 19)
  let ty = y + 130
  for (const l of wrap(ctx, verdictText(p, r), W - 2 * pad).slice(0, 5)) { ctx.fillText(l, P + pad, ty); ty += 28 }
  const t = r.primary
  if (t && t.ci) {
    const stats: [string, string][] = [
      ['Average A − B', `${signedAmount(p, t.estimate)} ${o.unitWord}`],
      ['95% interval', `${signedAmount(p, t.ci[0])} to ${signedAmount(p, t.ci[1])}`],
      [t.pUncorrected !== undefined ? 'p (corrected, 2 outcomes)' : 'p-value', fmtP(t.p)],
      ['Pairs', `${t.n} of ${p.design.pairs}`],
    ]
    const sw = (W - 2 * pad) / 4
    stats.forEach(([k, v], i) => {
      ctx.fillStyle = c.text3; ctx.font = sans(400, 14); ctx.fillText(k, P + pad + i * sw, y + vh - 54)
      ctx.fillStyle = c.text; ctx.font = mono(600, 22); ctx.fillText(fit(ctx, v, sw - 12), P + pad + i * sw, y + vh - 24)
    })
  }
  y += vh + 28

  // Pair differences chart
  const ch = 330
  roundRect(ctx, P, y, W, ch, 22); ctx.fillStyle = c.surface; ctx.fill(); ctx.strokeStyle = c.border; ctx.stroke()
  ctx.fillStyle = c.text; ctx.font = sans(600, 18); ctx.fillText('Each pair of blocks: plan A average minus plan B average', P + pad, y + 40)
  const pairs = r.pairs
  const vals = [...pairs.map((x) => x.diff).filter((x): x is number => x !== null), p.outcome.smallestChange, -p.outcome.smallestChange, ...(t?.ci ?? [])]
  const ext = Math.max(...vals.map(Math.abs)) * 1.1 || 1
  const x0 = P + pad + 90, x1 = P + W - pad
  const X = (v: number) => x0 + ((v + ext) / (2 * ext)) * (x1 - x0)
  const top = y + 64, rowsH = ch - 64 - 46
  const rowH = rowsH / (pairs.length + 1.5)
  ctx.fillStyle = c.border; ctx.fillRect(X(-p.outcome.smallestChange), top, X(p.outcome.smallestChange) - X(-p.outcome.smallestChange), rowsH)
  ctx.strokeStyle = c.text3; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(0), top); ctx.lineTo(X(0), top + rowsH); ctx.stroke()
  ctx.font = sans(400, 13)
  pairs.forEach((x, i) => {
    const cy = top + (i + 0.5) * rowH
    ctx.fillStyle = c.text3; ctx.textAlign = 'right'; ctx.fillText(`Pair ${x.pair + 1}`, x0 - 14, cy + 4); ctx.textAlign = 'left'
    if (x.diff === null) { ctx.fillText('missing', X(0) + 8, cy + 4); return }
    ctx.beginPath(); ctx.arc(X(x.diff), cy, 6, 0, Math.PI * 2); ctx.fillStyle = pl.a; ctx.fill()
  })
  if (t && t.ci) {
    const cy = top + (pairs.length + 0.9) * rowH
    ctx.fillStyle = c.text; ctx.font = sans(600, 13); ctx.textAlign = 'right'; ctx.fillText('Average', x0 - 14, cy + 4); ctx.textAlign = 'left'
    ctx.strokeStyle = c.text; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(X(t.ci[0]), cy); ctx.lineTo(X(t.ci[1]), cy); ctx.stroke()
    ctx.save(); ctx.translate(X(t.estimate), cy); ctx.rotate(Math.PI / 4); ctx.fillStyle = c.text; ctx.fillRect(-6, -6, 12, 12); ctx.restore()
  }
  ctx.fillStyle = c.text3; ctx.font = sans(400, 13); ctx.textAlign = 'center'
  const ticks = niceTicks(-ext, ext, 5).filter((v) => Math.abs(v) <= ext)
  const tickDigits = ticks.some((v) => v % 1 !== 0) ? 1 : 0
  for (const v of ticks) ctx.fillText(v === 0 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(tickDigits)}`, X(v), y + ch - 22)
  ctx.textAlign = 'left'
  y += ch + 14
  ctx.fillStyle = c.text3; ctx.font = sans(400, 14)
  ctx.fillText(fit(ctx, `Shaded band: ±${signedAmount(p, p.outcome.smallestChange).replace('+', '')} ${o.unitWord}, the smallest change that matters. Bar and diamond: the average and its 95% interval. Values in ${o.unit}.`, W), P, y + 10)
  y += 44

  // Adherence and pre-registration
  ctx.fillStyle = c.text2; ctx.font = sans(400, 17)
  ctx.fillText(fit(ctx, `Stuck to the plan on ${Math.round(r.adherence.rate * 100)}% of ${r.adherence.planned} days. ${p.design.pairs} pairs of ${p.design.blockDays}-day blocks, ${p.design.washoutDays} washout day${p.design.washoutDays === 1 ? '' : 's'} each, order randomized.`, W), P, y + 8)
  ctx.fillText(fit(ctx, `Pre-registered ${new Date(e.registeredAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} · SHA-256 ${e.fingerprint.slice(0, 16)}…`, W), P, y + 40)

  // Footer
  ctx.fillStyle = c.text3; ctx.font = sans(400, 15)
  ctx.fillText('Made on-device with Pulse. One person, one period; not a medical device.', P, REPORT_H - 44)
  if (e.demo) {
    const label = 'Synthetic demo data, not a real person'
    ctx.font = sans(500, 14)
    const w = ctx.measureText(label).width + 24
    roundRect(ctx, REPORT_W - P - w, REPORT_H - 66, w, 32, 16); ctx.fillStyle = theme === 'dark' ? 'rgba(224,166,58,0.16)' : 'rgba(131,82,0,0.1)'; ctx.fill()
    ctx.fillStyle = theme === 'dark' ? '#e0a63a' : '#835200'; ctx.textAlign = 'right'; ctx.fillText(label, REPORT_W - P - 12, REPORT_H - 45); ctx.textAlign = 'left'
  }
}

/** Draw at 2× and save. Returns the file name, or null if the browser could not encode the image. */
export async function downloadReportPng(e: Experiment, r: AnalysisResult, theme: CardTheme): Promise<string | null> {
  await loadCardFonts()
  const cv = document.createElement('canvas')
  cv.width = REPORT_W * 2; cv.height = REPORT_H * 2
  const ctx = cv.getContext('2d')
  if (!ctx) return null
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  drawReport(ctx, e, r, theme)
  const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/png'))
  if (!blob) return null
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `pulse-experiment-${e.protocol.habit.id}-${e.protocol.outcome.id}.png`
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return a.download
}
