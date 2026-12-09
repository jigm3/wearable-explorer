// Local persistence in this browser's IndexedDB. Nothing is ever sent anywhere.
import type { Dataset } from '../model/types'

export const DB_NAME = 'pulse-local'
const STORE = 'datasets'
const KEY = 'current'

function open(idb: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME, 1)
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function tx<T>(db: IDBDatabase, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode)
    const req = fn(t.objectStore(STORE))
    t.oncomplete = () => resolve(req.result)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  })
}

export async function saveDataset(ds: Dataset, idb?: IDBFactory): Promise<void> {
  const db = await open(idb)
  try { await tx(db, 'readwrite', (s) => s.put(ds, KEY)) } finally { db.close() }
}

export async function loadDataset(idb?: IDBFactory): Promise<Dataset | null> {
  const db = await open(idb)
  try { return (await tx<Dataset | undefined>(db, 'readonly', (s) => s.get(KEY))) ?? null } finally { db.close() }
}

/** Delete everything Pulse stored in this browser (removes the whole database). */
export function deleteAllData(idb: IDBFactory = indexedDB): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = idb.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
    req.onblocked = () => resolve()
  })
}
