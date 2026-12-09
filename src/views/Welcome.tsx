import { useRef, useState, type DragEvent } from 'react'
import { Lock, Shield, Sparkle, Upload, Info } from '../components/Icons'

interface Props {
  onFiles: (files: File[]) => void
  /** Omitted when a real experiment is running (the demo would replace your data). */
  onDemo?: () => void
  error: string | null
  onDismissError: () => void
  compact?: boolean
}

export function Welcome({ onFiles, onDemo, error, onDismissError, compact }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const drop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    const files = [...e.dataTransfer.files]
    if (files.length) onFiles(files)
  }
  return (
    <div className="welcome fade-in">
      <section aria-labelledby="welcome-title">
        <p className="eyebrow">Import your wearable data</p>
        <h1 id="welcome-title" style={{ marginTop: 10 }}>{compact ? 'Import a newer export' : 'Start with what your wearable already knows.'}</h1>
        <p className="lede">
          {compact
            ? 'Import a fresh export to bring your experiment’s latest days in. The new data replaces the old; your experiments and check-ins stay.'
            : 'Drop in your Apple Health or WHOOP export. Pulse reads your baseline from it, plans your experiment around your own day-to-day variability, and later checks the results.'}
          {' '}Everything is read and kept <strong>inside this browser</strong>.
        </p>
        <div className="actions">
          <button className="btn btn-primary" onClick={() => input.current?.click()}><Upload /> Choose export files</button>
          {onDemo && <button className="btn" onClick={onDemo}><Sparkle /> Try it with synthetic demo data</button>}
        </div>
        <div className="privacy-points">
          <ul>
            <li><Lock /><span><strong>Your data never leaves this browser.</strong> Files are parsed on your device; nothing is uploaded, and the app has no server, analytics or third-party scripts.</span></li>
            <li><Shield /><span>Imported summaries are saved only in this browser’s local storage (IndexedDB). One button deletes all of it.</span></li>
            <li><Info /><span>Pulse explains numbers; it is not a medical device and gives no diagnosis or advice.</span></li>
          </ul>
        </div>
        {error && (
          <div className="note error-box" role="alert" style={{ marginTop: 20 }}>
            <Info />
            <div>
              <strong>That file couldn’t be imported.</strong> {error}
              <div style={{ marginTop: 8 }}><button className="btn btn-small" onClick={onDismissError}>Dismiss</button></div>
            </div>
          </div>
        )}
      </section>
      <div
        className={`dropzone${over ? ' over' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click() } }}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <Upload size={30} />
        <h2>Drop your export here</h2>
        <p>Apple Health <span className="mono">export.zip</span> (or <span className="mono">export.xml</span>), Apple Watch ECG CSVs, or WHOOP’s CSV files.</p>
        <div className="formats">
          <span className="chip">.zip</span><span className="chip">.xml</span><span className="chip">.csv</span>
        </div>
        <p className="faint" style={{ fontSize: 12.5 }}>Large exports (hundreds of MB) are fine: they are streamed, never uploaded.</p>
        <input ref={input} type="file" multiple accept=".zip,.xml,.csv,application/zip,text/xml,text/csv" hidden
          onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f) }} />
      </div>
    </div>
  )
}
