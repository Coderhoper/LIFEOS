import { RRule } from 'rrule'

export type ActivitySeries = {
  id: string
  activity_date: string
  starts_at: string | null
  ends_at: string | null
  recurrence_rule: string | null
  category_id: string
  duration_minutes: number | null
  status: string
}

export type ActivityOccurrence = {
  activity: ActivitySeries
  startsAt: Date
  endsAt: Date | null
  occurrenceDate: string
}

export function nairobiDate(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

export function nairobiDateTime(date: string, time?: string | null) {
  return new Date(`${date}T${time || '09:00'}:00+03:00`)
}

export function buildRRule(frequency: string, daysOfWeek: string[] = []) {
  if (frequency === 'none') return null
  if (frequency === 'daily') return 'RRULE:FREQ=DAILY'
  if (frequency === 'weekly' && daysOfWeek.length) return `RRULE:FREQ=WEEKLY;BYDAY=${daysOfWeek.join(',')}`
  if (frequency === 'monthly') return 'RRULE:FREQ=MONTHLY'
  return null
}

export function expandActivity(
  activity: ActivitySeries,
  rangeStart: Date,
  rangeEnd: Date,
): ActivityOccurrence[] {
  const baseStart = activity.starts_at ? new Date(activity.starts_at) : nairobiDateTime(activity.activity_date)
  const duration = activity.ends_at ? new Date(activity.ends_at).getTime() - baseStart.getTime() : null
  const ruleText = activity.recurrence_rule?.replace(/^RRULE:/, '')
  const dates = ruleText
    ? new RRule({ ...RRule.parseString(ruleText), dtstart: baseStart }).between(rangeStart, rangeEnd, true)
    : baseStart >= rangeStart && baseStart <= rangeEnd ? [baseStart] : []

  return dates.map((startsAt) => ({
    activity,
    startsAt,
    endsAt: duration === null ? null : new Date(startsAt.getTime() + duration),
    occurrenceDate: nairobiDate(startsAt),
  }))
}

export function formatNairobiTime(date: Date) {
  return new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}
