import { isOpen, type TicketStatus } from '@shared/tickets'

export interface OnClock {
  status: TicketStatus
  createdAt: Date
  /** Raised, or last reopened. */
  clockFrom?: Date
  resolveBy: Date
  heldAt: Date | null
  heldMs: number
  resolvedAt: Date | null
}

/**
 * The same complaint, ready for a clock. Reopening makes a fresh promise, so time is counted from there, and the start moves
 * along with every hold: otherwise a four-hour job that waited three days for a part would look nearly out of time.
 */
export const timed = <X extends OnClock>(x: X): X => (x.clockFrom ? { ...x, createdAt: new Date(x.clockFrom.getTime() + x.heldMs) } : x)

/** The moment we said it would be fixed. */
export const dueOf = (x: Pick<OnClock, 'resolveBy' | 'heldMs'>): Date => new Date(x.resolveBy.getTime() + x.heldMs)
export const isLate = (x: OnClock, now: number): boolean => isOpen(x.status) && !x.heldAt && dueOf(x).getTime() < now
