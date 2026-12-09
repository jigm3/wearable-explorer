// Import pipeline shared by the browser worker (and usable in Node for tests).
// Streams bytes -> (unzip) -> text -> streaming parser, reporting progress; never builds the
// whole export.xml as one string.

import { Unzip, UnzipInflate, UnzipPassThrough } from 'fflate'
import { createAppleParser } from '../parsers/appleHealth'
import { parseWhoopFiles } from '../parsers/whoop'
import { parseEcgCsv } from '../parsers/ecgCsv'
import type { Dataset, EcgRecording, ImportProgress } from '../model/types'
import { makeSyntheticEcg, simulate } from '../synthetic/generator'
import { demoHrvEffect, type DemoMode } from '../experiment/demo'
import { addDays } from '../lib/time'

/** First day of the default demo export (used when no end date is given, e.g. in tests). */
const DEMO_START = '2024-12-01'

export type ProgressFn = (p: ImportProgress) => void

/** Something we can read as a stream of byte chunks (a browser File/Blob). */
export interface ByteSource {
  name: string
  size: number
  stream(): ReadableStream<Uint8Array>
}

export class ImportError extends Error {
  constructor(message: string) { super(message); this.name = 'ImportError' }
}

async function* chunks(src: ByteSource): AsyncGenerator<Uint8Array> {
  const reader = src.stream().getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    if (value) yield value
  }
}

const isZip = (b: Uint8Array) => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04

function base(path: string): string { return path.split('/').pop() ?? path }

const ZIP_SLICE = 64 * 1024

/** Import one or more files the user dropped: an Apple export (.zip or export.xml), ECG CSVs, or WHOOP CSVs (or a zip of them). */
export async function importSources(sources: ByteSource[], onProgress: ProgressFn): Promise<Dataset> {
  const t0 = Date.now()
  if (!sources.length) throw new ImportError('No files were selected.')
  const totalBytes = sources.reduce((a, s) => a + s.size, 0)
  let bytesRead = 0
  const apple = createAppleParser()
  let sawAppleXml = false
  const csvs: { name: string; text: string }[] = []
  const ecgs: EcgRecording[] = []
  const ecgErrors: string[] = []
  let lastReport = 0
  const report = (phase: string, force = false) => {
    const now = Date.now()
    if (!force && now - lastReport < 80) return
    lastReport = now
    onProgress({ bytesRead, totalBytes, records: apple.acc.recordsUsed + csvs.length, phase })
  }

  for (const src of sources) {
    const name = src.name.toLowerCase()
    let first = true
    let zip: Unzip | null = null
    let zipUseful = false
    let xmlDecoder: TextDecoder | null = null
    let csvDecoder: TextDecoder | null = null
    const csvParts: string[] = []
    const pendingEntries: Promise<void>[] = []
    for await (const chunk of chunks(src)) {
      bytesRead += chunk.length
      if (first) {
        first = false
        if (isZip(chunk)) {
          zip = new Unzip((file) => {
            if (file.name.toLowerCase().endsWith('.xml') || file.name.toLowerCase().endsWith('.csv')) zipUseful = true
            const p = file.name
            const lower = p.toLowerCase()
            const wantXml = base(lower) === 'export.xml'
            const wantCsv = lower.endsWith('.csv') && !base(lower).startsWith('._')
            if (!wantXml && !wantCsv) return
            if (wantXml) sawAppleXml = true
            const dec = new TextDecoder('utf-8')
            const parts: string[] = []
            const entry = new Promise<void>((resolve, reject) => {
              file.ondata = (err, data, final) => {
                if (err) { reject(new ImportError(`Could not decompress ${p}: ${err.message}`)); return }
                try {
                  const text = dec.decode(data, { stream: !final })
                  if (wantXml) apple.parser.write(text)
                  else parts.push(text)
                  if (final) {
                    if (!wantXml) {
                      const full = parts.join('')
                      if (lower.includes('electrocardiograms/')) {
                        try { ecgs.push(parseEcgCsv(full, base(p))) } catch (e) { ecgErrors.push(`${base(p)}: ${(e as Error).message}`) }
                      } else csvs.push({ name: base(p), text: full })
                    }
                    resolve()
                  }
                } catch (e) { reject(e) }
              }
            })
            entry.catch(() => {}) // surfaced when awaited below
            pendingEntries.push(entry)
            file.start()
          })
          zip.register(UnzipInflate)
          zip.register(UnzipPassThrough)
        } else if (name.endsWith('.xml') || /^\s*<\?xml|^\s*</.test(new TextDecoder().decode(chunk.subarray(0, 64)))) {
          xmlDecoder = new TextDecoder('utf-8')
          sawAppleXml = true
        } else if (name.endsWith('.csv') || name.endsWith('.txt')) {
          csvDecoder = new TextDecoder('utf-8')
        } else {
          throw new ImportError(`“${src.name}” is not a supported file. Drop an Apple Health export (.zip or export.xml), Apple Watch ECG CSVs, or WHOOP CSV files.`)
        }
      }
      try {
        // Zip input goes in 64 kB slices: XML compresses 10–30×, so pushing a 1 MB chunk at once
        // inflated to a ~30 MB buffer and string in one go and nearly hit the worker's memory cap.
        if (zip) for (let o = 0; o < chunk.length; o += ZIP_SLICE) zip.push(chunk.subarray(o, o + ZIP_SLICE))
        else if (xmlDecoder) apple.parser.write(xmlDecoder.decode(chunk, { stream: true }))
        else if (csvDecoder) csvParts.push(csvDecoder.decode(chunk, { stream: true }))
      } catch (e) {
        if (e instanceof ImportError) throw e
        if (zip) throw new ImportError(`“${src.name}” could not be unzipped: it looks incomplete or damaged (${(e as Error).message}). Export again from the Health app, or unzip it yourself and choose export.xml.`)
        throw new ImportError(`Could not read “${src.name}”: ${(e as Error).message}`)
      }
      report(zip ? 'Unzipping and parsing' : 'Parsing')
    }
    if (zip) {
      try {
        zip.push(new Uint8Array(0), true)
        await Promise.all(pendingEntries)
      } catch (e) {
        if (e instanceof ImportError && !/decompress/.test(e.message)) throw e
        throw new ImportError(`“${src.name}” could not be unzipped: it looks incomplete or damaged (${(e as Error).message}). If the download or AirDrop was interrupted, export again from the Health app, or unzip it yourself and choose export.xml.`)
      }
      if (!zipUseful) throw new ImportError(`“${src.name}” has no export.xml or CSV files inside. An Apple Health export zip contains apple_health_export/export.xml.`)
    } else if (xmlDecoder) apple.parser.write(xmlDecoder.decode())
    else if (csvDecoder) { csvParts.push(csvDecoder.decode()); csvs.push({ name: src.name, text: csvParts.join('') }) }
    if (first) throw new ImportError(`“${src.name}” is empty.`)
  }
  const csvFiles = csvs
  report('Summarizing', true)

  if (sawAppleXml) {
    try { apple.parser.end() } catch (e) { throw new ImportError((e as Error).message) }
    // Loose ECG CSVs dropped next to an export.xml are recordings too.
    for (const f of csvFiles) { try { ecgs.push(parseEcgCsv(f.text, f.name)) } catch (e) { ecgErrors.push(`${f.name}: ${(e as Error).message}`) } }
    const ds = apple.acc.finish({ bytes: totalBytes, durationMs: Date.now() - t0, label: sources.map((s) => s.name).join(', ') })
    ds.ecgs = ecgs
    if (ecgErrors.length) ds.stats.notes.push(...ecgErrors)
    if (!apple.acc.sawHealthData) throw new ImportError('This XML file is not an Apple Health export (it has no <HealthData> element). Choose export.xml from the apple_health_export folder; export_cda.xml is a different format that Pulse does not read.')
    if (!ds.days.length && !ds.nights.length) throw new ImportError('This export.xml contained no steps, heart rate, HRV, sleep or workouts that Pulse can show.')
    return ds
  }
  // No export.xml: ECG CSVs alone, or WHOOP CSVs.
  const ecgLike = csvFiles.filter((f) => /sample rate|hertz|lead/i.test(f.text.slice(0, 600)))
  if (ecgLike.length && ecgLike.length === csvFiles.length || ecgs.length && !csvFiles.length) {
    for (const f of ecgLike) { try { ecgs.push(parseEcgCsv(f.text, f.name)) } catch (e) { ecgErrors.push(`${f.name}: ${(e as Error).message}`) } }
    if (!ecgs.length) throw new ImportError(ecgErrors[0] ?? 'No ECG recordings could be read.')
    return {
      kind: 'apple', synthetic: ecgs.every((e) => /synthetic/i.test(JSON.stringify(e.meta))), label: 'ECG recordings', importedAt: new Date().toISOString(), hrvMethod: 'sdnn',
      days: [], nights: [], workouts: [], ecgs,
      stats: { bytes: totalBytes, elements: ecgs.length, recordsUsed: ecgs.length, sources: [], durationMs: Date.now() - t0, notes: ecgErrors },
    }
  }
  if (!csvFiles.length) throw new ImportError('No Apple Health export.xml, ECG CSVs or WHOOP CSVs were found in these files.')
  try {
    return parseWhoopFiles(csvFiles, sources.map((s) => s.name).join(', '))
  } catch (e) {
    throw new ImportError((e as Error).message)
  }
}

/**
 * The one-click demo: simulate the synthetic persona and stream its export.xml straight into the
 * parser. With `endDate` the export ends on that day (the page passes yesterday); with
 * `experiment` the demo experiment's known effect is planted (src/experiment/demo.ts).
 */
export function importDemo(days: number, onProgress: ProgressFn, seed = 42, opts: { endDate?: string; experiment?: DemoMode } = {}): Dataset {
  const t0 = Date.now()
  const apple = createAppleParser()
  let bytes = 0
  let n = 0
  const approxTotal = days * 110_000
  const end = opts.endDate ?? addDays(DEMO_START, days - 1)
  const startDate = addDays(end, -(days - 1))
  const planted = opts.experiment ? { hrvMs: demoHrvEffect(end, opts.experiment) } : undefined
  simulate({ seed, days, startDate, hrEveryMin: 10, planted }, (chunk) => {
    apple.parser.write(chunk)
    bytes += chunk.length
    if (++n % 20 === 0) onProgress({ bytesRead: bytes, totalBytes: Math.max(bytes, approxTotal), records: apple.acc.recordsUsed, phase: 'Generating and parsing synthetic demo data' })
  })
  apple.parser.end()
  const ds = apple.acc.finish({ bytes, durationMs: Date.now() - t0, label: 'Synthetic demo data' })
  const ecgAt = (back: number, time: string) => `${addDays(end, -back)} ${time} -0500`
  ds.ecgs = [
    makeSyntheticEcg(seed + 1, 64, ecgAt(10, '08:14:02')),
    makeSyntheticEcg(seed + 2, 88, ecgAt(6, '18:40:51'), { noiseUv: 25 }),
    makeSyntheticEcg(seed + 3, 71, ecgAt(3, '07:02:13'), { ectopicEvery: 9 }),
  ].map((e, i) => parseEcgCsv(e.csv, `synthetic-ecg-${i + 1}.csv`))
  onProgress({ bytesRead: bytes, totalBytes: bytes, records: apple.acc.recordsUsed, phase: 'Done' })
  return ds
}
