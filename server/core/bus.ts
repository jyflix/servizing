import type { LiveEvent } from '@shared/live'

type Handler = (event: LiveEvent) => void

/** In-process fan-out. `relay` lets several server instances share events through Postgres NOTIFY. */
export class Bus {
  private handlers = new Set<Handler>()
  relay?: (event: LiveEvent) => void

  subscribe(handler: Handler): () => void {
    this.handlers.add(handler)
    return () => this.handlers.delete(handler)
  }

  /** Delivers to listeners on this instance only. */
  deliver(event: LiveEvent): void {
    for (const h of this.handlers) {
      try {
        h(event)
      } catch (error) {
        console.error('live handler failed', error)
      }
    }
  }

  publish(event: LiveEvent): void {
    this.deliver(event)
    this.relay?.(event)
  }

  get size(): number {
    return this.handlers.size
  }
}
