import { resolveClock, type Clock, type TicketStatus } from './tickets'

interface OnTheClock {
  status: TicketStatus
  /** When it was raised, or last reopened. */
  clockFrom: Date
  resolveBy: Date
  heldAt: Date | null
  heldMs: number
  resolvedAt: Date | null
}

/** The clock for a complaint as the API returns it. Reopening makes a fresh promise, so time is counted from there. */
export const clockOf = (t: OnTheClock, now?: number): Clock => resolveClock({ ...t, createdAt: t.clockFrom }, now)
