// Date helpers that keep local wall-clock time as recorded by the device.

export interface ParsedTime {
  /** Epoch milliseconds (UTC). */
  ms: number
  /** Local date as written in the source (YYYY-MM-DD). */
  date: string
  /** Local clock time in hours (0–24). */
  hour: number
  /** UTC offset in minutes (e.g. -480 for -0800). */
  offsetMin: number
}

/**
 * Parse an Apple Health timestamp such as `2024-01-15 07:32:10 -0800`.
 * Also accepts ISO forms (`2024-01-15T07:32:10-08:00`, `...Z`) and naive `2024-01-15 07:32:10`
 * (treated as offset `defaultOffsetMin`). Returns null when the string is not a timestamp.
 */
export function parseTimestamp(s: string | undefined, defaultOffsetMin = 0): ParsedTime | null {
  if (!s) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?/.exec(s.trim())
  if (!m) return null
  const y = +m[1], mo = +m[2], d = +m[3], h = +m[4], mi = +m[5], sec = m[6] ? +m[6] : 0
  let offsetMin = defaultOffsetMin
  if (m[7]) {
    if (m[7] === 'Z') offsetMin = 0
    else {
      const sign = m[7][0] === '-' ? -1 : 1
      const digits = m[7].slice(1).replace(':', '')
      offsetMin = sign * (+digits.slice(0, 2) * 60 + +digits.slice(2, 4))
    }
  }
  const ms = Date.UTC(y, mo - 1, d, h, mi, sec) - offsetMin * 60000
  // Build the date from numbers so it is a fresh string, not a slice that keeps a whole input chunk alive.
  return { ms, date: `${y}-${mo < 10 ? '0' : ''}${mo}-${d < 10 ? '0' : ''}${d}`, hour: h + mi / 60 + sec / 3600, offsetMin }
}

/** Parse a WHOOP-style `UTC-05:00` / `-05:00` / `America/New_York`-less offset into minutes. */
export function parseOffset(s: string | undefined): number | null {
  if (!s) return null
  const m = /([+-])(\d{1,2}):?(\d{2})?/.exec(s)
  if (!m) return /^(UTC|GMT|Z)$/i.test(s.trim()) ? 0 : null
  return (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + (m[3] ? +m[3] : 0))
}

/** Add whole days to a YYYY-MM-DD string. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}

/** Day of week for a YYYY-MM-DD string, 0 = Sunday. */
export function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function daysBetween(a: string, b: string): number {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number)
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000)
}

/** Format an epoch ms as an Apple-export timestamp in the given UTC offset. */
export function formatAppleTime(ms: number, offsetMin: number): string {
  const t = new Date(ms + offsetMin * 60000)
  const p = (n: number) => String(n).padStart(2, '0')
  const sign = offsetMin < 0 ? '-' : '+'
  const a = Math.abs(offsetMin)
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}:${p(t.getUTCSeconds())} ${sign}${p(Math.floor(a / 60))}${p(a % 60)}`
}

/** Monday-based ISO-like week key (date of that week's Monday). */
export function weekKey(date: string): string {
  const wd = weekday(date)
  return addDays(date, -((wd + 6) % 7))
}

export function formatHour(h: number): string {
  const hh = ((Math.floor(h) % 24) + 24) % 24
  const mm = Math.round((h - Math.floor(h)) * 60)
  return `${String(mm === 60 ? (hh + 1) % 24 : hh).padStart(2, '0')}:${String(mm === 60 ? 0 : mm).padStart(2, '0')}`
}
