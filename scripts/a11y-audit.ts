/**
 * Accessibility audit: runs axe-core (WCAG 2.x A/AA rules) on every page in both themes at
 * desktop and phone sizes, and tabs through each page checking that every focused element
 * shows a visible focus indicator.
 *
 *   npm run build && CHROME_PATH=/path/to/chrome npx tsx scripts/a11y-audit.ts
 *
 * Exits non-zero if axe finds violations or an element has no visible focus style.
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chromium, type Page } from 'playwright'
import { PAGES_BASE } from '../pages-base'

const require = createRequire(import.meta.url)
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const PORT = 4431
const BASE = `http://localhost:${PORT}${PAGES_BASE}`
const ROUTES = ['', 'sleep', 'heart', 'recovery', 'training', 'steps', 'patterns', 'ecg', 'learn', 'privacy', 'summary', 'review']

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
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
  let failures = 0
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) break } catch { /* not up */ } await new Promise((r) => setTimeout(r, 200)) }
    const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] })
    for (const [size, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
      for (const theme of ['dark', 'light']) {
        const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' })
        await ctx.addInitScript((t) => localStorage.setItem('pulse-theme', t), theme)
        const page = await ctx.newPage()
        await page.goto(BASE)
        // Empty state first, then load the demo for the data pages.
        await page.waitForSelector('.dropzone')
        const empty = await axe(page)
        const emptyFocus = size === 'desktop' ? await focusSweep(page) : { bad: [], count: 0 }
        report(`${size}/${theme} welcome`, empty, emptyFocus)
        await page.getByRole('button', { name: /synthetic demo/i }).click()
        await page.waitForSelector('.metric', { timeout: 60000 })
        for (const r of ROUTES) {
          await page.evaluate((h) => { location.hash = h }, `#/${r}`)
          await page.waitForSelector('main .card')
          await page.waitForTimeout(150)
          const v = await axe(page)
          const f = size === 'desktop' ? await focusSweep(page) : { bad: [], count: 0 }
          report(`${size}/${theme} ${r || 'overview'}`, v, f)
        }
        await ctx.close()
      }
    }
    await browser.close()
  } finally {
    server.kill()
  }
  function report(label: string, v: Awaited<ReturnType<typeof axe>>, f: { bad: string[]; count: number }) {
    const n = v.length + f.bad.length
    failures += n
    console.log(`${n ? '✗' : '✓'} ${label}: ${v.length} axe violation types${f.count ? `, ${f.count} focus stops, ${f.bad.length} without visible focus` : ''}`)
    for (const x of v) console.log(`    [${x.impact}] ${x.id}: ${x.help}\n      ${x.nodes.join('\n      ')}`)
    for (const b of f.bad) console.log(`    no focus style: ${b}`)
  }
  console.log(failures ? `\n${failures} problems` : '\nNo problems found')
  process.exit(failures ? 1 : 0)
}

main().catch((e) => { console.error(e); process.exit(1) })
