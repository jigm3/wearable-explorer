// Experiments and check-ins, kept only in this browser's IndexedDB.
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CheckIn, Experiment, Protocol, UnusualKind } from '../experiment/protocol'
import { mergeCheckIn, register } from '../experiment/protocol'
import { deleteCheckIn, deleteExperiment, loadCheckIns, loadExperiments, saveCheckIn, saveCheckIns, saveExperiment } from '../store/db'

export interface ExperimentsState {
  loaded: boolean
  /** All experiments, newest first. */
  all: Experiment[]
  /** The experiment in progress (or the latest finished one not yet archived). */
  current: Experiment | null
  /** Check-ins of the current experiment, by date. */
  checkins: Map<string, CheckIn>
  register: (p: Protocol) => Promise<Experiment>
  checkIn: (date: string, stuck: boolean | null) => Promise<void>
  /** Mark a day as not a normal day (ill, travelling, other), or clear the mark with null. */
  markUnusual: (date: string, kind: UnusualKind | null) => Promise<void>
  endEarly: () => Promise<void>
  /** Put the current experiment away (kept for its report) so a new one can start. */
  archive: () => Promise<void>
  remove: (id: string) => Promise<void>
  install: (e: Experiment, checkins: CheckIn[]) => Promise<void>
  checkinsFor: (id: string) => Promise<Map<string, CheckIn>>
  /** Forget everything in memory (after "delete all my data"). */
  reset: () => void
}

const byNewest = (a: Experiment, b: Experiment) => b.registeredAt.localeCompare(a.registeredAt)
const toMap = (cs: CheckIn[]) => new Map(cs.map((c) => [c.date, c]))

export function useExperiments(): ExperimentsState {
  const [loaded, setLoaded] = useState(false)
  const [all, setAll] = useState<Experiment[]>([])
  const [checkins, setCheckins] = useState<Map<string, CheckIn>>(new Map())
  const current = useMemo(() => all.find((e) => !e.archivedAt) ?? null, [all])

  const refresh = useCallback(async () => {
    try {
      const list = (await loadExperiments()).sort(byNewest)
      const cur = list.find((e) => !e.archivedAt)
      setCheckins(cur ? toMap(await loadCheckIns(cur.id)) : new Map())
      setAll(list)
    } catch { /* storage unavailable (private mode): start empty */ }
    setLoaded(true)
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const doRegister = useCallback(async (p: Protocol) => {
    const now = new Date()
    for (const e of all) if (!e.archivedAt) await saveExperiment({ ...e, archivedAt: now.toISOString() })
    const e = await register(p, now)
    await saveExperiment(e)
    await refresh()
    return e
  }, [all, refresh])

  const update = useCallback(async (date: string, change: { stuck?: boolean | null; unusual?: UnusualKind | null }) => {
    if (!current) return
    const next = mergeCheckIn(checkins.get(date), { experimentId: current.id, date, at: new Date().toISOString() }, change)
    if (next) await saveCheckIn(next)
    else await deleteCheckIn(current.id, date)
    setCheckins(toMap(await loadCheckIns(current.id)))
  }, [current, checkins])

  const checkIn = useCallback((date: string, stuck: boolean | null) => update(date, { stuck }), [update])
  const markUnusual = useCallback((date: string, kind: UnusualKind | null) => update(date, { unusual: kind }), [update])

  const endEarly = useCallback(async () => {
    if (!current) return
    await saveExperiment({ ...current, endedEarlyAt: new Date().toISOString() })
    await refresh()
  }, [current, refresh])

  const archive = useCallback(async () => {
    if (!current) return
    await saveExperiment({ ...current, archivedAt: new Date().toISOString() })
    await refresh()
  }, [current, refresh])

  const remove = useCallback(async (id: string) => { await deleteExperiment(id); await refresh() }, [refresh])

  const install = useCallback(async (e: Experiment, cs: CheckIn[]) => {
    const now = new Date().toISOString()
    for (const x of all) if (!x.archivedAt && x.id !== e.id) await saveExperiment({ ...x, archivedAt: now })
    await saveExperiment(e)
    await saveCheckIns(cs)
    await refresh()
  }, [all, refresh])

  const checkinsFor = useCallback(async (id: string) => toMap(await loadCheckIns(id)), [])
  const reset = useCallback(() => { setAll([]); setCheckins(new Map()) }, [])

  return { loaded, all, current, checkins, register: doRegister, checkIn, markUnusual, endEarly, archive, remove, install, checkinsFor, reset }
}
