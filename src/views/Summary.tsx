import type { Dataset } from '../model/types'

/** Import summary (task 2). The full dashboard replaces this in task 3. */
export function Summary({ dataset: ds }: { dataset: Dataset }) {
  return (
    <section className="card fade-in">
      <h1 style={{ fontSize: 22 }}>Imported {ds.synthetic && <span className="chip chip-synthetic">Synthetic data</span>}</h1>
      <p className="muted">{ds.label}: {ds.days.length} days, {ds.nights.length} nights, {ds.workouts.length} workouts, {ds.ecgs.length} ECGs ({ds.stats.firstDate} → {ds.stats.lastDate}).</p>
    </section>
  )
}
