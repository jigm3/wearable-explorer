// The plan as a calendar file (.ics, RFC 5545), made on the device (E6). One all-day event per
// block says which plan to live on; one daily event with an alarm asks for the check-in. The
// person's own calendar app delivers the reminders, so nothing needs a server. The file holds the
// plan's wording and dates, never health data.
import { addDays } from '../lib/time'
import { endDate, totalDays } from './design'
import type { Experiment } from './protocol'

export const REMINDER_TIMES = ['19:00', '20:00', '21:00', '22:00'] as const
export type ReminderTime = (typeof REMINDER_TIMES)[number]

/** Escape TEXT values (RFC 5545 §3.3.11). */
export function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Fold a content line to at most 75 octets per line (RFC 5545 §3.1), never splitting a UTF-8 character. */
export function foldLine(line: string): string {
  const enc = new TextEncoder()
  const out: string[] = []
  let cur = '', bytes = 0
  for (const ch of line) {
    const b = enc.encode(ch).length
    const limit = out.length === 0 ? 75 : 74 // continuation lines start with a space
    if (bytes + b > limit) { out.push(cur); cur = ''; bytes = 0 }
    cur += ch; bytes += b
  }
  out.push(cur)
  return out.join('\r\n ')
}

const day = (d: string) => d.replace(/-/g, '')
const stamp = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d+/, '').replace(/Z?$/, 'Z')

export function planToIcs(e: Experiment, reminder: ReminderTime = '21:00'): string {
  const p = e.protocol
  const d = p.design
  const blocks = d.pairs * 2
  const now = stamp(e.registeredAt)
  const lines: string[] = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pulse//Personal experiment plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEscape(`Pulse: ${p.habit.change}`)}`,
  ]
  for (let b = 0; b < blocks; b++) {
    const c = d.order[Math.floor(b / 2)][b % 2] as 'A' | 'B'
    const start = addDays(d.startDate, b * d.blockDays)
    const text = c === 'A' ? p.habit.change : p.habit.usual
    const wash = d.washoutDays > 0
      ? ` The first ${d.washoutDays === 1 ? 'day is a washout day' : `${d.washoutDays} days are washout days`}: live on this plan, but ${d.washoutDays === 1 ? 'it is' : 'they are'} not counted.`
      : ''
    lines.push(
      'BEGIN:VEVENT', `UID:${e.id}-block-${b + 1}@pulse.local`, `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${day(start)}`, `DTEND;VALUE=DATE:${day(addDays(start, d.blockDays))}`,
      `SUMMARY:${icsEscape(`Plan ${c}: ${text}`)}`,
      `DESCRIPTION:${icsEscape(`Block ${b + 1} of ${blocks} of your Pulse experiment.${wash} Plan ${c === 'A' ? 'B' : 'A'} is “${c === 'A' ? p.habit.usual : p.habit.change}”.`)}`,
      'TRANSP:TRANSPARENT', 'END:VEVENT',
    )
  }
  // The daily check-in: a short floating-time event (the person's local time), with an alarm.
  const [h, m] = reminder.split(':')
  const startTime = `${h}${m}00`
  const endTime = `${h}${String(Number(m) + 5).padStart(2, '0')}00`
  lines.push(
    'BEGIN:VEVENT', `UID:${e.id}-checkin@pulse.local`, `DTSTAMP:${now}`,
    `DTSTART:${day(d.startDate)}T${startTime}`, `DTEND:${day(d.startDate)}T${endTime}`,
    `RRULE:FREQ=DAILY;COUNT=${totalDays(d)}`,
    `SUMMARY:${icsEscape('Pulse check-in: did you stick to today’s plan?')}`,
    `DESCRIPTION:${icsEscape(`Open Pulse and answer with one tap. Today’s plan is in the all-day event. The experiment runs to ${endDate(d)}.`)}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape('Pulse check-in')}`, 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  )
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

/** Save the plan as a .ics download (a blob: URL; nothing is uploaded). */
export function downloadPlanIcs(e: Experiment, reminder: ReminderTime): string {
  const blob = new Blob([planToIcs(e, reminder)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `pulse-plan-${e.protocol.habit.id}-${e.protocol.design.startDate}.ics`
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return a.download
}
