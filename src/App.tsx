import { useEffect, type ReactNode } from 'react'
import { Logo, Moon, Sun, Trash } from './components/Icons'
import { href, useRoute, type Route } from './state/router'
import { useTheme } from './state/theme'
import { useImporter } from './state/useImporter'
import { Welcome } from './views/Welcome'
import { Importing } from './views/Importing'
import { Summary } from './views/Summary'

const NAV: { route: Route; label: string; needsData?: boolean }[] = [
  { route: 'home', label: 'Overview' },
  { route: 'privacy', label: 'Privacy' },
]

const TITLES: Partial<Record<Route, string>> = { home: 'Overview', import: 'Import', privacy: 'Privacy' }

export default function App() {
  const route = useRoute()
  const [theme, toggleTheme] = useTheme()
  const imp = useImporter()
  const ds = imp.dataset

  useEffect(() => {
    document.title = `${imp.status === 'ready' || route !== 'home' ? TITLES[route] ?? 'Pulse' : 'Welcome'} · Pulse`
  }, [route, imp.status])

  let body: ReactNode
  if (imp.status === 'loading') body = <div className="skeleton" style={{ height: 320 }} aria-label="Loading" />
  else if (imp.status === 'importing') body = <Importing progress={imp.progress} onCancel={imp.cancel} />
  else if (!ds || route === 'import') body = <Welcome onFiles={imp.importFiles} onDemo={imp.importDemo} error={imp.error} onDismissError={imp.clearError} compact={!!ds} />
  else body = <Summary dataset={ds} />

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <a className="brand" href={href('home')} aria-label="Pulse home"><Logo /> Pulse</a>
        <nav className="nav" aria-label="Main">
          {NAV.filter((n) => !n.needsData || ds).map((n) => (
            <a key={n.route} href={href(n.route)} aria-current={route === n.route ? 'page' : undefined}>{n.label}</a>
          ))}
        </nav>
        <div className="topbar-actions">
          {ds && <button className="icon-btn" onClick={() => { if (confirm('Delete all data Pulse stored in this browser?')) imp.clearAll() }} aria-label="Delete all my data" title="Delete all my data"><Trash /></button>}
          <button className="icon-btn" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title="Toggle theme">{theme === 'dark' ? <Sun /> : <Moon />}</button>
        </div>
      </header>
      <main id="main" tabIndex={-1}>{body}</main>
      <footer className="footer">
        <span>Pulse runs entirely in your browser. Not a medical device.</span>
        <span>Synthetic demo data is generated on your device.</span>
      </footer>
    </div>
  )
}
