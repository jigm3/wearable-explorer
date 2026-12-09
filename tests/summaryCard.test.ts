import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CARD_PALETTE, MAX_TILES, cardMetrics, summarySpec } from '../src/lib/summaryCard'
import { headline, indexDataset, metricSeries } from '../src/lib/series'
import { makeAppleExportString } from '../src/synthetic/generator'
import { parseAppleHealthString } from '../src/parsers/appleHealth'

const ds = parseAppleHealthString(makeAppleExportString({ seed: 7, days: 90, startDate: '2026-01-01' }).xml)
ds.synthetic = true
const ix = indexDataset(ds)

describe('summary image', () => {
  it('uses the app colour tokens for both themes', () => {
    const css = readFileSync('src/styles/tokens.css', 'utf8')
    const [dark, light] = css.split(":root[data-theme='light']")
    const token = (block: string, name: string) => block.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim()
    for (const [theme, block] of [['dark', dark], ['light', light]] as const) {
      const p = CARD_PALETTE[theme]
      for (const [key, name] of [['bg', 'bg'], ['surface', 'surface'], ['border', 'border'], ['text', 'text'], ['text2', 'text-2'], ['text3', 'text-3'], ['sleep', 'sleep'], ['heart', 'heart'], ['hrv', 'hrv'], ['training', 'training'], ['steps', 'steps']] as const) {
        expect(p[key], `${theme} ${name}`).toBe(token(block, name))
      }
    }
  })

  it('shows the same numbers as the Overview, in the order chosen there', () => {
    const keys = cardMetrics(ds, ix).map((m) => m.key)
    expect(keys).toEqual(['sleep', 'consistency', 'rhr', 'hrv', 'load', 'steps'])
    const spec = summarySpec(ds, ix, ['steps', 'rhr'])
    expect(spec.tiles.map((t) => t.key)).toEqual(['rhr', 'steps'])
    const rhr = headline(metricSeries(ix, 'rhr'))
    expect(spec.tiles[0].value).toBe(rhr.current!.toFixed(0))
    expect(spec.tiles[0].delta).toMatch(/^[+−]?\d+\.\d bpm vs 30-day baseline$/)
    expect(spec.tiles[0].color).toBe('heart')
    expect(spec.synthetic).toBe(true)
    expect(spec.period).toMatch(/^[A-Z][a-z]{2} \d+ – [A-Z][a-z]{2} \d+, 2026$/)
  })

  it('never takes more than the maximum number of tiles', () => {
    const all = cardMetrics(ds, ix).map((m) => m.key)
    expect(summarySpec(ds, ix, [...all, ...all]).tiles.length).toBeLessThanOrEqual(MAX_TILES)
  })
})
