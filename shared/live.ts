import type { Role } from './roles'

/** The API's top-level areas. A live event names the areas whose data has just changed. */
export const AREAS = ['auth', 'me', 'gate', 'helpers', 'security', 'tickets', 'stock', 'assets', 'team', 'people', 'billing', 'expenses', 'community', 'amenities', 'society', 'org', 'care', 'reports'] as const
export type Area = (typeof AREAS)[number]

export interface LiveEvent {
  /** `refresh` only marks data stale. The others also drive something on screen. */
  type: 'refresh' | 'ring' | 'ring_end' | 'sos' | 'sos_end' | 'notify'
  orgId: string
  societyId: string | null
  touch: Area[]
  /** Who should receive it. Everyone in the society when absent. */
  to?: {
    roles?: readonly Role[]
    userIds?: string[]
    unitIds?: string[]
    /** With `unitIds`: only those who live there, not an owner who has let the flat. Use it for anything about the gate. */
    livingThere?: boolean
  }
  data?: Record<string, unknown>
}

export interface Listener {
  orgId: string
  societyId: string | null
  role: Role
  userId: string
  /** Every flat they belong to. Empty until the office has confirmed one. */
  unitIds: string[]
  /** The ones they live in, also where that is another society or another of their roles is on. */
  livesIn: string[]
}

/** Whether this listener may see the event. The server filters with it before anything leaves the building. */
export function receives(event: LiveEvent, who: Listener): boolean {
  const { to } = event
  // What is for somebody by name, and the bell of the flat they live in, finds them whatever the app is on.
  if (event.societyId === null && to?.userIds?.includes(who.userId)) return true
  if (to?.livingThere && to.unitIds?.some((u) => who.livesIn.includes(u))) return true
  if (event.orgId !== who.orgId) return false
  if (event.societyId !== null && who.role !== 'hq' && event.societyId !== who.societyId) return false
  // Whoever the office has not confirmed yet hears what is meant for them by name, and nothing of what goes on in the society.
  if (who.role === 'resident' && !who.unitIds.length) return Boolean(to?.userIds?.includes(who.userId))
  if (!to) return true
  return Boolean(to.roles?.includes(who.role) || to.userIds?.includes(who.userId) || (!to.livingThere && to.unitIds?.some((u) => who.unitIds.includes(u))))
}
