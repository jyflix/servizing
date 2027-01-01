import { TRPCClientError } from '@trpc/client'
import { useSyncExternalStore } from 'react'
import type { SosKind } from '@shared/visits'
import type { Out } from '@/lib/api'
import { haptic } from '@/lib/haptics'
import { newTap } from '@/lib/tap'

type Alert = Out['care']['raiseSos']

/** An alert that has had no answer for this long may not have got through. In a lift the phone can go on hoping for a minute. */
export const PATIENCE_MS = 6000
export const AGAIN_MS = 5000

/** Somebody has pressed SOS, and it is not known yet whether anybody has heard it. */
export interface Call {
  kind: SosKind
  /** It did not get out of this phone at the first try. `why` is what the server said, if it was reached. */
  failed: { why: string } | null
  sending: boolean
}
interface How {
  raise: (kind: SosKind, tap: string) => Promise<Alert>
  /** Shows the alert on this phone. The call is over once that has been done. */
  arrived: (alert: Alert) => unknown
}

let call: (Call & { tap: string }) | null = null
let how: How | null = null
let next: ReturnType<typeof setTimeout> | undefined
/** The last press, until its alert has been on this screen. Any other answer comes late, and by then the alert it speaks of may be over. */
let unseen: string | null = null
const listeners = new Set<() => void>()
function set(to: typeof call): void {
  call = to
  if (!to) clearTimeout(next)
  listeners.forEach((l) => l())
}
const again = () => attempt()

/**
 * One press, one call for help. It belongs to no page: it goes on trying whatever is open, until it is known to have got through or
 * help is no longer wanted. Every try carries the same number, so that however many of them arrive, and however late, they are one
 * alert, and one that has been dealt with is not raised a second time. The next press is a new call.
 */
export function callForHelp(kind: SosKind, by: How): void {
  how = by
  unseen = newTap()
  window.addEventListener('online', again)
  set({ kind, tap: unseen, failed: null, sending: false })
  attempt()
}

/** Help is not wanted any more, or (`known`) it has been seen by another way that the call has got through. */
export function stopCalling(known = false): void {
  if (known) unseen = null
  window.removeEventListener('online', again)
  set(null)
}

function attempt(): void {
  if (!call || !how || call.sending) return
  const { tap, kind } = call
  const { raise, arrived } = how
  clearTimeout(next)
  set({ ...call, sending: true })
  let open = true
  const missed = (why: string) => {
    if (!open || call?.tap !== tap) return
    open = false
    haptic('warn')
    next = setTimeout(again, AGAIN_MS)
    set({ ...call, sending: false, failed: { why } })
  }
  const late = setTimeout(() => missed(''), PATIENCE_MS)
  raise(kind, tap).then(
    async (alert) => {
      clearTimeout(late)
      open = false
      // An alert that is still open, the page hears of from the server in any case. One that is over must not end a newer call.
      if (unseen !== tap) return
      unseen = null
      if (call?.tap === tap) haptic('yes')
      // Also when it is no longer wanted: people are on their way, and only an alert that is shown can be taken back.
      await arrived(alert)
      if (call?.tap === tap) stopCalling()
    },
    // What the server itself says is worth reading. A line that is dead needs no more words than that.
    (e: unknown) => {
      clearTimeout(late)
      missed(e instanceof TRPCClientError && e.data ? e.message : '')
    },
  )
}

export const calling = (): Call | null => call
export const useCall = (): Call | null =>
  useSyncExternalStore((l) => {
    listeners.add(l)
    return () => void listeners.delete(l)
  }, calling)
