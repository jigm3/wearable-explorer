import type { ImportProgress } from '../model/types'

const fmtBytes = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} kB`)

export function Importing({ progress, onCancel }: { progress: ImportProgress | null; onCancel: () => void }) {
  const p = progress ?? { bytesRead: 0, totalBytes: 1, records: 0, phase: 'Starting' }
  const pct = Math.min(100, Math.round((p.bytesRead / Math.max(1, p.totalBytes)) * 100))
  return (
    <section className="card progress-card fade-in" aria-labelledby="importing-title">
      <p className="eyebrow">Working locally</p>
      <h1 id="importing-title" style={{ fontSize: 22, marginTop: 6 }}>Reading your data in this browser…</h1>
      <p className="muted" style={{ marginTop: 6 }}>{p.phase}. Nothing is being uploaded.</p>
      <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Import progress">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="progress-stats" aria-live="polite">
        <div><span className="num">{pct}%</span><span className="lbl">complete</span></div>
        <div><span className="num">{fmtBytes(p.bytesRead)}</span><span className="lbl">of {fmtBytes(p.totalBytes)} read</span></div>
        <div><span className="num">{p.records.toLocaleString()}</span><span className="lbl">records used</span></div>
      </div>
      <div style={{ marginTop: 18 }}><button className="btn btn-small" onClick={onCancel}>Cancel</button></div>
    </section>
  )
}
