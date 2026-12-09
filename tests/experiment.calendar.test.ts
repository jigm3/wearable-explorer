// E6: the plan as an .ics calendar file, with a daily check-in alarm.
import { describe, expect, it } from 'vitest'
import { foldLine, icsEscape, planToIcs } from '../src/experiment/calendar'
import { makeDesign, totalDays } from '../src/experiment/design'
import { defaultAnalysisPlan, type Experiment, type Protocol } from '../src/experiment/protocol'

const design = makeDesign({ blockDays: 7, washoutDays: 1, pairs: 6, startDate: '2026-12-07', seed: 5 })
const p: Protocol = {
  version: 1,
  habit: { id: 'caffeine-cutoff', settings: { time: '12:00' }, change: 'No caffeine after 12:00', usual: 'Caffeine at your usual times' },
  outcome: { id: 'hrv', name: 'HRV', unit: 'ms', smallestChange: 5 },
  design, analysis: defaultAnalysisPlan(design),
  baseline: { sd: 6, rho: 0.3, rhoRaw: 0.3, n: 120, mean: 50, from: '', to: '', source: 'test' },
  estimate: { recommendedPairs: 6, power: 0.8 },
}
const e: Experiment = { id: 'exp-1', protocol: p, registeredAt: '2026-12-05T20:15:00.000Z', fingerprint: 'f' }
const unfold = (s: string) => s.replace(/\r\n /g, '')

describe('calendar file', () => {
  const ics = planToIcs(e, '20:00')
  const lines = unfold(ics).split('\r\n').filter(Boolean)
  const events = unfold(ics).split('BEGIN:VEVENT').slice(1)

  it('is a well-formed calendar with CRLF lines of at most 75 octets', () => {
    expect(lines[0]).toBe('BEGIN:VCALENDAR')
    expect(lines.at(-1)).toBe('END:VCALENDAR')
    expect(ics.endsWith('\r\n')).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/\n/)
    for (const l of ics.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
    expect(lines.filter((l) => l === 'BEGIN:VEVENT').length).toBe(lines.filter((l) => l === 'END:VEVENT').length)
  })

  it('has one all-day event per block, in the plan’s order', () => {
    const blocks = events.filter((x) => x.includes('DTSTART;VALUE=DATE'))
    expect(blocks.length).toBe(12)
    blocks.forEach((b, i) => {
      const c = design.order[Math.floor(i / 2)][i % 2]
      expect(b).toContain(`SUMMARY:Plan ${c}: ${c === 'A' ? 'No caffeine after 12:00' : 'Caffeine at your usual times'}`)
      expect(b).toContain(`UID:exp-1-block-${i + 1}@pulse.local`)
    })
    expect(blocks[0]).toContain('DTSTART;VALUE=DATE:20261207')
    expect(blocks[0]).toContain('DTEND;VALUE=DATE:20261214') // the end date is exclusive
    expect(blocks[11]).toContain('DTEND;VALUE=DATE:20270301') // 84 days from Dec 7: last day Feb 28
    expect(blocks[0]).toContain('washout')
  })

  it('reminds every plan day at the chosen local time', () => {
    const daily = events.find((x) => x.includes('RRULE'))!
    expect(daily).toContain('DTSTART:20261207T200000')
    expect(daily).not.toMatch(/DTSTART:\d+T\d+Z/) // floating time: the person's own time zone
    expect(daily).toContain(`RRULE:FREQ=DAILY;COUNT=${totalDays(design)}`)
    expect(daily).toMatch(/BEGIN:VALARM[\s\S]*TRIGGER:PT0M[\s\S]*END:VALARM/)
    expect(daily).toContain('DTSTAMP:20261205T201500Z')
  })

  it('escapes text and folds long lines without breaking characters', () => {
    expect(icsEscape('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne')
    const long = `SUMMARY:${'é'.repeat(60)}`
    const folded = foldLine(long)
    expect(folded.split('\r\n ').join('')).toBe(long)
    for (const l of folded.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
  })

  it('contains the plan, never health data', () => {
    expect(ics).not.toMatch(/HRV|baseline|ms\b|bpm/)
  })
})
