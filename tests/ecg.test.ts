import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decodeMitRecord } from '../src/ecg/mitdb'
import { detectQrs } from '../src/ecg/panTompkins'
import { matchBeats, outsideSegments } from '../src/ecg/evaluate'
import { ecgMetrics } from '../src/ecg/metrics'
import { makeSyntheticEcg } from '../src/synthetic/generator'
import { parseEcgCsv } from '../src/parsers/ecgCsv'

const FIX = new URL('./fixtures/mitdb/', import.meta.url)
const load = (rec: string) => decodeMitRecord(readFileSync(new URL(`${rec}.ecg.gz`, FIX)))

describe('MIT-BIH fixture decoding', () => {
  it('matches the physical values wfdb reads from the original files', () => {
    const r100 = load('100')
    expect(r100.lead).toBe('MLII')
    expect(r100.fs).toBe(360)
    expect(r100.n).toBe(650000)
    for (const [i, v] of [[0, -0.145], [1, -0.145], [100000, -0.425], [649999, -1.28]] as const) expect(r100.mv[i]).toBeCloseTo(v, 6)
    const r233 = load('233')
    expect(r233.mv[0]).toBeCloseTo(-0.095, 6)
    expect(r233.mv[300000]).toBeCloseTo(0.455, 6)
    expect(r100.beats.length).toBe(2273)
    expect(r100.symbols.length).toBe(r100.beats.length)
  })
})

describe('beat matching', () => {
  it('counts TP/FP/FN one-to-one inside a 150 ms window', () => {
    const fs = 100
    const m = matchBeats([100, 200, 300, 400], [101, 190, 230, 330, 600], fs)
    // 101↔100, 190↔200, 230 extra (200 already taken), 330 > 15 samples from 300 → extra, 300 and 400 missed
    expect(m.tp).toBe(2)
    expect(m.fp).toBe(3)
    expect(m.fn).toBe(2)
    expect(outsideSegments([5, 50, 150], [[40, 100]])).toEqual([5, 150])
  })
})

describe('Pan–Tompkins regression on MIT-BIH fixtures (thresholds from docs/ECG-VALIDATION.md)', () => {
  const recs = readdirSync(FIX).filter((f) => f.endsWith('.ecg.gz')).map((f) => f.slice(0, 3)).sort()
  it('uses at least 10 records including ectopic-heavy ones', () => {
    expect(recs.length).toBeGreaterThanOrEqual(10)
    for (const r of ['106', '119', '200', '203', '208', '233']) expect(recs).toContain(r)
  })
  it('keeps overall Se and PPV ≥ 99.0% and every record ≥ 97.0%', () => {
    let tp = 0, fp = 0, fn = 0
    const per: string[] = []
    for (const r of recs) {
      const rec = load(r)
      const { peaks } = detectQrs(rec.mv, rec.fs)
      const m = matchBeats(outsideSegments(rec.beats, rec.vf), outsideSegments(peaks, rec.vf), rec.fs)
      tp += m.tp; fp += m.fp; fn += m.fn
      per.push(`${r}: Se ${(m.se * 100).toFixed(2)} PPV ${(m.ppv * 100).toFixed(2)}`)
      expect(m.se, `record ${r} sensitivity`).toBeGreaterThanOrEqual(0.97)
      expect(m.ppv, `record ${r} PPV`).toBeGreaterThanOrEqual(0.97)
    }
    const se = tp / (tp + fn), ppv = tp / (tp + fp)
    console.log(`fixtures: Se ${(se * 100).toFixed(2)}% PPV ${(ppv * 100).toFixed(2)}%\n  ${per.join('\n  ')}`)
    expect(se).toBeGreaterThanOrEqual(0.99)
    expect(ppv).toBeGreaterThanOrEqual(0.99)
  }, 60_000)
})

describe('synthetic watch-style recordings (512 Hz, 30 s)', () => {
  for (const [label, hr, opts] of [['sinus 64 bpm', 64, {}], ['fast 110 bpm, noisy', 110, { noiseUv: 30 }], ['ectopic every 4th beat', 72, { ectopicEvery: 4 }]] as const) {
    it(`finds every beat: ${label}`, () => {
      const syn = makeSyntheticEcg(7, hr, undefined, opts)
      const ecg = parseEcgCsv(syn.csv, 'syn')
      const { peaks } = detectQrs(ecg.samples, ecg.sampleRateHz)
      const m = matchBeats(syn.beatTimesS.map((t) => Math.round(t * syn.sampleRateHz)), peaks, ecg.sampleRateHz, 0.05)
      expect(m.fn).toBe(0)
      expect(m.fp).toBe(0)
      const met = ecgMetrics(peaks, ecg.sampleRateHz, ecg.samples.length)
      if (!('ectopicEvery' in opts)) expect(met.hrBpm!).toBeGreaterThan(hr * 0.93)
      if (!('ectopicEvery' in opts)) expect(met.hrBpm!).toBeLessThan(hr * 1.07)
      if ('ectopicEvery' in opts) expect(met.excluded).toBeGreaterThan(0)
    })
  }
})

describe('HRV metrics', () => {
  it('computes mean RR, SDNN and RMSSD by hand-checkable numbers', () => {
    // RR = 1000, 1100, 900, 1000 ms at fs 1000
    const m = ecgMetrics([0, 1000, 2100, 3000, 4000], 1000, 4500)
    expect(m.meanRrMs).toBe(1000)
    expect(m.hrBpm).toBe(60)
    expect(m.sdnnMs!).toBeCloseTo(Math.sqrt((0 + 10000 + 10000 + 0) / 3), 9)
    expect(m.rmssdMs!).toBeCloseTo(Math.sqrt((100 ** 2 + 200 ** 2 + 100 ** 2) / 3), 9)
    expect(m.excluded).toBe(0)
  })
  it('leaves intervals > 20% from the median out of SDNN/RMSSD', () => {
    const m = ecgMetrics([0, 1000, 2000, 2600, 4000, 5000], 1000, 5000) // 600 and 1400 are off
    expect(m.excluded).toBe(2)
    expect(m.sdnnMs).toBe(0)
  })
})
