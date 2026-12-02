import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
const appShellUrl = new URL('index.html', self.registration.scope).pathname
registerRoute(new NavigationRoute(createHandlerBoundToURL(appShellUrl)))
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

const cachePrefix = 'lifeos-readonly-'
const cacheableResources = new Set([
  'profiles', 'education', 'employment_history', 'skills', 'skill_projects',
  'certifications', 'book_records', 'learning_resources', 'documents', 'tags',
  'taggables', 'application_settings', 'dashboard_layouts', 'integration_status',
  'notifications', 'notification_rules', 'goal_categories', 'activity_categories',
  'goals', 'goal_milestones', 'goal_tasks', 'goal_notes', 'goal_progress_log',
  'activities', 'recurrence_exceptions', 'activity_completions', 'habits',
  'habit_logs', 'habit_pauses', 'calendar_events', 'v_goal_progress',
  'v_activity_time', 'v_habit_stats', 'v_calendar',
])

let activeUserId = null

self.addEventListener('message', (event) => {
  const message = event.data
  if (message?.type === 'SET_CACHE_USER' && typeof message.userId === 'string') {
    activeUserId = message.userId
  } else if (message?.type === 'CLEAR_USER_CACHE' && typeof message.userId === 'string') {
    if (activeUserId === message.userId) activeUserId = null
    event.waitUntil(caches.delete(`${cachePrefix}${message.userId}`))
  }
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (!url.pathname.startsWith('/rest/v1/')) return

  if (request.method !== 'GET') {
    if (!activeUserId) return
    const userId = activeUserId
    event.respondWith(fetch(request).then(async (response) => {
      if (response.ok && activeUserId === userId) {
        await caches.delete(`${cachePrefix}${userId}`)
      }
      return response
    }))
    return
  }

  const resource = url.pathname.slice('/rest/v1/'.length).split('/')[0]
  if (!activeUserId || !cacheableResources.has(resource)) return

  const userId = activeUserId
  const cacheKeyUrl = new URL(request.url)
  cacheKeyUrl.searchParams.set('__lifeos_user_cache', userId)
  cacheKeyUrl.searchParams.set('__lifeos_request_range', request.headers.get('range') ?? '')
  const cacheKey = new Request(cacheKeyUrl, { headers: { accept: request.headers.get('accept') ?? 'application/json' } })

  event.respondWith((async () => {
    const cache = await caches.open(`${cachePrefix}${userId}`)
    try {
      const response = await fetch(request)
      if (response.ok && activeUserId === userId) {
        await cache.put(cacheKey, response.clone())
        const keys = await cache.keys()
        await Promise.all(keys.slice(0, Math.max(0, keys.length - 100)).map((key) => cache.delete(key)))
      }
      return response
    } catch {
      return await cache.match(cacheKey) ?? new Response(
        JSON.stringify({ message: 'No saved copy is available while offline.' }),
        { status: 503, headers: { 'content-type': 'application/json' } },
      )
    }
  })())
})
