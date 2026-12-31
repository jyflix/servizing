import { receives, type LiveEvent, type Listener } from '@shared/live'
import type { Bus } from './bus'

/** People with a screen open right now, so the gate can tell a quiet flat from an unreachable one. */
export class Presence {
  private counts = new Map<string, number>()
  add(userId: string): void {
    this.counts.set(userId, (this.counts.get(userId) ?? 0) + 1)
  }
  remove(userId: string): void {
    const n = (this.counts.get(userId) ?? 1) - 1
    if (n <= 0) this.counts.delete(userId)
    else this.counts.set(userId, n)
  }
  has(userId: string): boolean {
    return this.counts.has(userId)
  }
}
export const presence = new Presence()

const HEARTBEAT_MS = 20_000
/** How many beats pass between checks that this person may still listen. */
const CHECK_EVERY = 6

/**
 * A server-sent event stream of everything this person may see. Works over HTTP and inside the browser demo alike.
 * `again` says who is listening now: it is asked when something about this person changes and every few minutes, so a flat that
 * has just been added is heard at once, and someone who has been suspended or signed out stops hearing anything.
 */
export function liveResponse(bus: Bus, listener: Listener, again: () => Promise<Listener | null>): Response {
  let who = listener
  const encoder = new TextEncoder()
  let stop = () => {}
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          stop()
        }
      }
      const check = () =>
        again().then(
          (now) => (now ? (who = now) : stop()),
          (error: unknown) => console.error('could not check a live listener', error),
        )
      const unsubscribe = bus.subscribe((event: LiveEvent) => {
        // Who else hears of it stays here. For a notice to every flat, that list would also be most of what is sent.
        const { to: _to, ...told } = event
        if (receives(event, who)) send(`data: ${JSON.stringify(told)}\n\n`)
        if (event.touch.includes('me') && event.to?.userIds?.includes(who.userId)) void check()
      })
      let beats = 0
      const beat = setInterval(() => {
        send(': still here\n\n')
        if (++beats % CHECK_EVERY === 0) void check()
      }, HEARTBEAT_MS)
      presence.add(who.userId)
      let stopped = false
      stop = () => {
        if (stopped) return
        stopped = true
        unsubscribe()
        clearInterval(beat)
        presence.remove(who.userId)
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }
      send('retry: 3000\nevent: hello\ndata: {}\n\n')
    },
    cancel() {
      stop()
    },
  })
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' },
  })
}
