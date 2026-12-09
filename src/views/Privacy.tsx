import { href } from '../state/router'
import { useEffect, useState } from 'react'
import type { Dataset } from '../model/types'
import { Check, Lock, Shield, Trash } from '../components/Icons'
import { DB_NAME } from '../store/db'

function fmtBytes(b: number) {
  if (b < 1024) return `${b} B`
  if (b < 1024 ** 2) return `${(b / 1024).toFixed(0)} KB`
  return `${(b / 1024 ** 2).toFixed(1)} MB`
}

/** What Pulse keeps, where, and how to check that nothing leaves the browser. */
export function PrivacyView({ ds, onDelete }: { ds: Dataset | null; onDelete: () => Promise<void> }) {
  const [usage, setUsage] = useState<number | null>(null)
  const [deleted, setDeleted] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    navigator.storage?.estimate?.().then((e) => { if (live) setUsage(e.usage ?? null) }).catch(() => {})
    return () => { live = false }
  }, [ds, deleted])

  const del = async () => {
    if (!confirm('Delete everything Pulse stored in this browser? This cannot be undone. Your original export files are not touched.')) return
    setBusy(true)
    try { await onDelete(); setDeleted(true) } finally { setBusy(false) }
  }

  return (
    <div className="fade-in privacy">
      <header className="page-head">
        <div>
          <p className="eyebrow">Privacy</p>
          <h1>Your health data stays in this browser</h1>
          <p>Pulse has no server and no accounts. Files you open are read and analysed on your device, kept only in this browser’s storage, and you can delete them at any time.</p>
        </div>
      </header>

      <section className="card privacy-store" aria-labelledby="stored-h">
        <div className="privacy-store-main">
          <h2 id="stored-h">What is stored right now</h2>
          {ds ? (
            <ul className="privacy-list">
              <li><strong>{ds.label}</strong>{ds.synthetic && !/synthetic/i.test(ds.label) ? ' (synthetic data)' : ''}, imported {new Date(ds.importedAt).toLocaleString()}</li>
              <li className="tnum">{ds.days.length} days · {ds.nights.length} nights · {ds.workouts.length} workouts · {ds.ecgs.length} ECG recordings</li>
              <li>Stored in IndexedDB database <code>{DB_NAME}</code> on this device{usage !== null ? <> (this site uses about <span className="num">{fmtBytes(usage)}</span> of browser storage)</> : null}.</li>
            </ul>
          ) : (
            <p className="muted" role="status">{deleted ? <><Check /> Deleted. Pulse holds no health data in this browser.</> : 'Nothing. No health data is stored in this browser.'}</p>
          )}
        </div>
        <div>
          <button className="btn btn-danger" onClick={del} disabled={busy || (!ds && deleted)}><Trash /> Delete all my data</button>
          <p className="faint privacy-small">Removes the database and Pulse’s saved settings. Your original export files are not affected.</p>
        </div>
      </section>

      <div className="grid grid-2 privacy-grid">
        <section className="card" aria-labelledby="happens-h">
          <h2 id="happens-h"><Lock /> What happens to a file you open</h2>
          <ol className="privacy-steps">
            <li><strong>Read locally.</strong> The browser hands the file to Pulse directly from your disk. It is not uploaded.</li>
            <li><strong>Parsed in a background thread</strong> (a Web Worker) in small pieces, so even very large exports fit in memory.</li>
            <li><strong>Summarised.</strong> Pulse keeps daily summaries, nights, workouts and ECG samples, not the raw export file.</li>
            <li><strong>Saved in this browser only</strong> (IndexedDB), so it is still there next time. Other sites cannot read it.</li>
          </ol>
        </section>
        <section className="card" aria-labelledby="never-h">
          <h2 id="never-h"><Shield /> What Pulse never does</h2>
          <ul className="privacy-steps">
            <li>No uploads, no server, no accounts.</li>
            <li>No analytics, tracking pixels, cookies or advertising.</li>
            <li>No third-party scripts, fonts or CDNs: everything, including the typefaces, ships with the app.</li>
            <li>No sharing between devices: if you open Pulse elsewhere, it starts empty.</li>
            <li>Files only leave as downloads you ask for: a report image, a calendar file, or an experiment’s result file (which holds the daily values it used). <a href={href('verify')}>Checking a result file</a> also happens in this browser.</li>
          </ul>
        </section>
      </div>

      <section className="card privacy-verify" aria-labelledby="verify-h">
        <h2 id="verify-h">Check it yourself</h2>
        <p className="muted">You do not have to take this page’s word for it. In Chrome, Edge or Firefox:</p>
        <ol className="privacy-steps">
          <li>Open the developer tools (<kbd>F12</kbd>, or <kbd>⌘</kbd> <kbd>⌥</kbd> <kbd>I</kbd> on a Mac) and choose the <strong>Network</strong> tab.</li>
          <li>Reload the page. You will see Pulse’s own files load: the page, its scripts, styles, fonts and icons, all from this site’s address. On a first visit, Pulse’s service worker also saves a copy of these files (its own code, never your data) so the app opens offline and can be installed.</li>
          <li>Clear the list, then import your export or the demo data and click around. <strong>No new requests appear</strong>, apart from Pulse loading a piece of its own code the first time you open some pages.</li>
          <li>For a stronger test, switch the browser to offline (the Network tab has an <em>Offline</em> option) after the page has loaded. Importing and every chart still work, and once the first visit has finished saving Pulse for offline use you can even reload the page with no connection.</li>
        </ol>
        <p className="muted">Pulse’s automated tests do the same check in a real browser: they import the demo and a sample export, most of it with the network switched off, visit every page, and fail if any request leaves the site or sends data.</p>
        <p className="muted">The only way data reaches another site is if you choose to: for example, by clicking a source link on one of the Learn pages, which opens that site in a new tab (it receives no health data).</p>
      </section>
    </div>
  )
}
