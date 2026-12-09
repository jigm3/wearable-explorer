import type { ReactNode } from 'react'

export interface TableSpec { columns: string[]; rows: (string | number)[][]; numeric?: boolean[] }

/** A chart with a one-sentence takeaway title, optional subtitle and an accessible data-table view. */
export function ChartCard({ title, sub, children, table, legend, id, actions }: {
  title: string; sub?: ReactNode; children: ReactNode; table?: TableSpec; legend?: ReactNode; id?: string; actions?: ReactNode
}) {
  return (
    <section className="card chart-card" aria-labelledby={id ? `${id}-t` : undefined}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h2 className="chart-title" id={id ? `${id}-t` : undefined}>{title}</h2>
          {sub && <p className="chart-sub">{sub}</p>}
        </div>
        {actions}
      </div>
      {legend && <div className="legend">{legend}</div>}
      {children}
      {table && (
        <details className="table-toggle">
          <summary>Show the numbers as a table</summary>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr>{table.columns.map((c, i) => <th key={c} className={table.numeric?.[i] ? 'n' : undefined} scope="col">{c}</th>)}</tr></thead>
              <tbody>{table.rows.map((r, k) => <tr key={k}>{r.map((c, i) => <td key={i} className={table.numeric?.[i] ? 'n' : undefined}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  )
}

export const LegendLine = ({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) => (
  <span><i className={`ln${dashed ? ' dash' : ''}`} style={{ background: color, color }} />{label}</span>
)
export const LegendDot = ({ color, label }: { color: string; label: string }) => (
  <span><i className="swatch" style={{ background: color, borderRadius: 99, width: 8, height: 8 }} />{label}</span>
)
export const LegendBand = ({ color, label }: { color: string; label: string }) => (
  <span><i className="band" style={{ background: color }} />{label}</span>
)
