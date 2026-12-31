import { present } from './time'
import type { Role } from './roles'

export const TICKET_STATUSES = ['new', 'assigned', 'accepted', 'on_the_way', 'in_progress', 'on_hold', 'resolved', 'closed', 'cancelled'] as const
export type TicketStatus = (typeof TICKET_STATUSES)[number]
export const PRIORITIES = ['low', 'normal', 'high', 'emergency'] as const
export type Priority = (typeof PRIORITIES)[number]
export const TICKET_SOURCES = ['app', 'phone', 'walkin', 'guard', 'inspection', 'upkeep'] as const
export type TicketSource = (typeof TICKET_SOURCES)[number]

/** Still needs somebody to do something. */
export const OPEN_STATUSES: readonly TicketStatus[] = ['new', 'assigned', 'accepted', 'on_the_way', 'in_progress', 'on_hold']
/** A crew member is on it right now. */
export const ACTIVE_STATUSES: readonly TicketStatus[] = ['on_the_way', 'in_progress']
export const isOpen = (s: TicketStatus): boolean => OPEN_STATUSES.includes(s)
/** Whoever lives in a flat says whether a job there is done. An owner who has let it only looks on, and a child answers for what it has reported itself. */
export const saysIfFixed = (t: { unitId: string | null; raisedByMe: boolean }, homes: readonly { unitId: string; livesHere: boolean }[], child: boolean): boolean =>
  t.raisedByMe || !t.unitId || (!child && homes.some((h) => h.unitId === t.unitId && h.livesHere))

export type TicketAction = 'assign' | 'accept' | 'decline' | 'travel' | 'start' | 'hold' | 'resume' | 'resolve' | 'close' | 'reopen' | 'cancel'
/** Who is acting on the ticket, worked out by the server from the caller and the ticket. */
export type TicketActor = 'worker' | 'desk' | 'owner'

interface Step {
  from: readonly TicketStatus[]
  to: TicketStatus
  by: readonly TicketActor[]
}

/** The one place that says how a complaint moves. Server rules, buttons and tests all read it. */
export const TICKET_FLOW: Record<TicketAction, Step> = {
  assign: { from: ['new', 'assigned', 'accepted', 'on_the_way', 'on_hold'], to: 'assigned', by: ['desk'] },
  accept: { from: ['assigned'], to: 'accepted', by: ['worker'] },
  decline: { from: ['assigned', 'accepted'], to: 'new', by: ['worker'] },
  travel: { from: ['assigned', 'accepted'], to: 'on_the_way', by: ['worker'] },
  start: { from: ['assigned', 'accepted', 'on_the_way'], to: 'in_progress', by: ['worker'] },
  hold: { from: ['assigned', 'accepted', 'on_the_way', 'in_progress'], to: 'on_hold', by: ['worker', 'desk'] },
  resume: { from: ['on_hold'], to: 'in_progress', by: ['worker', 'desk'] },
  resolve: { from: ['in_progress'], to: 'resolved', by: ['worker', 'desk'] },
  close: { from: ['resolved'], to: 'closed', by: ['owner', 'desk'] },
  reopen: { from: ['resolved', 'closed'], to: 'new', by: ['owner', 'desk'] },
  cancel: { from: ['new', 'assigned', 'accepted'], to: 'cancelled', by: ['owner', 'desk'] },
}

export const nextTicketStatus = (from: TicketStatus, action: TicketAction, actor: TicketActor): TicketStatus | null => {
  const step = TICKET_FLOW[action]
  return step.from.includes(from) && step.by.includes(actor) ? step.to : null
}
export const ticketActions = (from: TicketStatus, actor: TicketActor): TicketAction[] =>
  (Object.keys(TICKET_FLOW) as TicketAction[]).filter((a) => nextTicketStatus(from, a, actor) !== null)

export const statusLabels: Record<TicketStatus, string> = {
  new: 'Waiting to be assigned', assigned: 'Assigned', accepted: 'Accepted', on_the_way: 'On the way', in_progress: 'Work started', on_hold: 'On hold', resolved: 'Fixed, please confirm', closed: 'Closed', cancelled: 'Cancelled',
}
/** Short forms for tables and boards. */
export const statusShort: Record<TicketStatus, string> = {
  new: 'New', assigned: 'Assigned', accepted: 'Accepted', on_the_way: 'On the way', in_progress: 'In progress', on_hold: 'On hold', resolved: 'Resolved', closed: 'Closed', cancelled: 'Cancelled',
}

/** The same in Hindi, in the words of the pages. */
export const statusHi: Record<TicketStatus, string> = {
  new: 'किसी को सौंपा जाना है', assigned: 'सौंपा गया', accepted: 'मान लिया', on_the_way: 'रास्ते में', in_progress: 'काम चल रहा है', on_hold: 'रुका हुआ', resolved: 'काम हो गया', closed: 'बंद', cancelled: 'रद्द',
}

/** The five stops a resident sees. */
export const TRACK = ['Raised', 'Assigned', 'On the way', 'Work started', 'Fixed'] as const
export const trackIndex = (s: TicketStatus): number =>
  ({ new: 0, assigned: 1, accepted: 1, on_the_way: 2, in_progress: 3, on_hold: 3, resolved: 4, closed: 4, cancelled: 0 })[s]

export interface Clock {
  /** Milliseconds until the deadline; negative once it has passed. */
  leftMs: number
  /** 0 when raised, 1 at the deadline. */
  used: number
  state: 'ok' | 'soon' | 'late' | 'paused' | 'done'
}

interface Timed {
  status: TicketStatus
  createdAt: Date
  resolveBy: Date
  heldAt: Date | null
  /** How far holds have moved the deadline, in milliseconds. See `heldAfterResume` in sla.ts. */
  heldMs: number
  resolvedAt: Date | null
}

/** The resolution clock. Time on hold does not count against the crew. */
export function resolveClock(t: Timed, now: number = present()): Clock {
  const start = t.createdAt.getTime()
  const deadline = t.resolveBy.getTime() + t.heldMs
  const at = t.resolvedAt ? t.resolvedAt.getTime() : t.heldAt ? t.heldAt.getTime() : now
  const leftMs = deadline - at
  const total = Math.max(1, deadline - start)
  const used = Math.min(1, Math.max(0, (at - start) / total))
  if (t.resolvedAt || t.status === 'cancelled') return { leftMs, used, state: 'done' }
  if (t.heldAt) return { leftMs, used, state: 'paused' }
  return { leftMs, used, state: leftMs < 0 ? 'late' : used > 0.75 ? 'soon' : 'ok' }
}

/** Escalation ladder: who hears about a complaint that is running late. */
export const ESCALATION: readonly { level: number; after: 'respond' | 'resolve' | 'resolve_x2'; tell: Role; label: string }[] = [
  { level: 1, after: 'respond', tell: 'supervisor', label: 'No response in time' },
  { level: 2, after: 'resolve', tell: 'admin', label: 'Past its deadline' },
  { level: 3, after: 'resolve_x2', tell: 'hq', label: 'Half as long again' },
]
