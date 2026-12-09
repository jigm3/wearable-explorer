import { useEffect, type ReactNode } from 'react'
import { Logo, Moon, Sun, Trash } from './components/Icons'
import { href, useRoute, type Route } from './state/router'
import { useTheme } from './state/theme'
import { useImporter } from './state/useImporter'
import { Welcome } from './views/Welcome'
import { Importing } from './views/Importing'
import { Overview } from './views/Overview'
import { HeartView, RecoveryView, SleepView, StepsView, TrainingView } from './views/Details'
import { presetRange } from './views/common'
import { PatternsView } from './views/Patterns'
import { ExplainerView } from './views/Explainer'
import { EcgLabView } from './views/EcgLab'
import { PrivacyView } from './views/Privacy'
import { SummaryCardView } from './views/SummaryCard'
import { MonthReviewView } from './views/MonthReview'
import { indexDataset, type DateRange } from './lib/series'
import { useMemo, useRef, useState } from 'react'

const NAV: { route: Route; label: string; needsData?: boolean; needsRecovery?: boolean }[] = [
  { route: 'home', label: 'Overview' },
  { route: 'sleep', label: 'Sleep', needsData: true },
  { route: 'heart', label: 'Heart', needsData: true },
  { route: 'recovery', label: 'Recovery', needsData: true, needsRecovery: true },
  { route: 'training', label: 'Training', needsData: true },
  { route: 'steps', label: 'Steps', needsData: true },
  { route: 'patterns', label: 'Patterns', needsData: true },
  { route: 'review', label: 'Month in review', needsData: true },
  { route: 'ecg', label: 'ECG lab' },
  { route: 'learn', label: 'How wearables measure' },
  { route: 'privacy', label: 'Privacy' },
]

const TITLES: Record<Route, string> = {
  home: 'Overview', import: 'Import data', privacy: 'Privacy', sleep: 'Sleep', heart: 'Heart', recovery: 'Recovery', training: 'Training',
  steps: 'Steps', patterns: 'Patterns', learn: 'Wearables vs the lab', ecg: 'ECG lab', summary: 'Summary image', review: 'Month in review',
}

export default function App() {
  const route = useRoute()
  const [theme, toggleTheme] = useTheme()
  const imp = useImporter()
  const ds = imp.dataset
  const ix = useMemo(() => (ds ? indexDataset(ds) : null), [ds])
  // Recovery and strain only exist in WHOOP data; hide the nav item when there is nothing to show.
  const hasRecovery = useMemo(() => !!ds?.days.some((d) => d.recovery != null || d.strain != null), [ds])
  const [rangeState, setRange] = useState<{ key: string; range: DateRange } | null>(null)
  const dsKey = ds ? `${ds.importedAt}|${ds.label}` : ''
  const range = ds && ds.stats.lastDate ? (rangeState?.key === dsKey ? rangeState.range : presetRange(ds, 90)) : null
  const onRange = (r: DateRange) => setRange({ key: dsKey, range: r })

  // On navigation: keep the active nav item visible (the nav scrolls sideways on phones) and
  // move focus to the content so keyboard and screen-reader users land on the new page.
  const first = useRef(true)
  useEffect(() => {
    document.querySelector('.nav a[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
    if (first.current) { first.current = false; return }
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [route])

  useEffect(() => {
    document.title = `${imp.status === 'ready' || route !== 'home' ? TITLES[route] : 'Welcome'} · Pulse`
  }, [route, imp.status])

  let body: ReactNode
  if (imp.status === 'loading') body = (
    <div className="skeleton-page" role="status" aria-label="Loading your data from this browser">
      <div className="skeleton" style={{ width: 120, height: 12 }} />
      <div className="skeleton" style={{ width: 'min(420px, 80%)', height: 30, margin: '12px 0 28px' }} />
      <div className="grid grid-cards">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton" style={{ height: 150, borderRadius: 18 }} />)}</div>
    </div>
  )
  else if (imp.status === 'importing') body = <Importing progress={imp.progress} onCancel={imp.cancel} />
  else if (route === 'learn') body = <ExplainerView />
  else if (route === 'ecg') body = <EcgLabView ds={ds} />
  else if (route === 'privacy') body = <PrivacyView ds={ds} onDelete={() => imp.clearAll(false)} />
  else if (!ds || route === 'import') body = <Welcome onFiles={imp.importFiles} onDemo={imp.importDemo} error={imp.error} onDismissError={imp.clearError} compact={!!ds} />
  else if (!ix || !range) body = <Overview ds={ds} ix={ix ?? { dates: [], day: [], night: [] }} />
  else {
    const props = { ds, ix, range, onRange }
    switch (route) {
      case 'sleep': body = <SleepView {...props} />; break
      case 'heart': body = <HeartView {...props} />; break
      case 'recovery': body = <RecoveryView {...props} />; break
      case 'training': body = <TrainingView {...props} />; break
      case 'steps': body = <StepsView {...props} />; break
      case 'patterns': body = <PatternsView ds={ds} />; break
      case 'review': body = <MonthReviewView ds={ds} ix={ix} />; break
      case 'summary': body = <SummaryCardView ds={ds} ix={ix} appTheme={theme} />; break
      default: body = <Overview ds={ds} ix={ix} />
    }
  }

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <a className="brand" href={href('home')} aria-label="Pulse home"><Logo /> Pulse</a>
        <nav className="nav" aria-label="Main">
          {NAV.filter((n) => (!n.needsData || ds) && (!n.needsRecovery || hasRecovery || route === 'recovery')).map((n) => (
            <a key={n.route} href={href(n.route)} aria-current={route === n.route || (n.route === 'home' && route === 'summary') ? 'page' : undefined}>{n.label}</a>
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
