import { useEffect, useRef, useState } from 'react'

/** Measure an element's width (for responsive SVG charts). */
export function useWidth<T extends HTMLElement>(initial = 640): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null)
  const [w, setW] = useState(initial)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.floor(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

export function linear(d0: number, d1: number, r0: number, r1: number) {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0)
  const f = (v: number) => r0 + (v - d0) * k
  f.invert = (p: number) => (k === 0 ? d0 : d0 + (p - r0) / k)
  return f
}

/** "Nice" tick values covering [lo, hi]. */
export function niceTicks(lo: number, hi: number, count = 5): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return []
  if (lo === hi) { lo -= 1; hi += 1 }
  const raw = (hi - lo) / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => raw <= s) ?? 10 * mag
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toFixed(10))
  return out
}

/** Ticks from 0 that always reach at least `max` (so bars never overflow the top tick). */
export function zeroTicks(max: number, count = 4): number[] {
  const t = niceTicks(0, max, count)
  if (t.length < 2) return [0, max || 1]
  const step = t[1] - t[0]
  while (t[t.length - 1] < max - 1e-9) t.push(+(t[t.length - 1] + step).toFixed(10))
  return t
}

export function niceDomain(values: number[], padFrac = 0.08, zero = false): [number, number] {
  const v = values.filter(Number.isFinite)
  if (!v.length) return [0, 1]
  let lo = Math.min(...v), hi = Math.max(...v)
  if (zero) lo = Math.min(0, lo)
  const pad = (hi - lo || Math.abs(hi) || 1) * padFrac
  const t = niceTicks(zero ? lo : lo - pad, hi + pad, 4)
  return [Math.min(zero ? lo : lo - pad, t[0] ?? lo), Math.max(hi + pad, t[t.length - 1] ?? hi)]
}

/** SVG path through points, breaking at nulls. */
export function linePath(xs: number[], ys: (number | null)[]): string {
  let d = ''
  let pen = false
  for (let i = 0; i < ys.length; i++) {
    const y = ys[i]
    if (y === null || !Number.isFinite(y)) { pen = false; continue }
    d += `${pen ? 'L' : 'M'}${xs[i].toFixed(1)},${y.toFixed(1)}`
    pen = true
  }
  return d
}

/** Closed area between two series (for bands), breaking at nulls. */
export function bandPath(xs: number[], lo: (number | null)[], hi: (number | null)[]): string {
  let d = ''
  let seg: number[] = []
  const flush = () => {
    if (seg.length > 1) {
      d += seg.map((i, k) => `${k ? 'L' : 'M'}${xs[i].toFixed(1)},${hi[i]!.toFixed(1)}`).join('')
      d += seg.slice().reverse().map((i) => `L${xs[i].toFixed(1)},${lo[i]!.toFixed(1)}`).join('') + 'Z'
    }
    seg = []
  }
  for (let i = 0; i < xs.length; i++) {
    if (lo[i] === null || hi[i] === null) flush()
    else seg.push(i)
  }
  flush()
  return d
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Date-axis ticks: indices into `dates` with labels, spaced to fit `width`. */
export function dateTicks(dates: string[], width: number): { i: number; label: string }[] {
  const n = dates.length
  if (!n) return []
  const maxTicks = Math.max(2, Math.floor(width / 78))
  if (n <= 45) {
    const step = Math.max(1, Math.ceil(n / maxTicks))
    const out: { i: number; label: string }[] = []
    for (let i = 0; i < n; i += step) { const [, m, d] = dates[i].split('-'); out.push({ i, label: `${MONTHS[+m - 1]} ${+d}` }) }
    return out
  }
  const months: { i: number; label: string }[] = []
  dates.forEach((d, i) => {
    if (d.endsWith('-01')) {
      const [y, m] = d.split('-')
      months.push({ i, label: m === '01' ? `Jan ${y}` : MONTHS[+m - 1] })
    }
  })
  const step = Math.max(1, Math.ceil(months.length / maxTicks))
  return months.filter((_, k) => k % step === 0)
}
