/// <reference lib="webworker" />
// Runs imports off the main thread. Messages in: { type: 'files', files: File[] } or
// { type: 'demo', days }. Messages out: progress, done (with the Dataset), or error.
import { importDemo, importSources } from './importCore'
import type { Dataset, ImportProgress } from '../model/types'

export type WorkerIn = { type: 'files'; files: File[] } | { type: 'demo'; days: number }
export type WorkerOut =
  | { type: 'progress'; progress: ImportProgress }
  | { type: 'done'; dataset: Dataset }
  | { type: 'error'; message: string }

const post = (m: WorkerOut) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m)

self.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const onProgress = (progress: ImportProgress) => post({ type: 'progress', progress })
  try {
    const dataset = e.data.type === 'demo' ? importDemo(e.data.days, onProgress) : await importSources(e.data.files, onProgress)
    post({ type: 'done', dataset })
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}
