import { SLA } from './catalog'
import { serviceMinutesBetween } from './sla'
import { resolveClock, type Clock, type Priority, type TicketStatus } from './tickets'

interface OnTheClock {
  status: TicketStatus
  /** When it was raised, or last reopened. */
  clockFrom: Date
  resolveBy: Date
  heldAt: Date | null
  heldMs: number
  resolvedAt: Date | null
  /** An ordinary job only counts the working day. Without this, every hour counts. */
  priority?: Priority
}

/**
 * The clock for a complaint as the API returns it. Reopening makes a fresh promise, so time is counted from there.
 * The start moves along with every hold: otherwise a four-hour job that waited three days for a part would read as
 * nearly out of time the moment work resumed. How much of the time is gone is counted the way it was promised: a five-hour
 * job raised at 7:50 pm has used ten minutes of it by breakfast, not two thirds.
 */
export function clockOf(t: OnTheClock, now?: number): Clock {
  const clock = resolveClock({ ...t, createdAt: new Date(t.clockFrom.getTime() + t.heldMs) }, now)
  if (!t.priority || SLA[t.priority].always) return clock
  const deadline = new Date(t.resolveBy.getTime() + t.heldMs)
  const allowed = Math.max(1, serviceMinutesBetween(t.clockFrom, t.resolveBy, false))
  const left = serviceMinutesBetween(new Date(deadline.getTime() - clock.leftMs), deadline, false)
  const used = Math.min(1, Math.max(0, (allowed - left) / allowed))
  return { ...clock, used, state: clock.state === 'ok' || clock.state === 'soon' ? (used > 0.75 ? 'soon' : 'ok') : clock.state }
}
