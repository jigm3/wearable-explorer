// The report image is drawn on a canvas in the browser; here a recording stand-in for the 2D
// context checks what gets written on it (the PNG download itself is covered by network.test.ts).
import { describe, expect, it } from 'vitest'
import { drawReport, PLAN_PALETTE, REPORT_H, REPORT_W } from '../src/experiment/reportImage'
import { analyze } from '../src/experiment/analysis'
import { makeDesign, schedule } from '../src/experiment/design'
import { defaultAnalysisPlan, register, type Protocol } from '../src/experiment/protocol'
import { addDays } from '../src/lib/time'
import { readFileSync } from 'node:fs'
import type { Dataset } from '../src/model/types'

function recorder() {
  const texts: string[] = []
  const ctx = new Proxy({ measureText: (t: string) => ({ width: t.length * 9 }), fillText: (t: string) => { texts.push(t) } } as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : () => {}),
    set: () => true,
  })
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts }
}

describe('report image', () => {
  it('writes the question, verdict, numbers, pre-registration and the not-a-medical-device line', async () => {
    const design = makeDesign({ blockDays: 7, washoutDays: 1, pairs: 6, startDate: '2026-03-02', seed: 5 })
    const p: Protocol = {
      version: 1,
      habit: { id: 'screens-before-bed', settings: { minutes: '60' }, change: 'No phone, tablet, laptop or TV for 60 min before bed', usual: 'Screens as usual in the evening' },
      outcome: { id: 'sleep', name: 'Sleep duration', unit: 'min', smallestChange: 20 },
      design, analysis: defaultAnalysisPlan(design),
      baseline: { sd: 40, rho: 0.1, rhoRaw: 0.1, n: 120, mean: 420, from: '2025-11-01', to: '2026-03-01', source: 'test' },
      estimate: { recommendedPairs: 10, power: 0.6 },
    }
    const plan = new Map(schedule(design).map((d) => [d.date, d]))
    const nights = Array.from({ length: 100 }, (_, i) => {
      const date = addDays('2026-03-01', i)
      const prev = plan.get(addDays(date, -1))
      return { date, asleepMin: 420 + (prev?.condition === 'A' ? 30 : 0) + ((i * 37) % 11) }
    })
    const ds = { days: [], nights, label: 'x', synthetic: true } as unknown as Dataset
    const e = { ...(await register(p, new Date('2026-03-01T20:00:00Z'))), demo: true }
    const r = analyze(e, ds, new Map(), '2026-06-01')
    for (const theme of ['dark', 'light'] as const) {
      const { ctx, texts } = recorder()
      drawReport(ctx, e, r, theme)
      const all = texts.join(' ')
      expect(all).toMatch(/Pulse experiment report/)
      expect(all).toMatch(/change my sleep duration/)
      expect(all).toMatch(/A clear difference/)
      expect(all).toMatch(/Pre-registered .* SHA-256 [0-9a-f]{16}/)
      expect(all).toMatch(/not a medical device/)
      expect(all).toMatch(/Synthetic demo data/)
      expect(all).toMatch(/Pair 6/)
    }
    expect(REPORT_W).toBe(1200)
    expect(REPORT_H).toBeGreaterThan(1000)
  })

  it('plan colours match the CSS tokens', () => {
    const css = readFileSync('src/styles/tokens.css', 'utf8')
    const dark = css.slice(0, css.indexOf("[data-theme='light']")), light = css.slice(css.indexOf("[data-theme='light']"))
    expect(dark).toContain(`--plan-a: ${PLAN_PALETTE.dark.a};`)
    expect(dark).toContain(`--plan-b: ${PLAN_PALETTE.dark.b};`)
    expect(light).toContain(`--plan-a: ${PLAN_PALETTE.light.a};`)
    expect(light).toContain(`--plan-b: ${PLAN_PALETTE.light.b};`)
  })
})
