export function IntegrationStatusBadge({ status }: { status: string }) {
  const label = status === 'connected' ? 'Connected' : status === 'manual' ? 'Manual' : 'Not configured'
  return <span className={`status-badge ${status === 'connected' ? '' : 'neutral'}`}>{label}</span>
}
