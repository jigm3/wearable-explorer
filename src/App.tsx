import { appName } from './lib/meta'

// Placeholder shell for task 0 (pre-flight). The real app is built from task 1 onward.
export default function App() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '64px 24px' }}>
      <h1 style={{ fontWeight: 600, letterSpacing: '-0.02em' }}>{appName}</h1>
      <p style={{ color: 'var(--muted)' }}>
        A private, in-browser explorer for your wearable health data. Nothing leaves this browser.
      </p>
      <p className="mono" style={{ fontSize: 48, margin: '32px 0 0' }}>62 <span style={{ fontSize: 16, color: 'var(--muted)' }}>bpm (placeholder)</span></p>
    </main>
  )
}
