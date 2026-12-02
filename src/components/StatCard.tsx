import type { ReactNode } from 'react'
export function StatCard({ label, value, note, icon }: { label: string; value: ReactNode; note?: string; icon?: ReactNode }) {
  return <section className="stat-card"><div className="stat-label">{label}{icon}</div><strong>{value}</strong>{note && <span>{note}</span>}</section>
}
