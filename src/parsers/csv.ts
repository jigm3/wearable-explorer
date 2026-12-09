// Minimal RFC 4180 CSV parser: quoted fields, escaped quotes (""), CRLF or LF line endings.
// WHOOP exports are a few MB at most, so whole-text parsing is fine here.

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let i = 0
  const n = text.length
  if (text.charCodeAt(0) === 0xfeff) i = 1 // UTF-8 BOM
  while (i < n) {
    const c = text[i]
    if (c === '"' && field === '') {
      i++
      while (i < n) {
        if (text[i] === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue }
          i++
          break
        }
        field += text[i++]
      }
      continue
    }
    if (c === ',') { row.push(field); field = ''; i++; continue }
    if (c === '\r' || c === '\n') {
      row.push(field); rows.push(row); row = []; field = ''
      i += c === '\r' && text[i + 1] === '\n' ? 2 : 1
      continue
    }
    field += c
    i++
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows
}

/** Turn rows into objects keyed by header. Blank lines are dropped. */
export function rowsToObjects(rows: string[][]): { header: string[]; records: Record<string, string>[] } {
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''))
  const header = (nonEmpty[0] ?? []).map((h) => h.trim())
  const records = nonEmpty.slice(1).map((r) => {
    const o: Record<string, string> = {}
    header.forEach((h, i) => { o[h] = (r[i] ?? '').trim() })
    return o
  })
  return { header, records }
}
