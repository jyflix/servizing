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
  to?: { roles?: readonly Role[]; userIds?: string[]; unitIds?: string[] }
  data?: Record<string, unknown>
}

export interface Listener {
  orgId: string
  societyId: string | null
  role: Role
  userId: string
  unitIds: string[]
}

/** Whether this listener may see the event. The server filters with it before anything leaves the building. */
export function receives(event: LiveEvent, who: Listener): boolean {
  if (event.orgId !== who.orgId) return false
  if (event.societyId !== null && who.role !== 'hq' && event.societyId !== who.societyId) return false
  if (!event.to) return true
  return Boolean(
    event.to.roles?.includes(who.role) || event.to.userIds?.includes(who.userId) || event.to.unitIds?.some((u) => who.unitIds.includes(u)),
  )
}
