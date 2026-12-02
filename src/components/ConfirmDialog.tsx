type Props = { open: boolean; title: string; description: string; confirmLabel?: string; busy?: boolean; onCancel: () => void; onConfirm: () => void }
export function ConfirmDialog({ open, title, description, confirmLabel = 'Confirm', busy = false, onCancel, onConfirm }: Props) {
  if (!open) return null
  return <div className="dialog-backdrop" role="presentation"><section className="dialog-card" role="alertdialog" aria-modal="true" aria-labelledby="dialog-title">
    <h2 id="dialog-title">{title}</h2><p>{description}</p><div className="form-actions"><button className="secondary-button" onClick={onCancel} disabled={busy}>Cancel</button><button className="danger-button" onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button></div>
  </section></div>
}
