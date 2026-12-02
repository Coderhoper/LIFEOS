const CACHE_PREFIX = 'lifeos-readonly-'

function sendWorkerMessage(message: { type: string; userId?: string }) {
  if (!('serviceWorker' in navigator)) return
  void navigator.serviceWorker.ready.then((registration) => {
    registration.active?.postMessage(message)
  })
}

export function activateOfflineCacheForUser(userId: string | null, previousUserId: string | null) {
  if (previousUserId && previousUserId !== userId) {
    sendWorkerMessage({ type: 'CLEAR_USER_CACHE', userId: previousUserId })
    void caches.delete(`${CACHE_PREFIX}${previousUserId}`)
  }
  if (userId) sendWorkerMessage({ type: 'SET_CACHE_USER', userId })
}

export function clearOfflineCacheForUser(userId: string) {
  sendWorkerMessage({ type: 'CLEAR_USER_CACHE', userId })
  void caches.delete(`${CACHE_PREFIX}${userId}`)
}
