import type { LiveEvent } from '@shared/live'
import { Stream, type Handler, type LiveState } from './stream'

/** What the tabs of one person say to each other. */
type Told = { event: LiveEvent } | { state: LiveState } | { missed: true } | { ask: true }

/** A tab that is awake answers in a few milliseconds. */
const ANSWER_WITHIN = 1500

/** Locks exist only on https and on this computer. The people on a demo stage are not one person, and their server is in the page. */
export const canShare = (s: { framed: string | null; transport: { virtual: boolean } }): boolean =>
  !s.framed && !s.transport.virtual && typeof BroadcastChannel !== 'undefined' && typeof navigator !== 'undefined' && 'locks' in navigator

/**
 * All tabs of one person share one line to the server. A browser opens six connections to a server at most, unless it speaks HTTP/2, and a
 * line takes one of them for as long as its page is open: with six tabs nothing else would ever load.
 *
 * The tab that holds the lock has the line, and tells the others what it hears. When it is closed the browser gives the lock to the
 * next one. A phone may also put it to sleep with the lock in its hand, so the tab in front asks after it, and takes the lock if
 * there is no answer.
 */
export class SharedStream {
  private line = new Stream()
  private channel: BroadcastChannel | null = null
  private handlers = new Set<Handler>()
  private reopened = new Set<() => void>()
  private holds = false
  private letGo = () => {}
  /** This tab's place in the queue for the lock. Aborted when it is no longer wanted. */
  private place = new AbortController()
  private state: LiveState = 'joining'
  /** When the tab with the line last said something, or null if there has been no other. */
  private answered: number | null = null
  onState: (s: LiveState) => void = () => {}

  constructor(private who: string) {
    this.line.on((event) => this.tell({ event }))
    this.line.onReopen(() => this.tell({ missed: true }))
    this.line.onState = (state) => this.tell({ state })
  }

  on(h: Handler) {
    this.handlers.add(h)
    return () => void this.handlers.delete(h)
  }
  onReopen(h: () => void) {
    this.reopened.add(h)
    return () => void this.reopened.delete(h)
  }

  async open() {
    this.answered = null
    this.channel = new BroadcastChannel(`live ${this.who}`)
    this.channel.addEventListener('message', (m: MessageEvent<Told>) => {
      if ('ask' in m.data) return this.holds && this.say({ state: this.state })
      this.answered = Date.now()
      this.hear(m.data)
    })
    this.say({ ask: true })
    this.wait()
  }

  /** Stands in the queue for the lock, or takes it from a tab that sleeps. */
  private wait(take = false) {
    this.place.abort()
    const { signal } = (this.place = new AbortController())
    const since = Date.now()
    let granted = false
    navigator.locks
      .request(`live ${this.who}`, take ? { steal: true } : { signal }, () => {
        if (signal.aborted) return undefined
        this.holds = granted = true
        // A page that has just been opened has fetched everything anyway. One that has been listening to another may have missed something.
        this.line.missed = take || this.answered !== null || Date.now() - since > 2000
        void this.line.open()
        return new Promise<void>((done) => (this.letGo = done))
      })
      .catch(() => {
        /* another tab took it, or this one is closing */
      })
      .finally(() => {
        if (!granted) return
        this.holds = false
        this.line.close()
        if (!signal.aborted) this.wait()
      })
  }

  /** To the other tabs. */
  private say(told: Told) {
    this.channel?.postMessage(told) // oxlint-disable-line unicorn/require-post-message-target-origin -- a channel has none
  }
  private tell(told: Told) {
    this.hear(told)
    this.say(told)
  }
  private hear(told: Told) {
    if ('event' in told) this.handlers.forEach((h) => h(told.event))
    else if ('missed' in told) this.reopened.forEach((h) => h())
    else if ('state' in told) this.onState((this.state = told.state))
  }

  /** The network came or went. Whoever has the line opens it again. */
  again() {
    if (this.holds) this.line.again()
    else this.check()
  }
  check() {
    if (this.holds) return this.line.check()
    // A tab at the back can wait. When it comes to the front it asks.
    if (document.hidden) return
    const [{ signal }, asked] = [this.place, Date.now()]
    this.say({ ask: true })
    setTimeout(() => {
      if (!signal.aborted && !this.holds && (this.answered ?? 0) < asked) this.wait(true)
    }, ANSWER_WITHIN)
  }
  close() {
    this.place.abort()
    this.letGo()
    this.channel?.close()
    this.channel = null
    this.line.close()
  }
}
