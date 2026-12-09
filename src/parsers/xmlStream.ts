// A small streaming (SAX-style) XML tokenizer. Feed it string chunks of any size; it calls
// `onOpen` for every start or self-closing tag and `onClose` for every end tag. It never holds
// more than one partial tag plus one chunk in memory, so a 500 MB export.xml streams in
// constant memory.
//
// It understands what Apple Health exports contain: the XML declaration, a DOCTYPE with an
// internal subset (`<!DOCTYPE HealthData [ ... ]>`), comments, CDATA, and attribute values
// that may contain `>` characters. Text content between tags is ignored (Apple Health
// stores everything in attributes).

export type Attrs = Record<string, string>

export interface XmlHandlers {
  onOpen: (name: string, attrs: Attrs, selfClosing: boolean) => void
  onClose?: (name: string) => void
  onComment?: (text: string) => void
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

export function decodeEntities(s: string): string {
  if (s.indexOf('&') < 0) return s
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    }
    return ENTITY[e]
  })
}

const ATTR_RE = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g

export function parseAttrs(s: string): Attrs {
  const out: Attrs = {}
  ATTR_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = ATTR_RE.exec(s))) out[m[1]] = decodeEntities(m[2] ?? m[3] ?? '')
  return out
}

export class XmlStreamParser {
  private buf = ''
  private handlers: XmlHandlers
  /** Number of start/self-closing tags seen. */
  elements = 0
  private depth = 0
  private sawRoot = false

  constructor(handlers: XmlHandlers) {
    this.handlers = handlers
  }

  write(chunk: string): void {
    this.buf = this.buf.length ? this.buf + chunk : chunk
    let i = 0
    const buf = this.buf
    const n = buf.length
    while (i < n) {
      const lt = buf.indexOf('<', i)
      if (lt < 0) { i = n; break }
      // Need at least a few characters to classify the markup.
      if (lt + 1 >= n) { i = lt; break }
      const c = buf.charCodeAt(lt + 1)
      let end: number
      if (c === 33 /* ! */) {
        if (buf.startsWith('<!--', lt)) {
          end = buf.indexOf('-->', lt + 4)
          if (end < 0) { i = lt; break }
          this.handlers.onComment?.(buf.slice(lt + 4, end))
          i = end + 3
          continue
        }
        if (buf.startsWith('<![CDATA[', lt)) {
          end = buf.indexOf(']]>', lt + 9)
          if (end < 0) { i = lt; break }
          i = end + 3
          continue
        }
        if (lt + 9 > n) { i = lt; break }
        // DOCTYPE or other declaration; may contain an internal subset in [...]
        end = this.findDeclEnd(buf, lt + 2)
        if (end < 0) { i = lt; break }
        i = end + 1
        continue
      }
      if (c === 63 /* ? */) {
        end = buf.indexOf('?>', lt + 2)
        if (end < 0) { i = lt; break }
        i = end + 2
        continue
      }
      end = this.findTagEnd(buf, lt + 1)
      if (end < 0) { i = lt; break }
      if (c === 47 /* / */) {
        const name = buf.slice(lt + 2, end).trim()
        this.depth--
        this.handlers.onClose?.(name)
      } else {
        let inner = buf.slice(lt + 1, end)
        const selfClosing = inner.charCodeAt(inner.length - 1) === 47
        if (selfClosing) inner = inner.slice(0, -1)
        let sp = 0
        while (sp < inner.length && !isSpace(inner.charCodeAt(sp))) sp++
        const name = inner.slice(0, sp)
        const attrs = sp < inner.length ? parseAttrs(inner.slice(sp)) : {}
        this.elements++
        this.sawRoot = true
        if (!selfClosing) this.depth++
        this.handlers.onOpen(name, attrs, selfClosing)
        if (selfClosing) this.handlers.onClose?.(name)
      }
      i = end + 1
    }
    this.buf = i >= n ? '' : buf.slice(i)
  }

  /** Call after the last chunk. Throws if the document was cut off mid-element. */
  end(): void {
    const rest = this.buf.trim()
    if (rest.length) throw new Error('The file ends in the middle of an XML tag, so it is probably truncated or corrupted. Export again from the Health app and choose the new file.')
    if (!this.sawRoot) throw new Error('No XML elements were found; this does not look like an Apple Health export.')
    if (this.depth > 0) throw new Error('The XML ended before all elements were closed; the file may be truncated.')
  }

  private findTagEnd(buf: string, from: number): number {
    let q = 0
    for (let j = from; j < buf.length; j++) {
      const ch = buf.charCodeAt(j)
      if (q) { if (ch === q) q = 0 }
      else if (ch === 34 || ch === 39) q = ch
      else if (ch === 62) return j
    }
    return -1
  }

  private findDeclEnd(buf: string, from: number): number {
    let q = 0
    let bracket = 0
    for (let j = from; j < buf.length; j++) {
      const ch = buf.charCodeAt(j)
      if (q) { if (ch === q) q = 0; continue }
      if (ch === 34 || ch === 39) q = ch
      else if (ch === 91) bracket++
      else if (ch === 93) bracket--
      else if (ch === 62 && bracket <= 0) return j
      else if (ch === 60 && bracket > 0 && buf.startsWith('<!--', j)) {
        const e = buf.indexOf('-->', j + 4)
        if (e < 0) return -1
        j = e + 2
      }
    }
    return -1
  }
}

function isSpace(c: number): boolean {
  return c === 32 || c === 9 || c === 10 || c === 13
}
