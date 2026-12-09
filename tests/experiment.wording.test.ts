// Wording and report variants that the main analysis tests do not reach: the Monte Carlo
// description, every verdict sentence, caveats, and the report image for an exploratory,
// inconclusive result in the light theme.
import { describe, expect, it } from 'vitest'
import { analyze } from '../src/experiment/analysis'
import { makeDesign, schedule } from '../src/experiment/design'
import { defaultAnalysisPlan, register, type CheckIn, type Protocol } from '../src/experiment/protocol'
import { drawReport } from '../src/experiment/reportImage'
import { availableOutcomes, outcomeById, outcomeName } from '../src/experiment/templates'
import { caveats, describeAnalysis, direction, oneIn, verdictText } from '../src/experiment/words'
import { matchBeats, sensitivityBySymbol } from '../src/ecg/evaluate'
import { mulberry32 } from '../src/lib/random'
import { addDays } from '../src/lib/time'
import type { Dataset } from '../src/model/types'

function protocol(pairs: number, outcome: 'hrv' | 'sleep' = 'hrv'): Protocol {
  const design = makeDesign({ blockDays: 7, washoutDays: 1, pairs, startDate: '2026-03-02', seed: 11 })
  return {
    version: 1,
    habit: { id: 'evening-walk', settings: { minutes: '20' }, change: 'An easy 20-minute walk after dinner', usual: 'No planned evening walk' },
    outcome: outcome === 'hrv' ? { id: 'hrv', name: 'HRV', unit: 'ms', smallestChange: 5 } : { id: 'sleep', name: 'Sleep duration', unit: 'min', smallestChange: 20 },
    design, analysis: defaultAnalysisPlan(design),
    baseline: { sd: 8, rho: 0.3, rhoRaw: 0.3, n: 120, mean: 50, from: '', to: '', source: 'test' },
    estimate: { recommendedPairs: pairs, power: 0.5 },
  }
}

/** HRV with a chosen effect of plan A and seeded noise. */
function dataset(p: Protocol, effect: number, sd: number, seed = 3): Dataset {
  const plan = new Map(schedule(p.design).map((d) => [d.date, d]))
  const r = mulberry32(seed)
  const days = Array.from({ length: p.design.pairs * 14 + 3 }, (_, i) => {
    const date = addDays('2026-03-01', i)
    const prev = plan.get(addDays(date, -1))
    return { date, hrv: 50 + (prev?.condition === 'A' ? effect : 0) + (r() - 0.5) * 2 * sd }
  })
  return { days, nights: [], label: 'test', synthetic: true, hrvMethod: 'sdnn' } as unknown as Dataset
}

describe('analysis description', () => {
  it('names the exact test up to 14 pairs and the Monte Carlo test above', () => {
    const p = protocol(8)
    expect(describeAnalysis(p.analysis, 'HRV', 8)).toMatch(/exact randomization test over every possible order \(two-sided, 5% level\)/)
    expect(describeAnalysis(p.analysis, 'HRV', 16)).toMatch(/randomization test over 20,000 randomly drawn orders/)
    expect(describeAnalysis({ ...p.analysis, minDaysPerBlock: 1 }, 'HRV', 8)).toMatch(/at least 1 measured day\)/)
  })
})

describe('small helpers', () => {
  it('words odds and directions', () => {
    expect(oneIn(0)).toBe('fewer than 1 in 10,000')
    expect(oneIn(0.004)).toBe('about 1 in 250')
    expect(oneIn(0.07)).toBe('about 1 in 14')
    expect(direction(protocol(6, 'sleep'), -3)).toBe('shorter')
    expect(direction(protocol(6), 2)).toBe('higher')
  })
  it('names outcomes by what the data holds', () => {
    expect(outcomeName(outcomeById('hrv')!, 'rmssd')).toBe('HRV (RMSSD)')
    expect(availableOutcomes(null).map((o) => o.id)).not.toContain('recovery')
  })
})

describe('verdict sentences', () => {
  it('reports a clear effect, a hint, an inconclusive result and missing data in plain words', async () => {
    const cases: [number, number, RegExp][] = [
      [10, 2, /clearly higher after plan A days/],
      [0, 14, /cannot tell whether|most likely between|weak/],
    ]
    for (const [effect, sd, re] of cases) {
      const p = protocol(8)
      const e = await register(p, new Date('2026-03-01T20:00:00Z'))
      const r = analyze(e, dataset(p, effect, sd), new Map(), '2026-07-01')
      expect(verdictText(p, r)).toMatch(re)
    }
    const p = protocol(8)
    const e = await register(p, new Date('2026-03-01T20:00:00Z'))
    const empty = analyze(e, { days: [], nights: [], label: 'x', synthetic: true } as unknown as Dataset, new Map(), '2026-07-01')
    expect(empty.verdict).toBe('not-enough-data')
    expect(verdictText(p, empty)).toMatch(/Only 0 of 8 pairs .* Import an export that covers the experiment dates/)
  })

  it('adds caveats for ending early and low adherence, and draws an exploratory light report', async () => {
    const p = protocol(8)
    const e = { ...(await register(p, new Date('2026-03-01T20:00:00Z'))), endedEarlyAt: '2026-05-01T08:00:00.000Z' }
    const check = new Map<string, CheckIn>(schedule(p.design).map((d, i) => [d.date, { experimentId: e.id, date: d.date, stuck: i % 2 === 0, at: '' }]))
    const r = analyze(e, dataset(p, 0, 10, 9), check, '2026-05-01')
    expect(r.exploratory).toBe(true)
    const c = caveats(p, r).join(' ')
    expect(c).toMatch(/ended this experiment early/)
    expect(c).toMatch(/only 5\d% of days/)
    const texts: string[] = []
    const ctx = new Proxy({ measureText: (t: string) => ({ width: t.length * 9 }), fillText: (t: string) => { texts.push(t) } } as Record<string, unknown>, {
      get: (o, k: string) => (k in o ? o[k] : () => {}), set: () => true,
    }) as unknown as CanvasRenderingContext2D
    drawReport(ctx, e, r, 'light')
    expect(texts.join(' ')).toMatch(/THE ANSWER \(EXPLORATORY\)/)
  })
})

describe('ECG evaluation helpers', () => {
  it('counts sensitivity per beat label', () => {
    const m = sensitivityBySymbol([100, 200, 300, 400], 'NVNA', [200, 400])
    expect(m.get('N')).toEqual({ total: 2, found: 2 })
    expect(m.get('V')).toEqual({ total: 1, found: 0 })
    expect(m.get('A')).toEqual({ total: 1, found: 0 })
  })
  it('prefers the closer of two detections and reports leftovers', () => {
    const m = matchBeats([1000], [960, 995, 2000], 360)
    expect(m.tp).toBe(1)
    expect(m.extra).toEqual([960, 2000])
    expect(matchBeats([], [], 360)).toMatchObject({ se: 1, ppv: 1 })
  })
})

describe('report image evidence label', () => {
  it('writes the strength of evidence in words, not only as bars', async () => {
    const p = protocol(8)
    const e = await register(p, new Date('2026-03-01T20:00:00Z'))
    const r = analyze(e, dataset(p, 10, 2), new Map(), '2026-07-01')
    const texts: string[] = []
    const ctx = new Proxy({ measureText: (t: string) => ({ width: t.length * 9 }), fillText: (t: string) => { texts.push(t) } } as Record<string, unknown>, {
      get: (o, k: string) => (k in o ? o[k] : () => {}), set: () => true,
    }) as unknown as CanvasRenderingContext2D
    drawReport(ctx, e, r, 'dark')
    expect(texts).toContain('Strong evidence')
  })
})
