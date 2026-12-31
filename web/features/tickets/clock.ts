import { isOpen, type Priority, type TicketStatus } from '@shared/tickets'

export interface OnClock {
  status: TicketStatus
  /** An emergency is counted round the clock, everything else in working hours. */
  priority: Priority
  createdAt: Date
  /** Raised, or last reopened. */
  clockFrom?: Date
  resolveBy: Date
  heldAt: Date | null
  heldMs: number
  resolvedAt: Date | null
}

/** The moment we said it would be fixed. */
export const dueOf = (x: Pick<OnClock, 'resolveBy' | 'heldMs'>): Date => new Date(x.resolveBy.getTime() + x.heldMs)
export const isLate = (x: OnClock, now: number): boolean => isOpen(x.status) && !x.heldAt && dueOf(x).getTime() < now
