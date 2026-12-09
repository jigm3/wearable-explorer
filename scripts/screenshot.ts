// Capture screenshots of every view at desktop and phone sizes, in both themes.
//   npm run build && npx tsx scripts/screenshot.ts [--out screenshots] [--only home,sleep] [--themes dark,light] [--sizes desktop,phone]
// Uses the preinstalled Chrome from CHROME_PATH (never downloads a browser) against `vite preview`.
import { chromium, type Page } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PAGES_BASE } from '../pages-base'

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined }
const OUT = arg('out') ?? 'screenshots'
const ONLY = arg('only')?.split(',')
const THEMES = (arg('themes') ?? 'dark,light').split(',')
const SIZES = (arg('sizes') ?? 'desktop,phone').split(',')
const PORT = 4321
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = `http://localhost:${PORT}${PAGES_BASE}`
const VIEWPORTS: Record<string, { width: number; height: number }> = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } }

interface Shot { name: string; full?: boolean; run: (p: Page) => Promise<void> }

const settle = (p: Page) => p.waitForTimeout(650)
const nav = (hash: string) => async (p: Page) => { await p.evaluate((h) => { location.hash = h }, hash); await p.waitForSelector('main .card'); await settle(p) }

const SHOTS: Shot[] = [
  { name: 'empty-state', run: async (p) => { await p.evaluate(() => indexedDB.deleteDatabase('pulse-local')); await p.goto(BASE); await p.waitForSelector('.dropzone'); await settle(p) } },
  { name: 'importing', run: async (p) => {
    await p.getByRole('button', { name: /synthetic demo/i }).click()
    await p.waitForSelector('.progress-card')
    await p.waitForFunction(() => Number(document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow') ?? 0) >= 25, null, { timeout: 30000 })
  } },
  { name: 'dashboard', full: true, run: async (p) => { await p.waitForSelector('.metric', { timeout: 120000 }); await settle(p) } },
  { name: 'sleep', full: true, run: nav('#/sleep') },
  { name: 'heart', full: true, run: nav('#/heart') },
  { name: 'recovery', full: true, run: nav('#/recovery') },
  { name: 'training', full: true, run: nav('#/training') },
  { name: 'steps', full: true, run: nav('#/steps') },
  { name: 'patterns', full: true, run: nav('#/patterns') },
  { name: 'explainer', full: true, run: nav('#/learn') },
  { name: 'ecg-lab', full: true, run: nav('#/ecg') },
  { name: 'ecg-mitbih', full: true, run: async (p) => {
    await p.selectOption('.ecg-sources select', 'mit:119')
    await p.waitForFunction(() => /MIT-BIH record 119/.test(document.querySelector('#trace-t')?.textContent ?? ''))
    await settle(p)
  } },
  { name: 'privacy', full: true, run: nav('#/privacy') },
  // The summary image page, and the PNG it downloads (kept once per theme as an example output).
  { name: 'summary-card', full: true, run: async (p) => {
    await nav('#/summary')(p)
    if ((p.viewportSize()?.width ?? 0) < 1000) return
    const theme = await p.evaluate(() => document.documentElement.dataset.theme ?? 'dark')
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download PNG' }).click()])
    if (!ONLY || ONLY.includes('summary-card')) await dl.saveAs(join(OUT, `summary-card-example-${theme}.png`))
    await p.getByRole('status').filter({ hasText: 'Saved' }).waitFor()
  } },
  { name: 'month-review', full: true, run: async (p) => { await nav('#/review')(p); await p.waitForTimeout(900) } },
  { name: 'month-review-sleep', full: true, run: async (p) => { await p.getByRole('button', { name: /^Next/ }).click(); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(1400) } },
  { name: 'month-review-training', full: true, run: async (p) => { await p.getByRole('button', { name: /Training$/ }).click(); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(1600) } },
  // Last, because it replaces the demo data: the synthetic WHOOP export, so Recovery has content.
  { name: 'whoop-overview', full: true, run: async (p) => {
    await p.evaluate(() => { location.hash = '#/import' })
    await p.setInputFiles('input[type=file]', ['physiological_cycles.csv', 'sleeps.csv', 'workouts.csv'].map((f) => join(ROOT, 'samples', 'whoop', f)))
    await p.waitForFunction(() => location.hash === '#/' && !!document.querySelector('.metric'), null, { timeout: 60000 })
    await settle(p)
  } },
  { name: 'recovery-whoop', full: true, run: nav('#/recovery') },
]

async function main() {
  const executablePath = process.env.CHROME_PATH
  if (!executablePath) throw new Error('CHROME_PATH is not set')
  mkdirSync(OUT, { recursive: true })
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
  const saved: string[] = []
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) break } catch { /* not up */ } await new Promise((r) => setTimeout(r, 200)) }
    const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] })
    for (const size of SIZES) for (const theme of THEMES) {
      const ctx = await browser.newContext({ viewport: VIEWPORTS[size], deviceScaleFactor: 1, colorScheme: theme as 'dark' | 'light' })
      await ctx.addInitScript((t) => localStorage.setItem('pulse-theme', t), theme)
      const page = await ctx.newPage()
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
      await page.goto(BASE)
      for (const s of SHOTS) {
        await s.run(page)
        if (ONLY && !ONLY.includes(s.name)) continue
        const file = join(OUT, `${s.name}-${size}-${theme}.png`)
        // Park the pointer outside the page so a hover state from the last click is not captured.
        await page.mouse.move(0, 0)
        await page.waitForTimeout(80)
        await page.screenshot({ path: file, fullPage: !!s.full })
        saved.push(file)
      }
      if (errors.length) console.log(`[${size}/${theme}] console errors:`, errors)
      await ctx.close()
    }
    await browser.close()
  } finally { server.kill() }
  console.log(`Saved ${saved.length} screenshots to ${OUT}/`)
}

main().catch((e) => { console.error(e); process.exit(1) })
