// Renders the Pulse mark to the PNG icons the web app manifest needs (run once; output is committed).
// Usage: CHROME_PATH=/path/to/chrome npx tsx scripts/make-icons.ts
import { chromium } from 'playwright'
import { join } from 'node:path'

const OUT = join(import.meta.dirname, '..', 'public', 'icons')
// `inset` is the share of the canvas the mark may use: maskable icons must keep content in the central 80 %.
const ICONS = [
  { file: 'icon-192.png', size: 192, rounded: true, inset: 1 },
  { file: 'icon-512.png', size: 512, rounded: true, inset: 1 },
  { file: 'icon-maskable-512.png', size: 512, rounded: false, inset: 0.72 },
  { file: 'apple-touch-icon.png', size: 180, rounded: false, inset: 0.86 },
]

const svg = (size: number, rounded: boolean, inset: number) => {
  const s = 32 / inset, o = (s - 32) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${-o} ${-o} ${s} ${s}">
  <rect x="${-o}" y="${-o}" width="${s}" height="${s}" rx="${rounded ? 9 * (s / 32) : 0}" fill="#1b1d22"/>
  <path d="M5 17h5l2.5-6 4 12 3-9 2 3H27" fill="none" stroke="#ec6a78" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] })
const page = await browser.newPage()
for (const i of ICONS) {
  await page.setViewportSize({ width: i.size, height: i.size })
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${svg(i.size, i.rounded, i.inset)}`)
  await page.locator('svg').screenshot({ path: join(OUT, i.file), omitBackground: true })
  console.log(i.file)
}
await browser.close()
