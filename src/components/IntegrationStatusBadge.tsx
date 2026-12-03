export function IntegrationStatusBadge({ status }: { status: string }) {
  const connected = status === 'connected' || status === 'configured' || status === 'ready'
  const labels: Record<string, string> = {
    connected: 'Connected',
    configured: 'Connected',
    ready: 'Connected',
    manual: 'Manual',
    stale: 'Stale',
    disabled: 'Disabled',
    checking: 'Checking…',
    unknown: 'Unknown',
    not_configured: 'Not configured',
  }
  return <span className={`status-badge ${connected ? '' : 'neutral'}`}>{labels[status] ?? 'Unknown'}</span>
}
