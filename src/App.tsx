import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Logo, Moon, Sun, Trash } from './components/Icons'
import { href, sectionOf, useHash, useRoute, type Route, type Section } from './state/router'
import { useTheme } from './state/theme'
import { useImporter } from './state/useImporter'
import { useExperiments } from './state/useExperiments'
import { Welcome } from './views/Welcome'
import { Importing } from './views/Importing'
import { Overview } from './views/Overview'
import { HeartView, RecoveryView, SleepView, StepsView, TrainingView } from './views/Details'
import { presetRange } from './views/common'
import { PrivacyView } from './views/Privacy'
import { ExperimentHome } from './views/experiment/Home'
import { indexDataset, type DateRange } from './lib/series'
import type { Dataset } from './model/types'
import { buildDemoExperiment, type DemoMode } from './experiment/demo'
import { useStyle } from './state/style'
import { prefillFromQuery } from './experiment/prefill'

// Pages most visits don't open first are split into their own chunks, so the first load parses
// less JavaScript (performance audit). They are fetched in the background once the app is idle,
// so they still open offline even before the service worker has cached them.
const loadPatterns = () => import('./views/Patterns')
const loadExplainer = () => import('./views/Explainer')
const loadEcgLab = () => import('./views/EcgLab')
const loadSummary = () => import('./views/SummaryCard')
const loadReview = () => import('./views/MonthReview')
const loadBuilder = () => import('./views/experiment/Builder')
const loadPlan = () => import('./views/experiment/Plan')
const loadResults = () => import('./views/experiment/Results')
const loadVerify = () => import('./views/experiment/Verify')
const loadTrials = () => import('./views/Trials')
const loadStyles = () => import('./views/Styles')
const PatternsView = lazy(() => loadPatterns().then((m) => ({ default: m.PatternsView })))
const ExplainerView = lazy(() => loadExplainer().then((m) => ({ default: m.ExplainerView })))
const EcgLabView = lazy(() => loadEcgLab().then((m) => ({ default: m.EcgLabView })))
const SummaryCardView = lazy(() => loadSummary().then((m) => ({ default: m.SummaryCardView })))
const MonthReviewView = lazy(() => loadReview().then((m) => ({ default: m.MonthReviewView })))
const Builder = lazy(() => loadBuilder().then((m) => ({ default: m.Builder })))
const PlanView = lazy(() => loadPlan().then((m) => ({ default: m.PlanView })))
const ResultsView = lazy(() => loadResults().then((m) => ({ default: m.ResultsView })))
const VerifyView = lazy(() => loadVerify().then((m) => ({ default: m.VerifyView })))
const TrialsView = lazy(() => loadTrials().then((m) => ({ default: m.TrialsView })))
const StylesView = lazy(() => loadStyles().then((m) => ({ default: m.StylesView })))
const prefetchPages = () => Promise.all([loadPatterns(), loadExplainer(), loadEcgLab(), loadSummary(), loadReview(), loadBuilder(), loadPlan(), loadResults(), loadVerify(), loadTrials(), loadStyles()]).catch(() => { /* retried on navigation */ })

const NAV: { section: Section; route: Route; label: string }[] = [
  { section: 'experiment', route: 'home', label: 'Experiment' },
  { section: 'baseline', route: 'baseline', label: 'Baseline' },
  { section: 'lab', route: 'lab', label: 'Lab' },
  { section: 'learn', route: 'trials', label: 'Learn' },
  { section: 'privacy', route: 'privacy', label: 'Privacy' },
]

/** Second-level tabs inside a section. */
const SUBNAV: Partial<Record<Section, { route: Route; label: string; needsData?: boolean; needsRecovery?: boolean; needsExperiment?: boolean }[]>> = {
  experiment: [
    { route: 'home', label: 'Today' },
    { route: 'plan', label: 'Plan', needsExperiment: true },
    { route: 'results', label: 'Results', needsExperiment: true },
    { route: 'new', label: 'New experiment', needsData: true },
  ],
  baseline: [
    { route: 'baseline', label: 'Overview' },
    { route: 'sleep', label: 'Sleep', needsData: true },
    { route: 'heart', label: 'Heart', needsData: true },
    { route: 'recovery', label: 'Recovery', needsData: true, needsRecovery: true },
    { route: 'training', label: 'Training', needsData: true },
    { route: 'steps', label: 'Steps', needsData: true },
    { route: 'patterns', label: 'Patterns', needsData: true },
    { route: 'review', label: 'Month in review', needsData: true },
  ],
  learn: [
    { route: 'trials', label: 'Experiments on yourself' },
    { route: 'learn', label: 'How wearables measure' },
  ],
}

const TITLES: Record<Route, string> = {
  home: 'Experiment', new: 'Plan an experiment', plan: 'Daily plan', results: 'Results', verify: 'Check a result file', trials: 'Experiments on yourself',
  baseline: 'Baseline', import: 'Import data', privacy: 'Privacy', sleep: 'Sleep', heart: 'Heart', recovery: 'Recovery', training: 'Training',
  steps: 'Steps', patterns: 'Patterns', learn: 'Wearables vs the lab', lab: 'ECG lab', summary: 'Summary image', review: 'Month in review', styles: 'Design styles',
}

export default function App() {
  const route = useRoute()
  const [theme, toggleTheme] = useTheme()
  const style = useStyle()
  const ex = useExperiments()
  const installDemo = useCallback(async (ds: Dataset, mode: DemoMode) => {
    const { experiment, checkins } = await buildDemoExperiment(ds, mode)
    await ex.install(experiment, checkins)
  }, [ex])
  const imp = useImporter(installDemo)
  const ds = imp.dataset
  const ix = useMemo(() => (ds ? indexDataset(ds) : null), [ds])
  // Recovery and strain only exist in WHOOP data; hide the tab when there is nothing to show.
  const hasRecovery = useMemo(() => !!ds?.days.some((d) => d.recovery != null || d.strain != null), [ds])
  const [rangeState, setRange] = useState<{ key: string; range: DateRange } | null>(null)
  const dsKey = ds ? `${ds.importedAt}|${ds.label}` : ''
  const range = ds && ds.stats.lastDate ? (rangeState?.key === dsKey ? rangeState.range : presetRange(ds, 90)) : null
  const onRange = (r: DateRange) => setRange({ key: dsKey, range: r })
  const section = sectionOf(route)
  const hash = useHash()
  const query = route === 'new' ? hash.split('?')[1] ?? '' : ''
  const prefill = useMemo(() => (query ? prefillFromQuery(query, ex.all) : null), [query, ex.all])

  // On navigation: keep the active nav item visible (the nav scrolls sideways on phones) and
  // move focus to the content so keyboard and screen-reader users land on the new page.
  const first = useRef(true)
  useEffect(() => {
    document.querySelectorAll('.nav a[aria-current="page"], .subnav a[aria-current="page"]').forEach((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }))
    if (first.current) { first.current = false; return }
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [route])

  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1500))
    idle(() => { void prefetchPages() })
  }, [])

  useEffect(() => {
    document.title = `${TITLES[route]} · Pulse`
  }, [route])

  const onDemo = (mode: DemoMode) => imp.importDemo(mode)
  let body: ReactNode
  if (imp.status === 'loading' || !ex.loaded) body = (
    <div className="skeleton-page" role="status" aria-label="Loading your data from this browser">
      <div className="skeleton" style={{ width: 120, height: 12 }} />
      <div className="skeleton" style={{ width: 'min(420px, 80%)', height: 30, margin: '12px 0 28px' }} />
      <div className="grid grid-cards">{Array.from({ length: 3 }, (_, i) => <div key={i} className="skeleton" style={{ height: 150, borderRadius: 18 }} />)}</div>
    </div>
  )
  else if (imp.status === 'importing') body = <Importing progress={imp.progress} onCancel={imp.cancel} />
  else if (route === 'learn') body = <ExplainerView />
  else if (route === 'trials') body = <TrialsView />
  else if (route === 'lab') body = <EcgLabView ds={ds} />
  else if (route === 'styles') body = <StylesView current={style} />
  else if (route === 'privacy') body = <PrivacyView ds={ds} onDelete={async () => { await imp.clearAll(false); ex.reset() }} />
  else if (route === 'home') body = <ExperimentHome ds={ds} ex={ex} onDemo={onDemo} />
  else if (route === 'new') body = <Builder key={query} ds={ds} onRegister={ex.register} hasCurrent={!!ex.current} prefill={prefill} />
  else if (route === 'plan') body = <PlanView ex={ex} />
  else if (route === 'results') body = <ResultsView ds={ds} ex={ex} />
  else if (route === 'verify') body = <VerifyView />
  else if (!ds || route === 'import') body = <Welcome onFiles={imp.importFiles} onDemo={ex.current && !ex.current.demo ? undefined : () => onDemo('finished')} error={imp.error} onDismissError={imp.clearError} compact={!!ds} />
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

  const tabs = section ? SUBNAV[section]?.filter((t) => (!t.needsData || ds) && (!t.needsExperiment || ex.current) && (!t.needsRecovery || hasRecovery || route === 'recovery')) : undefined
  const tabRoute = route === 'summary' ? 'baseline' : route === 'import' ? 'home' : route
  const showTabs = tabs && tabs.length > 1 && imp.status !== 'importing' && !(section === 'experiment' && !ex.current)

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <a className="brand" href={href('home')} aria-label="Pulse home"><Logo /> Pulse</a>
        <nav className="nav" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.section} href={href(n.route)} aria-current={section === n.section ? 'page' : undefined}>{n.label}</a>
          ))}
        </nav>
        <div className="topbar-actions">
          {(ds || ex.all.length > 0) && <button className="icon-btn" onClick={async () => { if (confirm('Delete all data Pulse stored in this browser, including experiments and check-ins?')) { await imp.clearAll(); ex.reset() } }} aria-label="Delete all my data" title="Delete all my data"><Trash /></button>}
          <button className="icon-btn" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title="Toggle theme">{theme === 'dark' ? <Sun /> : <Moon />}</button>
        </div>
      </header>
      {showTabs && (
        <nav className="subnav" aria-label={`${NAV.find((n) => n.section === section)?.label} pages`}>
          {tabs!.map((t) => <a key={t.route} href={href(t.route)} aria-current={tabRoute === t.route ? 'page' : undefined}>{t.label}</a>)}
        </nav>
      )}
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<div className="skeleton-page" role="status" aria-label="Loading page"><div className="skeleton" style={{ width: 'min(420px, 80%)', height: 30, margin: '12px 0 28px' }} /><div className="skeleton" style={{ height: 320, borderRadius: 18 }} /></div>}>{body}</Suspense>
      </main>
      <footer className="footer">
        <span>Pulse runs entirely in your browser. Not a medical device.</span>
        <span>Synthetic demo data is generated on your device. <a href={href('styles')}>Design styles</a></span>
      </footer>
    </div>
  )
}
