import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dataset, ImportProgress } from '../model/types'
import type { WorkerIn, WorkerOut } from '../workers/import.worker'
import { deleteAllData, loadDataset, saveDataset } from '../store/db'
import type { DemoMode } from '../experiment/demo'
import { localToday } from '../experiment/protocol'
import { addDays } from '../lib/time'

export type Status = 'loading' | 'empty' | 'importing' | 'ready'

/** `onDemoDataset` runs after a demo import is saved, before the app shows it (it stores the demo experiment). */
export function useImporter(onDemoDataset?: (ds: Dataset, mode: DemoMode) => Promise<void>) {
  const [status, setStatus] = useState<Status>('loading')
  const [dataset, setDataset] = useState<Dataset | null>(null)
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  // One long-lived import worker, started when the page loads and reused for every import,
  // so importing keeps working if the connection drops after the page has loaded (the privacy
  // page invites you to test that). It is only replaced after a cancel or a crash.
  const worker = useRef<Worker | null>(null)
  const busy = useRef(false)
  const datasetRef = useRef<Dataset | null>(null)
  useEffect(() => { datasetRef.current = dataset }, [dataset])
  const demoMode = useRef<DemoMode | null>(null)
  const onDemo = useRef(onDemoDataset)
  useEffect(() => { onDemo.current = onDemoDataset }, [onDemoDataset])

  const ensureWorker = useCallback((): Worker => {
    if (worker.current) return worker.current
    const w = new Worker(new URL('../workers/import.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = async (e: MessageEvent<WorkerOut>) => {
      const m = e.data
      if (m.type === 'progress') { setProgress(m.progress); return }
      busy.current = false
      if (m.type === 'done') {
        performance.mark('pulse:parsed') // local timing marks, read by scripts/perf-audit.mts
        try { await saveDataset(m.dataset) } catch { /* private mode etc.: keep in memory only */ }
        performance.mark('pulse:saved')
        const mode = demoMode.current
        demoMode.current = null
        if (mode && onDemo.current) { try { await onDemo.current(m.dataset, mode) } catch { /* the dataset still loads */ } }
        setDataset(m.dataset)
        setStatus('ready')
        location.hash = '#/'
      } else {
        setError(m.message)
        setStatus(datasetRef.current ? 'ready' : 'empty')
      }
    }
    w.onerror = (e) => {
      w.terminate()
      if (worker.current === w) worker.current = null
      if (!busy.current) return // failed to start (e.g. offline before it loaded); retried on next import
      busy.current = false
      setError(`The importer crashed: ${e.message || 'unknown error'}. The file may be too large for this device or corrupted.`)
      setStatus(datasetRef.current ? 'ready' : 'empty')
    }
    worker.current = w
    return w
  }, [])

  const stopWorker = () => { worker.current?.terminate(); worker.current = null; busy.current = false }

  useEffect(() => {
    let alive = true
    ensureWorker()
    loadDataset()
      .then((ds) => { if (!alive) return; performance.mark('pulse:loaded'); setDataset(ds); setStatus(ds ? 'ready' : 'empty') })
      .catch(() => { if (alive) setStatus('empty') })
    return () => { alive = false; stopWorker() }
  }, [ensureWorker])

  const run = useCallback((msg: WorkerIn) => {
    if (busy.current) stopWorker() // a new import replaces one still running
    const w = ensureWorker()
    busy.current = true
    setError(null)
    setProgress({ bytesRead: 0, totalBytes: 1, records: 0, phase: 'Starting' })
    setStatus('importing')
    performance.mark('pulse:import-start')
    w.postMessage(msg)
  }, [ensureWorker])

  const importFiles = useCallback((files: File[]) => { demoMode.current = null; run({ type: 'files', files }) }, [run])
  /** The synthetic demo ends yesterday and includes a demo experiment (finished or in progress). */
  const importDemo = useCallback((mode: DemoMode = 'finished') => {
    demoMode.current = mode
    run({ type: 'demo', days: 730, endDate: addDays(localToday(), -1), experiment: mode })
  }, [run])
  const cancel = useCallback(() => { stopWorker(); ensureWorker(); setStatus(dataset ? 'ready' : 'empty'); setProgress(null) }, [dataset, ensureWorker])
  const clearAll = useCallback(async (goHome = true) => {
    if (busy.current) { stopWorker(); ensureWorker() }
    await deleteAllData()
    // Also forget preferences Pulse kept in localStorage (only the theme today).
    for (const k of Object.keys(localStorage)) if (k.startsWith('pulse-')) localStorage.removeItem(k)
    setDataset(null)
    setStatus('empty')
    if (goHome) location.hash = '#/'
  }, [ensureWorker])

  return { status, dataset, progress, error, importFiles, importDemo, cancel, clearAll, clearError: () => setError(null) }
}
