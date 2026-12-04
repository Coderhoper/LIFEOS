import { describe, expect, it } from 'vitest'
import { parseNativeAuthCallback } from '../src/auth/nativeAuthLinks'

describe('native authentication links', () => {
  it('parses a password-recovery PKCE callback', () => {
    expect(parseNativeAuthCallback('lifeos://auth/callback?code=auth-code&type=recovery')).toEqual({
      code: 'auth-code',
      accessToken: null,
      refreshToken: null,
      isRecovery: true,
      error: null,
    })
  })

  it('parses implicit-flow session tokens from the URL fragment', () => {
    expect(parseNativeAuthCallback('lifeos://auth/callback#access_token=access&refresh_token=refresh')).toEqual({
      code: null,
      accessToken: 'access',
      refreshToken: 'refresh',
      isRecovery: false,
      error: null,
    })
  })

  it('ignores URLs outside the registered app callback', () => {
    expect(parseNativeAuthCallback('https://example.com/auth/callback?code=auth-code')).toBeNull()
    expect(parseNativeAuthCallback('lifeos://auth/other?code=auth-code')).toBeNull()
  })
})
