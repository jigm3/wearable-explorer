import { useEffect, useState } from 'react'

/** Hash-based routes so the static build works on GitHub Pages without server rewrites. */
export type Route =
  | 'home' | 'new' | 'plan' | 'results' | 'verify' | 'trials'
  | 'baseline' | 'sleep' | 'heart' | 'recovery' | 'training' | 'steps' | 'patterns' | 'review' | 'summary'
  | 'lab' | 'learn' | 'privacy' | 'import' | 'styles'
const ROUTES: Route[] = ['home', 'new', 'plan', 'results', 'verify', 'trials', 'baseline', 'sleep', 'heart', 'recovery', 'training', 'steps', 'patterns', 'review', 'summary', 'lab', 'learn', 'privacy', 'import', 'styles']
/** Old addresses that still work. */
const ALIASES: Record<string, Route> = { ecg: 'lab', overview: 'baseline' }

export function parseHash(hash: string): Route {
  const r = hash.replace(/^#\/?/, '').split(/[?/]/)[0]
  if (r in ALIASES) return ALIASES[r]
  return ROUTES.includes(r as Route) ? (r as Route) : 'home'
}

/** The part after the route, e.g. an experiment id in `#/results/abc`. */
export function routeParam(hash: string = location.hash): string | null {
  const parts = hash.replace(/^#\/?/, '').split('?')[0].split('/')
  return parts[1] ? decodeURIComponent(parts[1]) : null
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash))
  useEffect(() => {
    const on = () => { setRoute(parseHash(location.hash)); window.scrollTo({ top: 0 }) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

/** The whole hash, kept in sync (for pages whose query part matters, like the pre-filled builder). */
export function useHash(): string {
  const [hash, setHash] = useState(() => location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

export const href = (r: Route, param?: string) => (r === 'home' ? '#/' : `#/${r}${param ? `/${encodeURIComponent(param)}` : ''}`)
export function go(r: Route, param?: string) { location.hash = href(r, param) }

/** Which top-level section a route belongs to (for the main navigation). */
export type Section = 'experiment' | 'baseline' | 'lab' | 'learn' | 'privacy'
export function sectionOf(r: Route): Section | null {
  if (r === 'home' || r === 'new' || r === 'plan' || r === 'results' || r === 'verify' || r === 'import') return 'experiment'
  if (r === 'lab') return 'lab'
  if (r === 'learn' || r === 'trials') return 'learn'
  if (r === 'privacy') return 'privacy'
  if (r === 'styles') return null
  return 'baseline'
}
