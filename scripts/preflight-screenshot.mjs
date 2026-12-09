// Pre-flight check: launch the preinstalled Chrome via CHROME_PATH (never downloads a browser)
// and take one screenshot of the built app served by `vite preview`.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const executablePath = process.env.CHROME_PATH
if (!executablePath) throw new Error('CHROME_PATH is not set')

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4319', '--strictPort'], { stdio: 'ignore' })
try {
  const url = 'http://localhost:4319/'
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(url)).ok) break } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200))
  }
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] })
  console.log('Browser version:', browser.version())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(url, { waitUntil: 'networkidle' })
  mkdirSync('screenshots', { recursive: true })
  await page.screenshot({ path: 'screenshots/preflight.png' })
  console.log('Saved screenshots/preflight.png; title:', await page.title())
  await browser.close()
} finally {
  server.kill()
}
