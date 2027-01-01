import { TRPCClientError } from '@trpc/client'
import { useSyncExternalStore } from 'react'
import { HOUR } from '@shared/time'
import { SOS_STANDS_MS, type SosKind } from '@shared/visits'
import type { Out } from '@/lib/api'
import { haptic } from '@/lib/haptics'
import { session } from '@/lib/session'
import { newTap } from '@/lib/tap'

type Alert = Out['care']['raiseSos']

/** An alert that has had no answer for this long may not have got through. In a lift the phone can go on hoping for a minute. */
export const PATIENCE_MS = 6000
export const AGAIN_MS = 5000

/** One press: whose it was, and when by the clock of this phone. */
interface Press {
  kind: SosKind
  tap: string
  at: number
  who: string
}
/** Somebody has pressed SOS, and it is not known yet whether anybody has heard it. */
export interface Call extends Press {
  /** It did not get out of this phone at the first try. `why` is what the server said, if it was reached. */
  failed: { why: string } | null
  sending: boolean
}
interface Line {
  raise: (kind: SosKind, tap: string) => Promise<Alert>
  /** Shows the alert on this phone. The call is over once that has been done. */
  arrived: (alert: Alert) => unknown
}

let call: Call | null = null
let line: Line | null = null
let next: ReturnType<typeof setTimeout> | undefined
/** The last press, until its alert has been on this screen. Any other answer comes late, and by then the alert it speaks of may be over. */
let unseen: string | null = null
/** One that was never sent, and that is too old to be sent now. */
let missed: Press | null = null
const listeners = new Set<() => void>()
function set(to: Call | null): void {
  call = to
  if (!to) clearTimeout(next)
  listeners.forEach((l) => l())
}
const again = () => attempt()

/**
 * The call as this phone keeps it. Without a signal people close the app and open it again, and a phone that is short of memory does so
 * by itself. On the stage of the demo several people share one shelf, so nothing is put on it there.
 */
const SHELF = 'sos-call'
function shelve(press: Press | null): void {
  if (session.framed) return
  try {
    if (press) localStorage.setItem(SHELF, JSON.stringify(press))
    else localStorage.removeItem(SHELF)
  } catch {
    /* storage is blocked */
  }
}
function shelved(): Press | null {
  if (session.framed) return null
  try {
    return JSON.parse(localStorage.getItem(SHELF) ?? 'null') as Press | null
  } catch {
    return null
  }
}

/**
 * One press, one call for help. It belongs to no page: it goes on trying whatever is open, also after the page was loaded anew, until it
 * is known to have got through or help is no longer wanted. Every try carries the same number, so that however many of them arrive, and
 * however late, they are one alert, and one that has been dealt with is not raised a second time. The next press is a new call.
 */
export function callForHelp(kind: SosKind, who: string): void {
  const press = { kind, who, tap: newTap(), at: Date.now() }
  shelve(press)
  begin(press, null)
}
function begin(press: Press, failed: Call['failed']): void {
  unseen = press.tap
  window.addEventListener('online', again)
  set({ ...press, failed, sending: false })
  attempt()
}

/** Help is not wanted any more, or (`known`) it has been seen by another way that the call has got through. */
export function stopCalling(known = false): void {
  if (known) unseen = null
  window.removeEventListener('online', again)
  if (call) shelve(null)
  set(null)
}

/**
 * The way to the server and back, as soon as the app has one. A call that was still trying when the page was closed goes on from here,
 * and says at once what is true: nobody has been told.
 */
export function openLine(to: Line): () => void {
  line = to
  const press = call ? null : shelved()
  if (press) {
    const age = Date.now() - press.at
    if (age < SOS_STANDS_MS) begin(press, { why: '' })
    else {
      shelve(null)
      if (age < 12 * HOUR) missed = press
    }
  }
  // Another window of the same browser got it through, or was told that help is no longer wanted.
  const elsewhere = (e: StorageEvent) => {
    if (call && e.key === SHELF && e.newValue === null) stopCalling(true)
  }
  window.addEventListener('storage', elsewhere)
  return () => window.removeEventListener('storage', elsewhere)
}

/**
 * Who is using this phone now. A call somebody else pressed on it ends here. Returns when this person's own call was pressed that never
 * got out and is too old to go out now: once, because that has to be said and not sent.
 */
export function callsOf(who: string | null): number | null {
  if (call && call.who !== who) stopCalling(true)
  const at = missed?.who === who ? missed.at : null
  if (who) missed = null
  return at
}

function attempt(): void {
  if (!call || !line || call.sending) return
  const { tap, kind } = call
  const { raise, arrived } = line
  clearTimeout(next)
  set({ ...call, sending: true })
  let open = true
  const lost = (why: string) => {
    if (!open || call?.tap !== tap) return
    open = false
    haptic('warn')
    next = setTimeout(again, AGAIN_MS)
    set({ ...call, sending: false, failed: { why } })
  }
  const late = setTimeout(() => lost(''), PATIENCE_MS)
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
      lost(e instanceof TRPCClientError && e.data ? e.message : '')
    },
  )
}

/**
 * Whether one of this person's open alerts is what came of the call, when its own answer never arrived. An older one is not: it was there
 * before the press. Each clock is only compared with itself, because that of a phone can be wrong.
 */
export function heard(c: Pick<Call, 'at'>, open: readonly { mine: boolean; createdAt: Date }[], server: Date, read: number): boolean {
  return read > c.at && open.some((a) => a.mine && server.getTime() - a.createdAt.getTime() < read - c.at + 2000)
}

export const calling = (): Call | null => call
export const useCall = (): Call | null =>
  useSyncExternalStore((l) => {
    listeners.add(l)
    return () => void listeners.delete(l)
  }, calling)
