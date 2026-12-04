export type NativeAuthCallback = {
  code: string | null
  accessToken: string | null
  refreshToken: string | null
  isRecovery: boolean
  error: string | null
}

export function parseNativeAuthCallback(rawUrl: string): NativeAuthCallback | null {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return null
  }

  if (url.protocol !== 'lifeos:' || url.hostname !== 'auth' || url.pathname !== '/callback') return null

  const query = new URLSearchParams(url.search)
  const fragment = new URLSearchParams(url.hash.slice(1))
  return {
    code: query.get('code'),
    accessToken: query.get('access_token') ?? fragment.get('access_token'),
    refreshToken: query.get('refresh_token') ?? fragment.get('refresh_token'),
    isRecovery: query.get('type') === 'recovery' || fragment.get('type') === 'recovery',
    error: query.get('error_description') ?? fragment.get('error_description')
      ?? query.get('error') ?? fragment.get('error'),
  }
}
