export const schedulerHeartbeatStaleAfterMs = 15 * 60 * 1000

export function getSchedulerStatus(heartbeatAt: string | null | undefined, now = Date.now()) {
  if (!heartbeatAt) return 'not_configured'

  const heartbeatTime = Date.parse(heartbeatAt)
  if (!Number.isFinite(heartbeatTime) || heartbeatTime > now) return 'unknown'
  return now - heartbeatTime <= schedulerHeartbeatStaleAfterMs ? 'connected' : 'stale'
}
