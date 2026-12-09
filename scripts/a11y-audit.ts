/**
 * Accessibility audit: runs axe-core (WCAG 2.x A/AA rules) on every page in both themes at
 * desktop and phone sizes, and tabs through each page checking that every focused element
 * shows a visible focus indicator.
 *
 *   npm run build && CHROME_PATH=/path/to/chrome npx tsx scripts/a11y-audit.ts [--style clinical]
 *
 * With --style, every page opens with ?style=<name> (one of the design pitches, docs/STYLE-PITCHES.md).
 *
 * Exits non-zero if axe finds violations or an element has no visible focus style.
 */
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chromium, type Page } from 'playwright'
import { PAGES_BASE } from '../pages-base'

const require = createRequire(import.meta.url)
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const PORT = 4431
const BASE = `http://localhost:${PORT}${PAGES_BASE}`
const styleArg = process.argv.indexOf('--style')
const STYLE = styleArg >= 0 ? process.argv[styleArg + 1] : undefined
const START = STYLE ? `${BASE}?style=${STYLE}` : BASE
const ROUTES = ['home', 'results', 'verify', 'plan', 'new', 'trials', 'baseline', 'sleep', 'heart', 'recovery', 'training', 'steps', 'patterns', 'review', 'summary', 'lab', 'learn', 'privacy', 'styles']

async function axe(page: Page) {
  await page.evaluate(AXE)
  return page.evaluate(async () => {
    // @ts-expect-error injected global
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
    return r.violations.map((v: { id: string; impact: string; help: string; nodes: { target: string[]; failureSummary: string }[] }) => ({
      id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')} :: ${n.failureSummary.split('\n').slice(1, 2).join(' ').trim()}`),
    }))
  })
}

async function focusSweep(page: Page, max = 80) {
  const bad: string[] = []
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.evaluate(() => document.body.focus())
  const seen = new Set<string>()
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return null
      const cs = getComputedStyle(el)
      const desc = `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : ''} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)}"`
      const visible = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none')
      // A visually hidden input inside a label shows focus on the label (:focus-within).
      const parent = el.parentElement
      const viaParent = parent ? (() => { const p = getComputedStyle(parent); return p.outlineStyle !== 'none' && parseFloat(p.outlineWidth) > 0 })() : false
      return { desc, visible: !!visible || viaParent }
    })
    if (!info) continue
    if (seen.has(info.desc)) break
    seen.add(info.desc)
    if (!info.visible) bad.push(info.desc)
  }
  return { bad, count: seen.size }
}

async function main() {
  const executablePath = process.env.CHROME_PATH
  if (!executablePath) throw new Error('CHROME_PATH is not set')
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'ignore' })
  let failures = 0, severe = 0, pages = 0
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) break } catch { /* not up */ } await new Promise((r) => setTimeout(r, 200)) }
    const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] })
    for (const [size, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
      for (const theme of ['dark', 'light']) {
        const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' })
        await ctx.addInitScript((t) => localStorage.setItem('pulse-theme', t), theme)
        let page = await ctx.newPage()
        await page.clock.setFixedTime(new Date('2026-12-01T10:00:00'))
        const check = async (label: string) => {
          await page.waitForSelector('main h1, main h2', { timeout: 60000 })
          await page.waitForTimeout(150)
          const v = await axe(page)
          const f = size === 'desktop' ? await focusSweep(page) : { bad: [], count: 0 }
          report(`${STYLE ? `${STYLE} ` : ''}${size}/${theme} ${label}`, v, f)
        }
        const go = async (r: string) => { await page.evaluate((h) => { location.hash = h }, `#/${r}`); await page.waitForTimeout(300) }
        // Empty state first: the experiment intro, the import page, the builder without data, the explainers.
        await page.goto(START)
        await check('home (no data)')
        for (const r of ['import', 'new', 'trials', 'privacy']) { await go(r); await check(`${r} (no data)`) }
        // The in-progress demo: today's plan, the calendar and the sealed results.
        await go('home')
        await page.getByRole('button', { name: /still in progress/ }).click()
        await page.waitForSelector('.today-card', { timeout: 120000 })
        await check('home (running)')
        for (const r of ['plan', 'results']) { await go(r); await check(`${r} (running)`) }
        await ctx.close()
        // A fresh browser profile for the finished demo and every other page.
        const ctx2 = await browser.newContext({ viewport, reducedMotion: 'reduce' })
        await ctx2.addInitScript((t) => localStorage.setItem('pulse-theme', t), theme)
        page = await ctx2.newPage()
        await page.clock.setFixedTime(new Date('2026-12-01T10:00:00'))
        await page.goto(START)
        await page.getByRole('button', { name: /finished demo experiment/ }).click()
        await page.waitForSelector('.today-card', { timeout: 120000 })
        for (const r of ROUTES) { await go(r); await check(r) }
        // E9: the opened result-file card, and a checked result file.
        await go('results')
        await page.getByRole('button', { name: /Save a verifiable result file/ }).click()
        await check('results (result file open)')
        const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save result file', exact: true }).click()])
        const file = join(tmpdir(), `pulse-a11y-${process.pid}.json`)
        await dl.saveAs(file)
        await go('verify')
        await page.locator('input[type=file]').setInputFiles(file)
        await page.waitForSelector('.verify-result')
        await check('verify (file checked)')
        // The builder's later steps.
        await go('new')
        await page.getByRole('radio', { name: /Evening walk/ }).click()
        for (const step of ['outcome', 'design', 'lock']) {
          if (step === 'design') await page.getByRole('radio', { name: /HRV/ }).click()
          await page.getByRole('button', { name: 'Next', exact: true }).click()
          await check(`new (${step} step)`)
        }
        await ctx2.close()
      }
    }
    await browser.close()
  } finally {
    server.kill()
  }
  function report(label: string, v: Awaited<ReturnType<typeof axe>>, f: { bad: string[]; count: number }) {
    const n = v.length + f.bad.length
    failures += n
    pages++
    severe += v.filter((x) => x.impact === 'serious' || x.impact === 'critical').length
    console.log(`${n ? '✗' : '✓'} ${label}: ${v.length} axe violation types${f.count ? `, ${f.count} focus stops, ${f.bad.length} without visible focus` : ''}`)
    for (const x of v) console.log(`    [${x.impact}] ${x.id}: ${x.help}\n      ${x.nodes.join('\n      ')}`)
    for (const b of f.bad) console.log(`    no focus style: ${b}`)
  }
  console.log(`\n${pages} page states checked; ${severe} serious or critical axe violation types`)
  console.log(failures ? `${failures} problems` : 'No problems found')
  process.exit(failures ? 1 : 0)
}

main().catch((e) => { console.error(e); process.exit(1) })
