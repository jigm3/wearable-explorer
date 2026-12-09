// Capture screenshots of every view at desktop and phone sizes, in both themes.
//   npm run build && npx tsx scripts/screenshot.ts [--out screenshots] [--only home,sleep] [--themes dark,light] [--sizes desktop,phone] [--style clinical]
// With --style, pages open with ?style=<name> (a design pitch) and files are named <style>-<shot>-<size>-<theme>.png.
// Uses the preinstalled Chrome from CHROME_PATH (never downloads a browser) against `vite preview`.
import { chromium, type Page } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PAGES_BASE } from '../pages-base'

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined }
const STYLE = arg('style')
const OUT = arg('out') ?? (STYLE ? 'screenshots/styles' : 'screenshots')
const ONLY = arg('only')?.split(',')
const THEMES = (arg('themes') ?? 'dark,light').split(',')
const SIZES = (arg('sizes') ?? 'desktop,phone').split(',')
const PORT = 4321
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = `http://localhost:${PORT}${PAGES_BASE}`
const START = STYLE ? `${BASE}?style=${STYLE}` : BASE
const VIEWPORTS: Record<string, { width: number; height: number }> = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } }

interface Shot { name: string; full?: boolean; run: (p: Page) => Promise<void> }

const settle = (p: Page) => p.waitForTimeout(650)
const nav = (hash: string) => async (p: Page) => { await p.evaluate((h) => { location.hash = h }, hash); await p.waitForSelector('main h1, main h2'); await settle(p) }
const next = async (p: Page) => { await p.getByRole('button', { name: 'Next', exact: true }).click(); await p.evaluate(() => scrollTo(0, 0)); await settle(p) }

// The clock is fixed (see main) so the demo data, plan and dates are identical in every run.
const SHOTS: Shot[] = [
  { name: 'experiment-intro', full: true, run: async (p) => { await p.goto(START); await p.waitForSelector('.exp-hero'); await settle(p) } },
  { name: 'import', full: true, run: nav('#/import') },
  { name: 'importing', run: async (p) => {
    await nav('#/home')(p)
    await p.getByRole('button', { name: /still in progress/ }).click()
    await p.waitForSelector('.progress-card')
    await p.waitForFunction(() => Number(document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow') ?? 0) >= 25, null, { timeout: 30000 })
  } },
  { name: 'experiment-today', full: true, run: async (p) => { await p.waitForSelector('.today-card', { timeout: 120000 }); await settle(p) } },
  { name: 'plan-calendar', full: true, run: nav('#/plan') },
  { name: 'results-sealed', full: true, run: nav('#/results') },
  // Start over with the finished demo: delete everything, as a person would from the Privacy page.
  { name: 'experiment-finished', full: true, run: async (p) => {
    await nav('#/privacy')(p)
    p.once('dialog', (d) => d.accept())
    await p.locator('main .btn-danger').click()
    await p.waitForTimeout(500)
    await nav('#/home')(p)
    await p.getByRole('button', { name: /finished demo experiment/ }).click()
    await p.waitForSelector('.today-card', { timeout: 120000 })
    await settle(p)
  } },
  { name: 'results-report', full: true, run: async (p) => {
    await nav('#/results')(p)
    if ((p.viewportSize()?.width ?? 0) < 1000) return
    const theme = await p.evaluate(() => document.documentElement.dataset.theme ?? 'dark')
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Save report as PNG/ }).click()])
    if (!STYLE && (!ONLY || ONLY.includes('results-report'))) await dl.saveAs(join(OUT, `experiment-report-example-${theme}.png`))
  } },
  { name: 'builder-habit', full: true, run: async (p) => { await nav('#/new')(p); await p.getByRole('radio', { name: /Screens before bed/ }).click(); await settle(p) } },
  { name: 'builder-outcome', full: true, run: async (p) => { await next(p); await p.getByRole('radio', { name: /HRV/ }).click(); await settle(p) } },
  { name: 'builder-design', full: true, run: next },
  { name: 'builder-lock', full: true, run: next },
  { name: 'trials', full: true, run: nav('#/trials') },
  { name: 'baseline', full: true, run: nav('#/baseline') },
  { name: 'sleep', full: true, run: nav('#/sleep') },
  { name: 'heart', full: true, run: nav('#/heart') },
  { name: 'recovery', full: true, run: nav('#/recovery') },
  { name: 'training', full: true, run: nav('#/training') },
  { name: 'steps', full: true, run: nav('#/steps') },
  { name: 'patterns', full: true, run: nav('#/patterns') },
  { name: 'explainer', full: true, run: nav('#/learn') },
  { name: 'ecg-lab', full: true, run: nav('#/lab') },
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
    if (!STYLE && (!ONLY || ONLY.includes('summary-card'))) await dl.saveAs(join(OUT, `summary-card-example-${theme}.png`))
    await p.getByRole('status').filter({ hasText: 'Saved' }).waitFor()
  } },
  { name: 'month-review', full: true, run: async (p) => { await nav('#/review')(p); await p.waitForTimeout(900) } },
  { name: 'month-review-sleep', full: true, run: async (p) => { await p.getByRole('button', { name: /^Next/ }).click(); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(1400) } },
  { name: 'styles', full: true, run: nav('#/styles') },
  // Last, because it replaces the demo data: the synthetic WHOOP export, so Recovery has content.
  { name: 'recovery-whoop', full: true, run: async (p) => {
    await nav('#/import')(p)
    await p.setInputFiles('input[type=file]', ['physiological_cycles.csv', 'sleeps.csv', 'workouts.csv'].map((f) => join(ROOT, 'samples', 'whoop', f)))
    await p.waitForFunction(() => location.hash !== '#/import', null, { timeout: 60000 })
    await nav('#/recovery')(p)
    await p.waitForSelector('main .chart-card, main svg', { timeout: 30000 })
    await settle(p)
  } },
]

async function main() {
  const executablePath = process.env.CHROME_PATH
  if (!executablePath) throw new Error('CHROME_PATH is not set')
  mkdirSync(OUT, { recursive: true })
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'ignore' })
  const saved: string[] = []
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) break } catch { /* not up */ } await new Promise((r) => setTimeout(r, 200)) }
    const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] })
    for (const size of SIZES) for (const theme of THEMES) {
      const ctx = await browser.newContext({ viewport: VIEWPORTS[size], deviceScaleFactor: 1, colorScheme: theme as 'dark' | 'light' })
      await ctx.addInitScript((t) => localStorage.setItem('pulse-theme', t), theme)
      const page = await ctx.newPage()
      await page.clock.setFixedTime(new Date('2026-12-01T10:00:00'))
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
      for (const s of SHOTS) {
        await s.run(page)
        if (ONLY && !ONLY.includes(s.name)) continue
        const file = join(OUT, `${STYLE ? `${STYLE}-` : ''}${s.name}-${size}-${theme}.png`)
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
