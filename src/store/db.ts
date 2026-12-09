// Local persistence in this browser's IndexedDB. Nothing is ever sent anywhere.
// Stores: `datasets` (the imported summaries), `experiments` (locked protocols) and
// `checkins` (your daily "did you stick to it?" answers).
import type { Dataset } from '../model/types'
import type { CheckIn, Experiment } from '../experiment/protocol'

export const DB_NAME = 'pulse-local'
const DB_VERSION = 2
const DATASETS = 'datasets'
const EXPERIMENTS = 'experiments'
const CHECKINS = 'checkins'
const KEY = 'current'

function open(idb: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(DATASETS)) db.createObjectStore(DATASETS)
      if (!db.objectStoreNames.contains(EXPERIMENTS)) db.createObjectStore(EXPERIMENTS, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(CHECKINS)) {
        const s = db.createObjectStore(CHECKINS, { keyPath: ['experimentId', 'date'] })
        s.createIndex('byExperiment', 'experimentId')
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function tx<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode)
    const req = fn(t.objectStore(store))
    t.oncomplete = () => resolve(req ? req.result : (undefined as T))
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  })
}

async function withDb<T>(idb: IDBFactory | undefined, f: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await open(idb)
  try { return await f(db) } finally { db.close() }
}

export const saveDataset = (ds: Dataset, idb?: IDBFactory): Promise<void> =>
  withDb(idb, (db) => tx(db, DATASETS, 'readwrite', (s) => { s.put(ds, KEY) }))

export const loadDataset = (idb?: IDBFactory): Promise<Dataset | null> =>
  withDb(idb, async (db) => (await tx<Dataset | undefined>(db, DATASETS, 'readonly', (s) => s.get(KEY))) ?? null)

/** Save (or update the end/archive marks of) an experiment. */
export const saveExperiment = (e: Experiment, idb?: IDBFactory): Promise<void> =>
  withDb(idb, (db) => tx(db, EXPERIMENTS, 'readwrite', (s) => { s.put(e) }))

export const loadExperiments = (idb?: IDBFactory): Promise<Experiment[]> =>
  withDb(idb, (db) => tx<Experiment[]>(db, EXPERIMENTS, 'readonly', (s) => s.getAll()))

export const saveCheckIn = (c: CheckIn, idb?: IDBFactory): Promise<void> =>
  withDb(idb, (db) => tx(db, CHECKINS, 'readwrite', (s) => { s.put(c) }))

export const saveCheckIns = (cs: CheckIn[], idb?: IDBFactory): Promise<void> =>
  withDb(idb, (db) => tx(db, CHECKINS, 'readwrite', (s) => { for (const c of cs) s.put(c) }))

export const deleteCheckIn = (experimentId: string, date: string, idb?: IDBFactory): Promise<void> =>
  withDb(idb, (db) => tx(db, CHECKINS, 'readwrite', (s) => { s.delete([experimentId, date]) }))

export const loadCheckIns = (experimentId: string, idb?: IDBFactory): Promise<CheckIn[]> =>
  withDb(idb, (db) => tx<CheckIn[]>(db, CHECKINS, 'readonly', (s) => s.index('byExperiment').getAll(experimentId)))

/** Remove one experiment and its check-ins. */
export const deleteExperiment = (id: string, idb?: IDBFactory): Promise<void> =>
  withDb(idb, async (db) => {
    const keys = await tx<IDBValidKey[]>(db, CHECKINS, 'readonly', (s) => s.index('byExperiment').getAllKeys(id))
    await tx(db, CHECKINS, 'readwrite', (s) => { for (const k of keys) s.delete(k) })
    await tx(db, EXPERIMENTS, 'readwrite', (s) => { s.delete(id) })
  })

/** Delete everything Pulse stored in this browser (removes the whole database). */
export function deleteAllData(idb: IDBFactory = indexedDB): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = idb.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
    req.onblocked = () => resolve()
  })
}
