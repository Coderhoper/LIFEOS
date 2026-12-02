export function IntegrationStatusBadge({ status }: { status: string }) {
  const connected = status === 'connected' || status === 'configured'
  const label = connected ? 'Connected' : status === 'manual' ? 'Manual' : 'Not configured'
  return <span className={`status-badge ${connected ? '' : 'neutral'}`}>{label}</span>
}
