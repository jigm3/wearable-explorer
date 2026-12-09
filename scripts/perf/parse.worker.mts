// Worker-thread entry for scripts/perf-audit.mts: parse a file from disk through the browser
// worker's import pipeline and report time and peak memory. `name` decides zip vs XML handling.
import { createReadStream, statSync } from 'node:fs'
import { Readable } from 'node:stream'
import { parentPort, workerData } from 'node:worker_threads'
import { importSources } from '../../src/workers/importCore.ts'

const { path, name } = workerData as { path: string; name: string }
let peakHeap = 0, peakRss = 0
const sample = () => { const m = process.memoryUsage(); peakHeap = Math.max(peakHeap, m.heapUsed); peakRss = Math.max(peakRss, m.rss) }
const t0 = performance.now()
const size = statSync(path).size
importSources([{ name, size, stream: () => Readable.toWeb(createReadStream(path, { highWaterMark: 1 << 20 })) as ReadableStream<Uint8Array> }], sample)
  .then((ds) => { sample(); parentPort!.postMessage({ ok: true, ms: performance.now() - t0, bytes: size, peakHeapMB: peakHeap / 1e6, peakRssMB: peakRss / 1e6, days: ds.days.length, records: ds.stats.recordsUsed }) })
  .catch((e) => parentPort!.postMessage({ ok: false, error: String(e), ms: 0, bytes: size, peakHeapMB: 0, peakRssMB: 0, days: 0, records: 0 }))
