import { RRule } from 'rrule'
import { nairobiDate } from '../activities/recurrence'

export type CalendarSeries = {
  event_id: string
  source_id: string
  source: string
  title: string
  starts_at: string
  ends_at: string | null
  all_day: boolean
  recurrence_rule: string | null
  status: string
}

export type CalendarOccurrence = {
  series: CalendarSeries
  startsAt: Date
  endsAt: Date | null
  date: string
}

export function expandCalendarSeries(series: CalendarSeries, rangeStart: Date, rangeEnd: Date): CalendarOccurrence[] {
  const baseStart = new Date(series.starts_at)
  const duration = series.ends_at ? new Date(series.ends_at).getTime() - baseStart.getTime() : null
  const ruleText = series.recurrence_rule?.replace(/^RRULE:/, '')
  const dates = ruleText
    ? new RRule({ ...RRule.parseString(ruleText), dtstart: baseStart }).between(rangeStart, rangeEnd, true)
    : baseStart >= rangeStart && baseStart <= rangeEnd ? [baseStart] : []

  return dates.map((startsAt) => ({
    series,
    startsAt,
    endsAt: duration === null ? null : new Date(startsAt.getTime() + duration),
    date: nairobiDate(startsAt),
  }))
}
