import type { StyleName } from '../state/style'
export function StylesView({ current }: { current: StyleName | null }) {
  return <div className="fade-in"><h1>Design styles</h1><div className="card">{current ?? "default"}</div></div>
}
