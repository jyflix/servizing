import type { LiveEvent } from '@shared/live'
import { authHeaders, session } from './session'

export type LiveState = 'live' | 'joining' | 'offline'
export type Handler = (event: LiveEvent) => void

/** The server says something every 20 seconds. After this much silence the line is dead, whatever the phone thinks. */
const SILENCE = 50_000
/** A line that was opened while the signal was gone may never get an answer, even when the signal is back. */
const UNANSWERED = 20_000

/** One line to the server: what it says is passed on, and a line that breaks is opened again. */
export class Stream {
  private handlers = new Set<Handler>()
  private reopened = new Set<() => void>()
  private stop: AbortController | null = null
  private tries = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  /** When something last came in, and whether anything has since the line was opened. */
  private heard = 0
  private answered = false
  /** Set by whoever knows that something was said before this line was open. */
  missed = false
  onState: (s: LiveState) => void = () => {}

  on(h: Handler) {
    this.handlers.add(h)
    return () => void this.handlers.delete(h)
  }
  /** After a gap in the connection something may have been missed. */
  onReopen(h: () => void) {
    this.reopened.add(h)
    return () => void this.reopened.delete(h)
  }

  async open() {
    clearTimeout(this.timer)
    this.stop?.abort()
    const stop = (this.stop = new AbortController())
    this.onState(this.tries ? 'offline' : 'joining')
    this.heard = Date.now()
    this.answered = false
    try {
      const res = await session.transport.fetch('/api/live', { headers: authHeaders(), signal: stop.signal })
      if (res.status === 401) return
      if (!res.ok || !res.body) throw new Error(`live ${res.status}`)
      this.answered = true
      const reader = res.body.getReader()
      stop.signal.addEventListener('abort', () => void reader.cancel().catch(() => {}))
      const decoder = new TextDecoder()
      let buffer = ''
      if (this.tries || this.missed) this.reopened.forEach((h) => h())
      this.tries = 0
      this.missed = false
      this.onState('live')
      for (;;) {
        const { value, done } = await reader.read()
        if (done || stop.signal.aborted) break
        this.heard = Date.now()
        buffer += decoder.decode(value, { stream: true })
        let cut: number
        while ((cut = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, cut)
          buffer = buffer.slice(cut + 2)
          if (block.startsWith('data: ')) {
            const event = JSON.parse(block.slice(6)) as LiveEvent
            this.handlers.forEach((h) => h(event))
          }
        }
      }
    } catch {
      /* fall through to retry */
    }
    if (stop.signal.aborted) return
    this.tries++
    this.onState('offline')
    this.timer = setTimeout(() => void this.open(), Math.min(15_000, 600 * 2 ** Math.min(this.tries, 5)))
  }
  /** The line may be gone. Opening it again also fetches what was missed in between. */
  again() {
    this.tries ||= 1
    void this.open()
  }
  /** A phone that went from wifi to mobile data, or slept in a pocket, is not told that its line is dead. */
  check() {
    if (Date.now() - this.heard > (this.answered ? SILENCE : UNANSWERED)) this.again()
  }
  close() {
    clearTimeout(this.timer)
    this.stop?.abort()
    this.tries = 0
  }
}
