import { useQuery } from '@tanstack/react-query'
import { createContext, use, type ReactNode } from 'react'
import { oneRoleOnly } from '@shared/joining'
import { can, type Permission } from '@shared/roles'
import { isSignedOut, useApi, type Out } from '@/lib/api'
import { useMedia } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'

export type MeData = Out['me']['get']
type Active = NonNullable<MeData['active']>
type Society = NonNullable<MeData['society']>

const MeContext = createContext<MeData | null>(null)
export const MeProvider = ({ me, children }: { me: MeData; children: ReactNode }) => <MeContext value={me}>{children}</MeContext>

export interface MeNow extends MeData {
  active: Active
  can: (p: Permission) => boolean
}
/** The signed-in person in the hat they are wearing. Safe anywhere inside a role's pages. */
export function useMe(): MeNow {
  const me = use(MeContext)
  if (!me?.active) throw new Error('useMe is only for pages inside a role')
  const active = me.active
  // A child may have a phone, but a grown-up answers the gate and says who belongs to the family. The server says the same.
  return { ...me, active, can: (p) => can(active.role, p, active.committee) && !(me.child && p === 'gate.approve') }
}
/** The society being worked in. Head office gets the one it has opened. */
export function useSociety(): Society {
  const me = use(MeContext)
  if (!me?.society) throw new Error('No society is open here')
  return me.society
}

/** Whether the window has the room that something needs with letters of the usual size. With larger ones, which a person can choose, it needs more. */
export function useRoom(px: number): boolean {
  const { largeText } = useMe().user
  return useMedia(`(min-width: ${Math.round(largeText ? px * 1.18 : px)}px)`)
}

/** Whether a number alone lets somebody in. Without a text service it does not: they need a joining link, and later their PIN. */
export const useCodes = (): boolean => useQuery(useApi().auth.status.queryOptions(undefined, { staleTime: Infinity })).data?.canSendCodes ?? true

/** For somebody who came in with a joining link and has another role by now: what opens that, and a PIN. Null for everybody else. */
export function useOneRoleOnly(): string | null {
  const me = useMe()
  const codes = useCodes()
  const { t } = useWords()
  return me.viaLink && me.hats.length > 1 ? t(...oneRoleOnly(me.user.hasPin || codes)) : null
}

export function useMeQuery() {
  const api = useApi()
  // Somebody who is not signed in is told so at once, and nobody asks a second time.
  return useQuery(api.me.get.queryOptions(undefined, { staleTime: 60_000, retry: (n, e) => n < 1 && !isSignedOut(e) }))
}
