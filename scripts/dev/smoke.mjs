import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4320', '--strictPort'], { stdio: 'ignore', cwd: process.argv[2] })
try {
  for (let i = 0; i < 50; i++) { try { if ((await fetch('http://localhost:4320/')).ok) break } catch {} await new Promise(r => setTimeout(r, 200)) }
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('http://localhost:4320/')
  await page.screenshot({ path: process.argv[3] + '/welcome.png' })
  const t0 = Date.now()
  await page.getByRole('button', { name: /synthetic demo/i }).click()
  await page.waitForSelector('.progress-card', { timeout: 5000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: process.argv[3] + '/importing.png' })
  await page.waitForSelector('text=Imported', { timeout: 120000 })
  console.log('demo import ms', Date.now() - t0, await page.locator('main').innerText())
  await page.reload(); await page.waitForSelector('text=Imported', { timeout: 10000 })
  console.log('persisted after reload: yes'); console.log('errors', errors)
  await browser.close()
} finally { server.kill() }
