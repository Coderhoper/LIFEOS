import { describe, expect, it } from 'vitest'
import { getSchedulerStatus, schedulerHeartbeatStaleAfterMs } from '../src/features/integrations/status'

describe('scheduler status', () => {
  const now = Date.parse('2026-12-03T12:00:00Z')

  it('distinguishes unconfigured, fresh, stale, and invalid heartbeats', () => {
    expect(getSchedulerStatus(null, now)).toBe('not_configured')
    expect(getSchedulerStatus(new Date(now - schedulerHeartbeatStaleAfterMs).toISOString(), now)).toBe('connected')
    expect(getSchedulerStatus(new Date(now - schedulerHeartbeatStaleAfterMs - 1).toISOString(), now)).toBe('stale')
    expect(getSchedulerStatus('not-a-date', now)).toBe('unknown')
    expect(getSchedulerStatus(new Date(now + 1).toISOString(), now)).toBe('unknown')
  })
})
