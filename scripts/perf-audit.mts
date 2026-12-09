// Performance self-audit (stretch item). Measures, on this machine:
//   1. bundle size (raw and gzip) of the production build;
//   2. parse speed and peak memory for ~100 MB and ~500 MB synthetic Apple Health exports
//      (plus the 100 MB one zipped, as Apple delivers it), in a heap-capped worker thread;
//   3. in Chrome: first paint, and time to first chart after importing those files and after
//      a reload with data already stored, unthrottled and with 4× CPU slowdown.
// Writes docs/PERFORMANCE.md. Usage: CHROME_PATH=/path/to/chrome npx tsx scripts/perf-audit.mts [--mb 100,500] [--out file]
// Needs a fresh `npm run build`. The large files go to node_modules/.cache/pulse-perf/ (gitignored).
import { spawn } from 'node:child_process'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { gzipSync, Zip, ZipDeflate } from 'fflate'
import { chromium, type Page } from 'playwright'
import { optionsForSize, writeStreamed } from './make-synthetic.ts'
import { PAGES_BASE } from '../pages-base.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = join(ROOT, 'node_modules', '.cache', 'pulse-perf')
const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined }
const SIZES = (arg('mb') ?? '100,500').split(',').map(Number)
const OUT_MD = arg('out') ?? join(ROOT, 'docs', 'PERFORMANCE.md')
const HEAP_CAP_MB = 160
const PORT = 4433
const URL_BASE = `http://localhost:${PORT}${PAGES_BASE}`
const kb = (b: number) => `${(b / 1024).toFixed(1)} kB`
const s = (ms: number) => `${(ms / 1000).toFixed(2)} s`

// ---------------------------------------------------------------- 1. bundle
function bundle() {
  const dir = join(ROOT, 'dist', 'assets')
  if (!existsSync(dir)) throw new Error('Run `npm run build` first.')
  const files = readdirSync(dir).map((f) => {
    const buf = readFileSync(join(dir, f))
    return { f, raw: buf.length, gz: gzipSync(buf, { level: 9 }).length }
  })
  const html = readFileSync(join(ROOT, 'dist', 'index.html'), 'utf8')
  const initial = files.filter((x) => html.includes(x.f))
  const by = (re: RegExp) => files.filter((x) => re.test(x.f))
  const sum = (xs: typeof files, k: 'raw' | 'gz') => xs.reduce((a, x) => a + x[k], 0)
  return {
    initial, js: by(/\.js$/), css: by(/\.css$/), woff2: by(/\.woff2$/), woff: by(/\.woff$/), sum,
    worker: files.find((x) => x.f.startsWith('import.worker')),
  }
}

// ---------------------------------------------------------------- 2. parse in a worker
interface ParseResult { ok: boolean; ms: number; bytes: number; peakHeapMB: number; peakRssMB: number; days: number; records: number; error?: string }
function parseInWorker(path: string, name: string): Promise<ParseResult> {
  return new Promise((resolve, reject) => {
    const w = new Worker(join(ROOT, 'scripts', 'perf', 'parse.worker.mts'), {
      workerData: { path, name }, execArgv: ['--import', 'tsx'], resourceLimits: { maxOldGenerationSizeMb: HEAP_CAP_MB },
    })
    w.once('message', resolve)
    w.once('error', reject)
    w.once('exit', (code) => { if (code !== 0) reject(new Error(`worker exited with ${code}`)) })
  })
}

async function zipFile(src: string, dest: string) {
  if (existsSync(dest) && statSync(dest).mtimeMs > statSync(src).mtimeMs) return
  await new Promise<void>((resolve, reject) => {
    const out = createWriteStream(dest)
    const zip = new Zip((err, chunk, final) => { if (err) reject(err); else { out.write(chunk); if (final) out.end(resolve) } })
    const entry = new ZipDeflate('apple_health_export/export.xml', { level: 6 })
    zip.add(entry)
    const rs = createReadStream(src, { highWaterMark: 1 << 20 })
    rs.on('data', (c) => entry.push(new Uint8Array(c as Buffer)))
    rs.on('end', () => { entry.push(new Uint8Array(0), true); zip.end() })
    rs.on('error', reject)
  })
}

// ---------------------------------------------------------------- 3. browser timings
// "First chart" is timed inside the page (a MutationObserver marks the first Overview sparkline),
// because timing from Node through Playwright adds up to ~0.5 s of jitter.
const CHART_MARK = () => {
  const mo = new MutationObserver(() => { if (document.querySelector('.metric svg path')) { performance.mark('pulse:first-chart'); mo.disconnect() } })
  document.addEventListener('DOMContentLoaded', () => mo.observe(document.body, { subtree: true, childList: true }))
}
async function firstChart(page: Page) {
  await page.waitForSelector('.metric svg path', { timeout: 600_000 })
}
async function marks(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => Object.fromEntries(performance.getEntriesByType('mark').map((m) => [m.name, m.startTime])))
}

async function main() {
  const chrome = process.env.CHROME_PATH
  if (!chrome) throw new Error('CHROME_PATH is not set')
  mkdirSync(CACHE, { recursive: true })
  const b = bundle()

  // Synthetic files (cached between runs; regenerated if missing).
  const files: { mb: number; xml: string; bytes: number; days: number }[] = []
  for (const mb of SIZES) {
    const xml = join(CACHE, `export-${mb}mb.xml`)
    const opts = optionsForSize(mb)
    if (!existsSync(xml)) { process.stdout.write(`generating ${mb} MB… `); writeStreamed(xml, opts); console.log('done') }
    files.push({ mb, xml, bytes: statSync(xml).size, days: opts.days! })
  }
  const zip100 = files.find((f) => f.mb === 100)
  const zipPath = zip100 ? join(CACHE, 'export-100mb.zip') : null
  if (zip100 && zipPath) await zipFile(zip100.xml, zipPath)

  const parse: { label: string; bytes: number; r: ParseResult }[] = []
  for (const f of files) {
    const r = await parseInWorker(f.xml, 'export.xml'); parse.push({ label: `${f.mb} MB export.xml`, bytes: f.bytes, r })
    console.log(`parse ${f.mb} MB: ${s(r.ms)}, heap ${r.peakHeapMB.toFixed(0)} MB`)
  }
  if (zipPath) {
    const r = await parseInWorker(zipPath, 'export.zip'); parse.push({ label: '100 MB export.xml, zipped', bytes: statSync(zipPath).size, r })
    console.log(`parse zip: ${s(r.ms)}`)
  }

  // Browser.
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' })
  const browserRows: string[][] = []
  let chromeVersion = ''
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(URL_BASE)).ok) break } catch { /* starting */ } await new Promise((r) => setTimeout(r, 200)) }
    const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] })
    chromeVersion = browser.version()
    for (const throttle of [1, 4]) {
      // Cold first visit: first contentful paint of the empty state.
      {
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
        const page = await ctx.newPage()
        const cdp = await ctx.newCDPSession(page)
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle })
        await page.goto(URL_BASE)
        await page.waitForSelector('.dropzone')
        const fcp = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? NaN)
        browserRows.push([`${throttle}×`, 'First visit, empty state', 'first contentful paint', s(fcp)])
        await ctx.close()
      }
      for (const f of [...files, ...(zipPath ? [{ mb: 100, xml: zipPath, bytes: statSync(zipPath).size, days: 0, zip: true }] : [])]) {
        if (throttle > 1 && f.mb > 100) continue // 500 MB at 4× would take minutes and says nothing new
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
        await ctx.addInitScript(CHART_MARK)
        const page = await ctx.newPage()
        const cdp = await ctx.newCDPSession(page)
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle })
        await page.goto(URL_BASE)
        await page.waitForSelector('.dropzone')
        const what = 'zip' in f ? `${f.mb} MB export, zipped` : `${f.mb} MB export.xml`
        await page.setInputFiles('input[type=file]', f.xml)
        await firstChart(page)
        const m = await marks(page)
        const wall = m['pulse:first-chart'] - m['pulse:import-start']
        const heap = await page.evaluate(() => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0)
        browserRows.push([`${throttle}×`, `Import ${what}`, `first chart ${s(wall)} (parse ${s(m['pulse:parsed'] - m['pulse:import-start'])}, save ${s(m['pulse:saved'] - m['pulse:parsed'])})`, `page heap ${(heap / 1e6).toFixed(0)} MB`])
        console.log(browserRows[browserRows.length - 1].join(' | '))
        // Reload: data comes from IndexedDB.
        await page.reload()
        await firstChart(page)
        const m2 = await marks(page)
        browserRows.push([`${throttle}×`, `Reload with ${what} stored`, `first chart ${s(m2['pulse:first-chart'])} after navigation start`, `data loaded from IndexedDB at ${s(m2['pulse:loaded'])}`])
        console.log(browserRows[browserRows.length - 1].join(' | '))
        await ctx.close()
      }
    }
    await browser.close()
  } finally { server.kill() }

  // ---------------------------------------------------------------- report
  const cpu = cpus()[0]?.model ?? 'unknown CPU'
  const L: string[] = []
  L.push('# Performance self-audit', '')
  L.push(`Generated by \`scripts/perf-audit.mts\` on ${new Date().toISOString().slice(0, 10)}: ${cpus().length} × ${cpu}, Node ${process.version}, Chrome ${chromeVersion}. Numbers are from one run on this machine; expect different absolute values elsewhere.`, '')
  L.push('## Bundle', '')
  L.push('| Part | Files | Raw | Gzip |', '|---|---:|---:|---:|')
  L.push(`| **Initial load** (in \`index.html\`) | ${b.initial.length} | ${kb(b.sum(b.initial, 'raw'))} | **${kb(b.sum(b.initial, 'gz'))}** |`)
  L.push(`| All JavaScript (incl. lazy chunks, worker) | ${b.js.length} | ${kb(b.sum(b.js, 'raw'))} | ${kb(b.sum(b.js, 'gz'))} |`)
  if (b.worker) L.push(`| …of which the import worker | 1 | ${kb(b.worker.raw)} | ${kb(b.worker.gz)} |`)
  L.push(`| CSS | ${b.css.length} | ${kb(b.sum(b.css, 'raw'))} | ${kb(b.sum(b.css, 'gz'))} |`)
  L.push(`| Fonts, WOFF2 (browser downloads only the subsets a page uses) | ${b.woff2.length} | ${kb(b.sum(b.woff2, 'raw'))} | – |`)
  L.push('')
  L.push('JavaScript chunks:', '', '| File | Raw | Gzip |', '|---|---:|---:|')
  for (const x of [...b.js].sort((a, c) => c.raw - a.raw)) L.push(`| \`${x.f.replace(/-[\w-]{8}\.js$/, '.js')}\` | ${kb(x.raw)} | ${kb(x.gz)} |`)
  L.push('', `## Parse speed (Node worker thread, V8 heap capped at ${HEAP_CAP_MB} MB)`, '')
  L.push('The same import pipeline the browser worker runs (`src/workers/importCore.ts`), reading from disk in 1 MB chunks.', '')
  L.push('| Input | Size | Time | Throughput | Peak worker heap | Peak process RSS | Days |', '|---|---:|---:|---:|---:|---:|---:|')
  // Throughput is per MB of XML, so the zipped row is comparable (its file is much smaller).
  const xmlBytes = (p: (typeof parse)[number]) => (p.label.includes('zipped') ? (zip100?.bytes ?? p.bytes) : p.bytes)
  for (const p of parse) L.push(`| ${p.label} | ${(p.bytes / 1e6).toFixed(p.bytes < 1e7 ? 1 : 0)} MB | ${s(p.r.ms)} | ${(xmlBytes(p) / 1e6 / (p.r.ms / 1000)).toFixed(0)} MB/s of XML | ${p.r.peakHeapMB.toFixed(0)} MB | ${p.r.peakRssMB.toFixed(0)} MB | ${p.r.days} |`)
  L.push('', '## In the browser (Chrome, 1440×900, service worker off so every run is a cold load)', '')
  L.push('CPU slowdown of 4× (Chrome DevTools throttling) roughly approximates a mid-range phone. "First chart" is timed in the page: from the import starting to the first Overview sparkline being drawn (reading, parsing, saving to IndexedDB and rendering), or from navigation start on a reload. Chrome’s CPU throttling slows the page’s main thread but not the import worker, so the 4× import rows mostly show the main-thread share; real phones are slower at parsing too.', '')
  L.push('| CPU | Scenario | Result | Notes |', '|---|---|---|---|')
  for (const r of browserRows) L.push(`| ${r.join(' | ')} |`)
  L.push('')
  writeFileSync(OUT_MD, L.join('\n'))
  console.log(`wrote ${OUT_MD}`)
}

main().catch((e) => { console.error(e); process.exit(1) })
