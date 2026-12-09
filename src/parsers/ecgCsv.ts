// Apple Watch ECG CSV (from the `electrocardiograms/` folder of an Apple Health export).
// Layout (see docs/FORMATS.md): a block of `key,value` metadata lines (name, date of birth,
// recorded date, classification, symptoms, software version, device, sample rate), one or more
// blank lines, then `Lead,<lead name>` and `Unit,<unit>` lines, then one sample per line.
// Labels are localized (for example Dutch exports say "Meetfrequentie" for sample rate), and in
// locales that use a decimal comma an unquoted value like `511,023 hertz` or `-12,345` is split
// across two CSV cells. This parser is tolerant of both.

import type { EcgRecording } from '../model/types'

const RATE_KEYS = /sample rate|sampling|frequen|abtast|échantillon|muestreo/i

function joinDecimal(cells: string[]): number {
  const c = cells.map((x) => x.trim()).filter((x) => x !== '')
  if (!c.length) return NaN
  if (c.length >= 2 && /^-?\d+$/.test(c[0]) && /^\d+$/.test(c[1])) return parseFloat(`${c[0]}.${c[1]}`)
  return parseFloat(c[0].replace(',', '.'))
}

export function parseEcgCsv(text: string, id = 'ecg'): EcgRecording {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  const meta: Record<string, string> = {}
  let i = 0
  let sampleRate = NaN
  let lead = 'Lead I'
  let unit = 'µV'
  // Metadata: everything up to the first line that is purely numeric.
  for (; i < lines.length; i++) {
    const line = lines[i].trim()
    if (line === '') continue
    const cells = line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''))
    if (/^-?\d/.test(cells[0])) break
    const key = cells[0]
    const value = cells.slice(1).join(',')
    meta[key] = value
    if (RATE_KEYS.test(key)) sampleRate = joinDecimal(cells.slice(1).map((s) => s.replace(/[^\d.,-]/g, '')))
    if (/^(lead|afleiding|ableitung|dérivation|derivación)$/i.test(key)) lead = cells[1] || lead
    if (/^(unit|eenheid|einheit|unité|unidad)$/i.test(key)) unit = cells[1] || unit
  }
  const samples: number[] = []
  for (; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    const v = joinDecimal(line.replace(/"/g, '').split(','))
    if (Number.isFinite(v)) samples.push(v)
  }
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    sampleRate = 512
    meta['Pulse note'] = 'Sample rate not found in file; assumed 512 Hz.'
  }
  if (samples.length < sampleRate * 2) throw new Error('This ECG file has fewer than 2 seconds of samples; it may be empty or corrupted.')
  const recordedKey = Object.keys(meta).find((k) => /recorded|date|datum/i.test(k) && !/birth|geboorte|geburt/i.test(k))
  return { id, recordedAt: recordedKey ? meta[recordedKey] : '', sampleRateHz: sampleRate, lead, unit, samples, meta }
}
