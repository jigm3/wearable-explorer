import { gunzipSync } from 'fflate'

/** A decoded MIT-BIH record written by scripts/convert-mitdb.py (format described there). */
export interface MitRecord {
  record: string
  fs: number
  gain: number
  baseline: number
  lead: string
  n: number
  /** Signal in millivolts. */
  mv: Float64Array
  beats: number[]
  symbols: string
  /** Ventricular flutter/fibrillation episodes [start, end) in samples. */
  vf: [number, number][]
}

export function decodeMitRecord(gz: Uint8Array): MitRecord {
  const raw = gunzipSync(gz)
  const nl = raw.indexOf(10)
  const header = JSON.parse(new TextDecoder().decode(raw.subarray(0, nl)))
  const body = new DataView(raw.buffer, raw.byteOffset + nl + 1, raw.length - nl - 1)
  const mv = new Float64Array(header.n)
  let v = header.first as number
  mv[0] = (v - header.baseline) / header.gain
  let p = 0
  for (let i = 1; i < header.n; i++) {
    const b = body.getInt8(p++)
    if (b === -128) { v += body.getInt16(p, true); p += 2 } else v += b
    mv[i] = (v - header.baseline) / header.gain
  }
  if (p !== body.byteLength) throw new Error(`MIT-BIH record ${header.record}: ${body.byteLength - p} trailing bytes`)
  return { record: header.record, fs: header.fs, gain: header.gain, baseline: header.baseline, lead: header.lead, n: header.n, mv, beats: header.beats, symbols: header.symbols, vf: header.vf ?? [] }
}

/** Records with paced rhythms; conventionally excluded from detector benchmarks. */
export const PACED_RECORDS = ['102', '104', '107', '217']
