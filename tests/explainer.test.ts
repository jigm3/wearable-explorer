import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { REFS } from '../src/views/Explainer'

const sources = readFileSync(new URL('../SOURCES.md', import.meta.url), 'utf8')
const page = readFileSync(new URL('../src/views/Explainer.tsx', import.meta.url), 'utf8')

describe('explainer citations', () => {
  it('every reference on the page is listed in SOURCES.md', () => {
    for (const r of REFS) {
      const doi = r.url.match(/doi\.org\/(.+)$/)?.[1]
      const key = doi ?? r.url.replace(/^https:\/\//, '').split('/').slice(0, 2).join('/')
      expect(sources.includes(key), `${r.id} (${key}) missing from SOURCES.md`).toBe(true)
    }
  })
  it('every citation marker points at a known reference and every reference is cited', () => {
    const cited = new Set([...page.matchAll(/(?:ids|cite)=\{\[([^\]]+)\]\}/g)].flatMap((m) => m[1].split(',').map((s) => s.trim().replace(/'/g, ''))))
    const known = new Set(REFS.map((r) => r.id))
    for (const id of cited) expect(known.has(id as never), `unknown citation ${id}`).toBe(true)
    for (const id of known) expect(cited.has(id), `reference ${id} never cited`).toBe(true)
  })
  it('names no device brands from the validation studies (no product rankings)', () => {
    const prose = page.replace(/text: '[^']*'/g, '')
    for (const brand of ['Fitbit', 'Garmin', 'Oura', 'Polar', 'Readiband', 'Somfit', 'Apple Watch']) expect(prose.includes(brand), brand).toBe(false)
  })
})

describe('experiments explainer citations', async () => {
  const { TRIAL_REFS } = await import('../src/views/Trials')
  const trials = readFileSync(new URL('../src/views/Trials.tsx', import.meta.url), 'utf8')
  it('every reference is listed in SOURCES.md and every one is cited on the page', () => {
    const cited = new Set([...trials.matchAll(/ids=\{\[([^\]]+)\]\}/g)].flatMap((m) => m[1].split(',').map((s) => s.trim().replace(/'/g, ''))))
    for (const r of TRIAL_REFS) {
      const doi = r.url.match(/doi\.org\/(.+)$/)![1]
      expect(sources.includes(doi), `${r.id} missing from SOURCES.md`).toBe(true)
      expect(cited.has(r.id), `${r.id} never cited`).toBe(true)
    }
    for (const id of cited) expect(TRIAL_REFS.some((r) => r.id === id), `unknown citation ${id}`).toBe(true)
  })
  it('carries the check-with-a-doctor note and links to the builder', () => {
    expect(trials).toContain('<DoctorNote />')
    expect(trials).toContain("href('new')")
  })
})
