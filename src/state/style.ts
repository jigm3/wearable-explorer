// Design-pitch styles, chosen with ?style=<name> in the address (docs/STYLE-PITCHES.md).
// The default look needs no parameter. Unknown names are ignored.
export const STYLES = ['clinical', 'editorial', 'notebook', 'calm', 'mono'] as const
export type StyleName = (typeof STYLES)[number]

export function styleFromSearch(search: string): StyleName | null {
  const s = new URLSearchParams(search).get('style')
  return (STYLES as readonly string[]).includes(s ?? '') ? (s as StyleName) : null
}

/** Reads ?style= once and applies it to <html data-style>. */
export function useStyle(): StyleName | null {
  const s = styleFromSearch(location.search)
  if (s) document.documentElement.dataset.style = s
  else delete document.documentElement.dataset.style
  return s
}
