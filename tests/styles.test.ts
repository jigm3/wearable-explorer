// Design pitches (?style=<name>): the parser, the gallery's pitch list, and the token blocks in
// src/styles/styles.css, including WCAG contrast for text and plan A colors in both themes.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { STYLES, styleFromSearch } from '../src/state/style'
import { STYLE_PITCHES } from '../src/views/Styles'

const css = readFileSync(new URL('../src/styles/styles.css', import.meta.url), 'utf8')

function block(selectorStart: string): Record<string, string> {
  const i = css.indexOf(selectorStart)
  if (i < 0) return {}
  const body = css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i))
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)) as [number, number, number]
}
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

describe('styleFromSearch', () => {
  it('accepts the five style names and ignores anything else', () => {
    for (const s of STYLES) expect(styleFromSearch(`?style=${s}`)).toBe(s)
    expect(styleFromSearch('')).toBeNull()
    expect(styleFromSearch('?style=')).toBeNull()
    expect(styleFromSearch('?style=comic')).toBeNull()
    expect(styleFromSearch('?style=CLINICAL')).toBeNull()
    expect(styleFromSearch('?x=1&style=mono')).toBe('mono')
  })
})

describe('design pitches', () => {
  it('has exactly five genuinely different styles, each with a pitch and a trade-off', () => {
    expect(STYLES).toHaveLength(5)
    expect(Object.keys(STYLE_PITCHES).sort()).toEqual([...STYLES].sort())
    const titles = new Set(Object.values(STYLE_PITCHES).map((p) => p.title))
    expect(titles.size).toBe(5)
    for (const p of Object.values(STYLE_PITCHES)) {
      expect(p.pitch.length).toBeGreaterThan(40)
      expect(p.tradeoff.length).toBeGreaterThan(10)
    }
  })

  const REQUIRED = ['bg', 'surface', 'surface-2', 'text', 'text-2', 'text-3', 'border', 'border-strong', 'focus', 'plan-a', 'plan-b', 'plan-a-soft', 'on-plan-a']

  for (const s of STYLES) {
    for (const theme of ['dark', 'light'] as const) {
      it(`${s} (${theme}) defines the core tokens with readable contrast`, () => {
        const t = theme === 'dark'
          ? block(`:root[data-style='${s}'], [data-style-preview='${s}'] {`)
          : block(`:root[data-style='${s}'][data-theme='light'], :root[data-theme='light'] [data-style-preview='${s}'] {`)
        // Light blocks may reuse the dark block's radius and font; colors must be their own.
        for (const k of REQUIRED) expect(t[k], `${s} ${theme} --${k}`).toBeTruthy()
        for (const bg of [t.bg, t.surface, t['surface-2']]) {
          expect(contrast(t.text, bg)).toBeGreaterThanOrEqual(7)
          expect(contrast(t['text-2'], bg)).toBeGreaterThanOrEqual(4.5)
          expect(contrast(t['text-3'], bg)).toBeGreaterThanOrEqual(4.5)
        }
        // Plan A marks carry a letter in --on-plan-a, and plan A is used as an accent on surfaces.
        expect(contrast(t['on-plan-a'], t['plan-a'])).toBeGreaterThanOrEqual(4.5)
        expect(contrast(t['plan-a'], t.surface)).toBeGreaterThanOrEqual(3)
        expect(contrast(t.focus, t.bg)).toBeGreaterThanOrEqual(3)
        // Status green and the red delete button come from tokens.css unless the style overrides them.
        const good = t.good ?? (theme === 'dark' ? '#53c556' : '#0c7a1e')
        const heart = t.heart ?? (theme === 'dark' ? '#ec6a78' : '#d63d55')
        for (const bg of [t.bg, t.surface]) {
          expect(contrast(good, bg), `${s} ${theme} --good`).toBeGreaterThanOrEqual(4.5)
          expect(contrast(heart, bg), `${s} ${theme} --heart`).toBeGreaterThanOrEqual(4.5)
        }
      })
    }
  }

  it('also styles the gallery previews, so each card shows its own look', () => {
    for (const s of STYLES) expect(css).toContain(`[data-style-preview='${s}'] .btn`)
  })
})
