// Task 2 requirement: a ~200 MB export parses in a worker without running out of memory.
// The worker's V8 heap is capped at 160 MB, less than the file itself (and far less than the
// ~375 MB a UTF-16 string of the whole file would need), so passing proves the parse streams.
import { createReadStream, createWriteStream, existsSync, statSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { afterAll, describe, expect, it } from 'vitest'
import { Zip, ZipDeflate } from 'fflate'
import { optionsForSize, writeStreamed } from '../scripts/make-synthetic'

const MB = Number(process.env.PULSE_BIG_MB ?? 200)
const path = join(tmpdir(), `pulse-synthetic-${process.pid}.xml`)
const HEAP_CAP_MB = 160

const zipXml = join(tmpdir(), `pulse-synthetic-zip-${process.pid}.xml`)
const zipPath = join(tmpdir(), `pulse-synthetic-${process.pid}.zip`)
afterAll(() => { for (const p of [path, zipXml, zipPath]) if (existsSync(p)) unlinkSync(p) })

function runWorker(file: string, name: string, capMb: number): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./helpers/parseFile.worker.ts', import.meta.url), {
      workerData: { path: file, name }, execArgv: ['--import', 'tsx'], resourceLimits: { maxOldGenerationSizeMb: capMb },
    })
    w.once('message', resolve)
    w.once('error', reject)
    w.once('exit', (code) => { if (code !== 0) reject(new Error(`worker exited with code ${code} (out of memory?)`)) })
  })
}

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

// Performance audit finding: a zipped export inflated each 1 MB read into ~30 MB at once and
// peaked at 156 MB of worker heap for a 100 MB export. Zip input is now fed in 64 kB slices.
describe('streaming parse of a zipped synthetic export', () => {
  it('keeps peak worker heap under 80 MB', async () => {
    const { truth } = writeStreamed(zipXml, optionsForSize(100))
    await new Promise<void>((resolve, reject) => {
      const out = createWriteStream(zipPath)
      const zip = new Zip((err, chunk, final) => { if (err) reject(err); else { out.write(chunk); if (final) out.end(resolve) } })
      const entry = new ZipDeflate('apple_health_export/export.xml', { level: 6 })
      zip.add(entry)
      const rs = createReadStream(zipXml, { highWaterMark: 1 << 20 })
      rs.on('data', (c) => entry.push(new Uint8Array(c as Buffer)))
      rs.on('end', () => { entry.push(new Uint8Array(0), true); zip.end() })
      rs.on('error', reject)
    })
    const r = await runWorker(zipPath, 'export.zip', 160)
    console.log(`[bigfile] zipped ${(statSync(zipXml).size / 1e6).toFixed(0)} MB XML (${(statSync(zipPath).size / 1e6).toFixed(1)} MB zip) parsed in ${((r.ms as number) / 1000).toFixed(1)} s; peak worker heap ${(r.peakHeapMB as number).toFixed(0)} MB (limit 80 MB; it was 156 MB before zip input was sliced)`)
    expect(r.ok).toBe(true)
    expect(r.days).toBe(truth.days.length)
    expect(r.peakHeapMB as number).toBeLessThan(80)
  }, 300_000)
})
