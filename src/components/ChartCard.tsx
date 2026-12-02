import type { ReactNode } from 'react'
export function ChartCard({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <section className="panel chart-card"><div className="panel-heading"><div><h2>{title}</h2>{description && <p className="field-hint">{description}</p>}</div></div>{children}</section>
}
