import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dataset, ImportProgress } from '../model/types'
import type { WorkerIn, WorkerOut } from '../workers/import.worker'
import { deleteAllData, loadDataset, saveDataset } from '../store/db'

export type Status = 'loading' | 'empty' | 'importing' | 'ready'

export function useImporter() {
  const [status, setStatus] = useState<Status>('loading')
  const [dataset, setDataset] = useState<Dataset | null>(null)
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const worker = useRef<Worker | null>(null)

  useEffect(() => {
    let alive = true
    loadDataset()
      .then((ds) => { if (!alive) return; setDataset(ds); setStatus(ds ? 'ready' : 'empty') })
      .catch(() => { if (alive) setStatus('empty') })
    return () => { alive = false; worker.current?.terminate() }
  }, [])

  const run = useCallback((msg: WorkerIn) => {
    worker.current?.terminate()
    const w = new Worker(new URL('../workers/import.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    setError(null)
    setProgress({ bytesRead: 0, totalBytes: 1, records: 0, phase: 'Starting' })
    setStatus('importing')
    w.onmessage = async (e: MessageEvent<WorkerOut>) => {
      const m = e.data
      if (m.type === 'progress') setProgress(m.progress)
      else if (m.type === 'done') {
        w.terminate()
        try { await saveDataset(m.dataset) } catch { /* private mode etc.: keep in memory only */ }
        setDataset(m.dataset)
        setStatus('ready')
        location.hash = '#/'
      } else {
        w.terminate()
        setError(m.message)
        setStatus(dataset ? 'ready' : 'empty')
      }
    }
    w.onerror = (e) => { setError(`The importer crashed: ${e.message || 'unknown error'}. The file may be too large for this device or corrupted.`); setStatus(dataset ? 'ready' : 'empty') }
    w.postMessage(msg)
  }, [dataset])

  const importFiles = useCallback((files: File[]) => run({ type: 'files', files }), [run])
  const importDemo = useCallback(() => run({ type: 'demo', days: 730 }), [run])
  const cancel = useCallback(() => { worker.current?.terminate(); setStatus(dataset ? 'ready' : 'empty'); setProgress(null) }, [dataset])
  const clearAll = useCallback(async () => {
    worker.current?.terminate()
    await deleteAllData()
    setDataset(null)
    setStatus('empty')
    location.hash = '#/'
  }, [])

  return { status, dataset, progress, error, importFiles, importDemo, cancel, clearAll, clearError: () => setError(null) }
}
