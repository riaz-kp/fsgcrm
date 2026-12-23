import type { Task } from '../types'
import { addDays, daysUntil, fmtDate, parseISO, periodLabel, shiftPeriod, todayISO } from './format'
import { isLate, isRunning } from './taskStatus'

/** The spans of due dates tasks can be filtered to. Weeks run Monday to Sunday, as on the Calendar. */
export const DUE_SPANS = ['last_week', 'week', 'next_week', 'last_month', 'month', 'next_month', 'quarter'] as const
export type DueSpan = (typeof DUE_SPANS)[number]

/** `late` and `today` are work still to do, so they match the dashboard's counts; the spans take every status. */
export type DueFilter = '' | 'late' | 'today' | DueSpan | 'custom'

export interface DateRange {
  from: string
  to: string
}

export function spanRange(span: DueSpan, today = todayISO()): DateRange {
  const monday = addDays(today, -((parseISO(today).getDay() + 6) % 7))
  const week = (n: number) => ({ from: addDays(monday, 7 * n), to: addDays(monday, 7 * n + 6) })
  const month = today.slice(0, 7)
  const months = (first: string, count = 1) => ({ from: `${first}-01`, to: addDays(`${shiftPeriod(first, count)}-01`, -1) })
  switch (span) {
    case 'last_week':
      return week(-1)
    case 'week':
      return week(0)
    case 'next_week':
      return week(1)
    case 'last_month':
      return months(shiftPeriod(month, -1))
    case 'month':
      return months(month)
    case 'next_month':
      return months(shiftPeriod(month, 1))
    case 'quarter':
      return months(shiftPeriod(month, -((Number(month.slice(5)) - 1) % 3)), 3)
  }
}

const SPAN_LABEL: Record<DueSpan, string> = {
  last_week: 'Last week',
  week: 'This week',
  next_week: 'Next week',
  last_month: 'Last month',
  month: 'This month',
  next_month: 'Next month',
  quarter: 'This quarter',
}

/** "This week · 21 Dec – 27 Dec", "Next month · Jan 2027" */
export function spanLabel(span: DueSpan): string {
  const { from, to } = spanRange(span)
  return `${SPAN_LABEL[span]} · ${span.endsWith('month') ? periodLabel(from.slice(0, 7), true) : `${fmtDate(from)} – ${fmtDate(to)}`}`
}

export function readDueFilter(v: string | null): DueFilter {
  return v === 'late' || v === 'today' ? v : (DUE_SPANS.find((s) => s === v) ?? '')
}

/** Whether a task passes the filter. Either end of a custom range may be left open, and the two may be given in either order. */
export function dueMatches(t: Pick<Task, 'status' | 'dueDate'>, filter: DueFilter, custom: DateRange): boolean {
  if (!filter) return true
  if (filter === 'late') return isLate(t)
  if (filter === 'today') return isRunning(t) && daysUntil(t.dueDate) === 0
  let { from, to } = filter === 'custom' ? custom : spanRange(filter)
  if (from && to && from > to) [from, to] = [to, from]
  return (!from || t.dueDate >= from) && (!to || t.dueDate <= to)
}
