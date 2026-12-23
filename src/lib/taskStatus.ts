import type { Task } from '../types'
import { daysUntil } from './format'

type T = Pick<Task, 'status' | 'dueDate'>

/** Still somebody's to finish. On hold counts: the work is only waiting, and has to be handed on if they leave. */
export const isOpen = (t: Pick<Task, 'status'>) => t.status !== 'completed' && t.status !== 'cancelled'

/** Open and moving, so its due date matters. Work on hold is never called due or late. */
export const isRunning = (t: Pick<Task, 'status'>) => isOpen(t) && t.status !== 'on_hold'

export const isLate = (t: T) => isRunning(t) && daysUntil(t.dueDate) < 0
