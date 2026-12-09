// Worker-thread entry used by tests/bigfile.test.ts: parse a file from disk through the same
// import pipeline the browser worker uses, and report time and peak memory.
import { createReadStream, statSync } from 'node:fs'
import { Readable } from 'node:stream'
import { parentPort, workerData } from 'node:worker_threads'
import { importSources } from '../../src/workers/importCore'

const path: string = workerData.path
const name: string = workerData.name ?? 'export.xml'
let peakHeap = 0
let peakRss = 0
const sample = () => {
  const m = process.memoryUsage()
  peakHeap = Math.max(peakHeap, m.heapUsed)
  peakRss = Math.max(peakRss, m.rss)
}
const t0 = performance.now()
const size = statSync(path).size
importSources([{ name, size, stream: () => Readable.toWeb(createReadStream(path, { highWaterMark: 1 << 20 })) as ReadableStream<Uint8Array> }], sample)
  .then((ds) => {
    sample()
    parentPort!.postMessage({ ok: true, ms: performance.now() - t0, bytes: size, peakHeapMB: peakHeap / 1e6, peakRssMB: peakRss / 1e6, days: ds.days.length, nights: ds.nights.length, workouts: ds.workouts.length, records: ds.stats.recordsUsed })
  })
  .catch((e) => parentPort!.postMessage({ ok: false, error: String(e) }))
