// Task 2 requirement: a ~200 MB export parses in a worker without running out of memory.
// The worker's V8 heap is capped at 160 MB, less than the file itself (and far less than the
// ~375 MB a UTF-16 string of the whole file would need), so passing proves the parse streams.
import { existsSync, statSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { afterAll, describe, expect, it } from 'vitest'
import { optionsForSize, writeStreamed } from '../scripts/make-synthetic'

const MB = Number(process.env.PULSE_BIG_MB ?? 200)
const path = join(tmpdir(), `pulse-synthetic-${process.pid}.xml`)
const HEAP_CAP_MB = 160

afterAll(() => { if (existsSync(path)) unlinkSync(path) })

describe(`streaming parse of a ~${MB} MB synthetic export in a worker`, () => {
  it('completes under a heap cap smaller than the file', async () => {
    const opts = optionsForSize(MB)
    const { truth } = writeStreamed(path, opts)
    const size = statSync(path).size
    expect(size).toBeGreaterThan(MB * 0.9e6)
    const result = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const w = new Worker(new URL('./helpers/parseFile.worker.ts', import.meta.url), {
        workerData: { path }, execArgv: ['--import', 'tsx'], resourceLimits: { maxOldGenerationSizeMb: HEAP_CAP_MB },
      })
      w.once('message', resolve)
      w.once('error', reject)
      w.once('exit', (code) => { if (code !== 0) reject(new Error(`worker exited with code ${code} (out of memory?)`)) })
    })
    console.log(`[bigfile] ${(size / 1e6).toFixed(1)} MB parsed in ${((result.ms as number) / 1000).toFixed(1)} s; peak worker heap ${(result.peakHeapMB as number).toFixed(0)} MB (cap ${HEAP_CAP_MB} MB); peak process RSS ${(result.peakRssMB as number).toFixed(0)} MB; ${result.records} records, ${result.days} days, ${result.nights} nights`)
    expect(result.ok).toBe(true)
    expect(result.days).toBe(truth.days.length)
    expect(result.nights).toBe(truth.nights.length)
    expect(result.peakHeapMB as number).toBeLessThan(HEAP_CAP_MB)
  }, 300_000)
})
