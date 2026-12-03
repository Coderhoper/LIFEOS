import { ArrowRight, CircleDashed } from 'lucide-react'

export function EmptyState({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon" aria-hidden="true"><CircleDashed size={20} /></span>
      <strong>{title}</strong>
      {action && onAction
        ? <button className="primary-button empty-state-action" onClick={onAction}>{action}<ArrowRight size={15} /></button>
        : action && <p className="empty-state-copy">{action}</p>}
    </div>
  )
}
