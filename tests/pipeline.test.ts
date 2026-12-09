import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { importDemo, importSources, type ByteSource } from '../src/workers/importCore'
import { deleteAllData, loadDataset, saveDataset } from '../src/store/db'

const src = (name: string, data: Uint8Array | string, chunk = 65536): ByteSource => {
  const bytes = typeof data === 'string' ? strToU8(data) : data
  return {
    name, size: bytes.length,
    stream: () => new ReadableStream<Uint8Array>({
      start(c) { for (let i = 0; i < bytes.length; i += chunk) c.enqueue(bytes.subarray(i, i + chunk)); c.close() },
    }),
  }
}
const xml = readFileSync('samples/apple_health_export/export.xml')
const ecg = readFileSync('samples/apple_health_export/electrocardiograms/ecg_2026-11-20.csv')
const truth = JSON.parse(readFileSync('samples/ground-truth.json', 'utf8'))

describe('import pipeline', () => {
  it('streams a raw export.xml in small chunks with progress', async () => {
    const progress: number[] = []
    const ds = await importSources([src('export.xml', xml, 4093)], (p) => progress.push(p.bytesRead))
    expect(ds.days.length).toBe(truth.apple.days.length)
    expect(progress.length).toBeGreaterThan(1)
  })
  it('reads an Apple export .zip including ECGs (multi-byte µ split across chunks)', async () => {
    const zip = zipSync({ 'apple_health_export/export.xml': new Uint8Array(xml), 'apple_health_export/export_cda.xml': strToU8('<x/>'), 'apple_health_export/electrocardiograms/ecg_1.csv': new Uint8Array(ecg) })
    const ds = await importSources([src('export.zip', zip, 777)], () => {})
    const byDate = new Map(ds.days.map((d) => [d.date, d.steps]))
    for (const t of truth.apple.days) expect(byDate.get(t.date)).toBe(t.steps)
    expect(ds.ecgs).toHaveLength(1)
    expect(ds.ecgs[0].unit).toBe('µV')
  })
  it('reads WHOOP CSVs dropped as files and as a zip', async () => {
    const names = ['physiological_cycles.csv', 'sleeps.csv', 'workouts.csv']
    const files = names.map((n) => src(n, readFileSync(`samples/whoop/${n}`)))
    const a = await importSources(files, () => {})
    expect(a.kind).toBe('whoop')
    const zip = zipSync(Object.fromEntries(names.map((n) => [`my_whoop_data/${n}`, new Uint8Array(readFileSync(`samples/whoop/${n}`))])))
    const b = await importSources([src('whoop.zip', zip)], () => {})
    expect(b.days).toEqual(a.days)
  })
  it('gives clear errors for unsupported, empty and truncated files', async () => {
    await expect(importSources([src('photo.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47]))], () => {})).rejects.toThrow(/not a supported file/)
    await expect(importSources([src('export.xml', '')], () => {})).rejects.toThrow(/empty/)
    await expect(importSources([src('export.xml', xml.subarray(0, 50000))], () => {})).rejects.toThrow(/truncated|middle/)
  })
  it('explains damaged zips, zips without an export, and XML that is not an Apple export', async () => {
    const full = zipSync({ 'apple_health_export/export.xml': xml })
    await expect(importSources([src('export.zip', full.subarray(0, 40000))], () => {})).rejects.toThrow(/could not be unzipped: it looks incomplete or damaged/)
    await expect(importSources([src('export.zip', zipSync({ 'notes.txt': strToU8('hi') }))], () => {})).rejects.toThrow(/has no export\.xml or CSV files inside/)
    await expect(importSources([src('export_cda.xml', '<?xml version="1.0"?><ClinicalDocument></ClinicalDocument>')], () => {})).rejects.toThrow(/not an Apple Health export.*export_cda\.xml/)
    await expect(importSources([src('budget.csv', 'a,b\n1,2\n')], () => {})).rejects.toThrow(/WHOOP/)
  })
  it('builds the synthetic demo in-process', () => {
    const ds = importDemo(60, () => {})
    expect(ds.synthetic).toBe(true)
    expect(ds.nights.length).toBe(60)
    expect(ds.ecgs).toHaveLength(3)
  })
})

describe('IndexedDB store', () => {
  it('saves, loads and deletes everything', async () => {
    const ds = importDemo(10, () => {})
    await saveDataset(ds)
    const back = await loadDataset()
    expect(back?.days).toEqual(ds.days)
    await deleteAllData()
    expect(await loadDataset()).toBeNull()
  })
})
