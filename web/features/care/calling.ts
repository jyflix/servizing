import { TRPCClientError } from '@trpc/client'
import { useSyncExternalStore } from 'react'
import { HOUR, MINUTE } from '@shared/time'
import { SOS_STANDS_MS, type SosKind } from '@shared/visits'
import type { Out } from '@/lib/api'
import { haptic } from '@/lib/haptics'
import { session } from '@/lib/session'
import { newTap } from '@/lib/tap'

type Alert = Out['care']['raiseSos']

/** An alert that has had no answer for this long may not have got through. In a lift the phone can go on hoping for a minute. */
export const PATIENCE_MS = 6000
export const AGAIN_MS = 5000
/** Between holding the button and the call going out, for whoever did not mean it. */
export const UNDO_MS = 5000

/** Where help is to come: in which of somebody's roles they press, and to which flat. What is left out, the server goes by what the app is on. */
export interface Place {
  role?: string
  unitId?: string | null
}
/** One press: whose it is, and when by the clock of this phone. */
export interface Press extends Place {
  kind: SosKind
  tap: string
  at: number
  who: string
  /** Not while the seconds run in which it can still be taken back. */
  sure: boolean
}
/** Somebody has pressed SOS, and it is not known yet whether anybody has heard it. */
export interface Call extends Press {
  /** It did not get out of this phone at the first try. `why` is what the server said, if it was reached. */
  failed: { why: string } | null
  sending: boolean
}
interface Line {
  raise: (press: Press) => Promise<Alert>
  /** Shows the alert on this phone. The call is over once that has been done. */
  arrived: (alert: Alert) => unknown
}

let call: Call | null = null
let line: Line | null = null
let next: ReturnType<typeof setTimeout> | undefined
/** The last press, until its alert has been on this screen. Any other answer comes late, and by then the alert it speaks of may be over. */
let unseen: string | null = null
/** One that was never sent, and that is too old to be sent now. It stays on the shelf until somebody has been told. */
let missed: Press | null = null
/** Who has this page open, once that is known. */
let owner: string | null = null
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())
function set(to: Call | null): void {
  call = to
  if (!to) clearTimeout(next)
  changed()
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
function read(text: string | null): Press | null {
  try {
    return JSON.parse(text ?? 'null') as Press | null
  } catch {
    return null
  }
}
function shelved(): Press | null {
  if (session.framed) return null
  try {
    return read(localStorage.getItem(SHELF))
  } catch {
    return null
  }
}

/**
 * The button has been held, and the seconds begin to run. It is kept from here on, and not only once they are over: if the phone gives up
 * before that, help was still wanted.
 */
export function getReady(who: string, place: Place, kind: SosKind = 'other'): Press {
  const press: Press = { kind, role: place.role, unitId: place.unitId, who, tap: newTap(), at: Date.now(), sure: false }
  shelve(press)
  return press
}
/** What is wrong, or where they are, said while the seconds run. */
export function correct(press: Press, what: Place & { kind?: SosKind }): Press {
  const now = { ...press, ...what }
  shelve(now)
  return now
}
/** They have thought better of it in time. */
export const forget = (): void => shelve(null)
/** One whose seconds were still running when the page was loaded anew. */
export function halfWay(who: string): Press | null {
  const press = shelved()
  return press && !press.sure && press.who === who && Date.now() - press.at < UNDO_MS ? press : null
}

/**
 * One press, one call for help. It belongs to no page: it goes on trying whatever is open, also after the page was loaded anew, until it
 * is known to have got through or help is no longer wanted. Every try carries the same number, so that however many of them arrive, and
 * however late, they are one alert, and one that has been dealt with is not raised a second time. The next press is a new call.
 */
export function callForHelp(press: Press): void {
  const meant = { ...press, at: Date.now(), sure: true }
  shelve(meant)
  begin(meant, null)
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

/** Goes on with what the page before this one left behind. */
function takeUp(): void {
  const press = call ? null : shelved()
  if (!press) return
  // Somebody may have put the clock back since.
  const age = Math.abs(Date.now() - press.at)
  if (press.sure) {
    // It says at once what is true: nobody has been told.
    if (age < SOS_STANDS_MS) begin(press, { why: '' })
    else if (age < 12 * HOUR) missed = press
    else shelve(null)
    changed()
    return
  }
  // Held, and then the page was gone before the seconds were over. Whoever does not mean it says so with the button, and that clears the shelf.
  if (age < UNDO_MS) setTimeout(takeUp, UNDO_MS - age + 500)
  else if (age < MINUTE) callForHelp(press)
  else if (age < 12 * HOUR) missed = press
  else shelve(null)
  changed()
}

/** The way to the server and back, as soon as the app has one. A call that was still trying when the page was closed goes on from here. */
export function openLine(to: Line): () => void {
  line = to
  takeUp()
  let join: ReturnType<typeof setTimeout> | undefined
  const elsewhere = (e: StorageEvent) => {
    if (e.key !== SHELF) return
    clearTimeout(join)
    if (e.newValue !== null) {
      // Somebody has pressed in another window of the same browser. If it has not got through from there in its first seconds, this one says so
      // as well and tries too: the other may have been closed by then, and however many of them try, it is one alert.
      const press = read(e.newValue)
      if (press && !call && (!owner || press.who === owner)) join = setTimeout(takeUp, inTime(press))
    }
    // It got through there, or help is no longer wanted. But whoever only thought better of pressing there has said nothing about this one.
    else if (call && read(e.oldValue)?.sure === false) shelve(call)
    else if (call) stopCalling(true)
  }
  // In a window that lies behind another one the clock hardly runs. Whoever brings it to the front reads what is true now.
  const inFront = () => {
    const press = call ? null : shelved()
    if (press && (!owner || press.who === owner) && Date.now() - press.at > inTime(press)) takeUp()
  }
  window.addEventListener('storage', elsewhere)
  window.addEventListener('visibilitychange', inFront)
  return () => {
    clearTimeout(join)
    window.removeEventListener('storage', elsewhere)
    window.removeEventListener('visibilitychange', inFront)
  }
}
/** As long as it takes until the window in which somebody has pressed must have sent it. */
const inTime = (press: Press): number => (press.sure ? PATIENCE_MS : UNDO_MS) + 1000

/**
 * Who is using this phone now. A call somebody else pressed on it ends here. Returns when this person's own call was pressed that never
 * got out and is too old to go out now: once, because that has to be said and not sent.
 */
export function callsOf(who: string | null): number | null {
  owner = who
  if (call && call.who !== who) {
    // Whoever has been signed out in the middle of it goes on reading that nobody was told.
    if (!who) missed = call
    stopCalling(true)
  }
  if (!who || !missed) return null
  const at = missed.who === who ? missed.at : null
  missed = null
  shelve(null)
  changed()
  return at
}

/** What the server says when it has no such place for this person. Anything else has nothing to do with where they are. */
const NOT_THERE = ['NOT_FOUND', 'FORBIDDEN', 'BAD_REQUEST']

function attempt(): void {
  if (!call || !line || call.sending) return
  const { tap } = call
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
  raise(call).then(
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
    (e: unknown) => {
      clearTimeout(late)
      const no = e instanceof TRPCClientError && e.data ? (e as { message: string; data: { code?: string } }) : null
      // They have moved since, or lost that role. Then the place the app is on is better than none, and better than being told so.
      if (no && open && call?.tap === tap && (call.role || call.unitId) && NOT_THERE.includes(no.data.code ?? '')) {
        open = false
        set({ ...call, role: undefined, unitId: undefined, sending: false })
        shelve(call)
        return attempt()
      }
      // What the server itself says is worth reading. A line that is dead needs no more words than that.
      lost(no?.message ?? '')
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

const watch = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const calling = (): Call | null => call
export const useCall = (): Call | null => useSyncExternalStore(watch, calling)
/** When a call was pressed that was never sent and is not going to be. For a page that does not know yet who is asking. */
export const useMissed = (): number | null => useSyncExternalStore(watch, () => missed?.at ?? null)
