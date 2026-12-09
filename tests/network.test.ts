/**
 * Privacy check in a real browser: importing and browsing must make zero data-carrying
 * network requests. Builds the app, serves the production build locally, records every
 * request, then imports the synthetic demo and the sample export zip and visits every page.
 *
 * Needs a Chromium binary in CHROME_PATH (Playwright never downloads one here); skipped
 * without it. Run alone with: npx vitest run tests/network.test.ts
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync } from 'fflate'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chromium, type Browser } from 'playwright'
import { PAGES_BASE } from '../pages-base'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OUT = join(ROOT, 'node_modules', '.cache', 'pulse-network-test')
const PORT = 4417
const BASE = `http://localhost:${PORT}${PAGES_BASE}`
const chrome = process.env.CHROME_PATH

interface Req { url: string; method: string; type: string; hasBody: boolean; phase: string }

describe.skipIf(!chrome)('network privacy (real browser)', () => {
  let server: ChildProcess | undefined
  let browser: Browser | undefined

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true })
    const vite = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
    const b = spawnSync(process.execPath, [vite, 'build', '--outDir', join(OUT, 'dist'), '--emptyOutDir', '--logLevel', 'error'], {
      // Vitest sets NODE_ENV=test, which would give a non-production build (no service worker, dev React).
      cwd: ROOT, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' },
    })
    if (b.status !== 0) throw new Error(`vite build failed: ${b.stderr}`)
    server = spawn(process.execPath, [vite, 'preview', '--outDir', join(OUT, 'dist'), '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' })
    for (let i = 0; i < 100; i++) { try { if ((await fetch(BASE)).ok) break } catch { /* starting */ } await new Promise((r) => setTimeout(r, 100)) }
    // A zip laid out like Apple's export, built from the synthetic samples in the repo.
    const files: Record<string, Uint8Array> = {}
    const add = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f)
        if (statSync(p).isDirectory()) add(p)
        else files[relative(join(ROOT, 'samples'), p).replace(/\\/g, '/')] = readFileSync(p)
      }
    }
    add(join(ROOT, 'samples', 'apple_health_export'))
    writeFileSync(join(OUT, 'export.zip'), zipSync(files))
    browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    server?.kill()
  })

  it('makes no cross-origin requests and sends no data while importing and browsing', async () => {
    const ctx = await browser!.newContext({ viewport: { width: 1280, height: 900 } })
    const page = await ctx.newPage()
    const reqs: Req[] = []
    const sockets: string[] = []
    let phase = 'page load'
    page.on('request', (r) => reqs.push({ url: r.url(), method: r.method(), type: r.resourceType(), hasBody: !!r.postDataBuffer(), phase }))
    page.on('websocket', (w) => sockets.push(w.url()))
    // Anything leaving the local server is aborted (and recorded above), so a leak cannot succeed even before the assertions.
    await ctx.route('**/*', (route) => (route.request().url().startsWith(BASE) ? route.continue() : route.abort()))
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))

    await page.goto(BASE)
    await page.getByRole('button', { name: /finished demo experiment/i }).waitFor()

    // Everything from here to the reload runs with the network switched off: importing and
    // browsing must not need it (only the MIT-BIH excerpts load on first use).
    await page.waitForTimeout(300) // let the import worker that starts on page load finish loading
    // ...and the service worker finish caching the app (what a first online visit does).
    const swScope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
    expect(swScope).toBe(BASE)
    await ctx.setOffline(true)

    phase = 'demo import (offline)'
    await page.getByRole('button', { name: /finished demo experiment/i }).click()
    await page.waitForSelector('.today-card', { timeout: 60_000 })

    phase = 'browsing (offline)'
    for (const r of ['results', 'plan', 'new', 'baseline', 'sleep', 'heart', 'recovery', 'training', 'steps', 'patterns', 'review', 'summary', 'trials', 'learn', 'lab', 'styles', 'privacy', 'home']) {
      await page.evaluate((h) => { location.hash = h }, `#/${r}`)
      await page.waitForSelector('main .card')
    }

    phase = 'zip import (offline)'
    await page.evaluate(() => { location.hash = '#/import' })
    await page.setInputFiles('input[type=file]', join(OUT, 'export.zip'))
    await page.waitForFunction(() => location.hash === '#/' && !!document.querySelector('.today-card'), null, { timeout: 60_000 })
    const label = await page.evaluate(() => document.title)
    expect(label).toMatch(/Experiment/)
    phase = 'report image download (offline)'
    await page.evaluate(() => { location.hash = '#/results' })
    const [report] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save report as PNG' }).click()])
    expect(report.url()).toMatch(/^blob:/)
    phase = 'summary image download (offline)'
    await page.evaluate(() => { location.hash = '#/summary' })
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PNG' }).click()])
    expect(download.url()).toMatch(/^blob:/) // made in the page, not fetched from anywhere
    await page.evaluate(() => { location.hash = '#/sleep' })
    await page.waitForSelector('main .card')
    await ctx.setOffline(false)

    phase = 'ECG excerpt'
    await page.evaluate(() => { location.hash = '#/lab' })
    await page.selectOption('.ecg-sources select', 'mit:119')
    await page.waitForFunction(() => /MIT-BIH record 119/.test(document.querySelector('#trace-t')?.textContent ?? ''))
    await page.evaluate(() => { location.hash = '#/sleep' })
    await page.waitForSelector('main .card')

    phase = 'reload from storage'
    // Offline reload: the service worker serves the app shell and IndexedDB the data, so the
    // installed app opens with no network at all.
    await ctx.setOffline(true)
    await page.reload()
    await page.waitForSelector('.chart-card', { timeout: 30_000 }) // still on #/sleep, data loaded from IndexedDB
    await ctx.setOffline(false)

    phase = 'delete'
    await page.evaluate(() => { location.hash = '#/privacy' })
    page.once('dialog', (d) => d.accept())
    await page.getByRole('button', { name: 'Delete all my data' }).last().click()
    await page.getByText('Deleted. Pulse holds no health data').waitFor()

    await ctx.close()

    const crossOrigin = reqs.filter((r) => !r.url.startsWith(BASE))
    const withBody = reqs.filter((r) => r.hasBody || r.method !== 'GET')
    const afterLoad = reqs.filter((r) => r.phase !== 'page load' && r.phase !== 'reload from storage')
    const notOwnAsset = afterLoad.filter((r) => !new URL(r.url).pathname.startsWith(`${PAGES_BASE}assets/`))
    console.log(`network test: ${reqs.length} requests in total, ${afterLoad.length} after the first page load (${[...new Set(afterLoad.map((r) => new URL(r.url).pathname.replace(/-[\w-]{8}\./, '.')))].join(', ')})`)

    expect(errors).toEqual([])
    expect(crossOrigin.map((r) => r.url)).toEqual([])
    expect(withBody.map((r) => `${r.method} ${r.url}`)).toEqual([])
    expect(sockets).toEqual([])
    // After the page has loaded, the only requests are the app's own static code chunks (the
    // import worker, a lazily loaded ECG excerpt), never anything carrying data.
    expect(notOwnAsset.map((r) => r.url)).toEqual([])
    for (const r of afterLoad) expect(new URL(r.url).search, r.url).toBe('')
  }, 180_000)
})
