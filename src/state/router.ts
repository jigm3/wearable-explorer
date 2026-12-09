import { useEffect, useState } from 'react'

/** Hash-based routes so the static build works on GitHub Pages without server rewrites. */
export type Route = 'home' | 'sleep' | 'heart' | 'recovery' | 'training' | 'steps' | 'patterns' | 'learn' | 'ecg' | 'privacy' | 'import' | 'summary' | 'review'
const ROUTES: Route[] = ['home', 'sleep', 'heart', 'recovery', 'training', 'steps', 'patterns', 'learn', 'ecg', 'privacy', 'import', 'summary', 'review']

export function parseHash(hash: string): Route {
  const r = hash.replace(/^#\/?/, '').split(/[?/]/)[0] as Route
  return ROUTES.includes(r) ? r : 'home'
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

export const href = (r: Route) => (r === 'home' ? '#/' : `#/${r}`)
export function go(r: Route) { location.hash = href(r) }
