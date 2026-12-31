import { useQueryClient } from '@tanstack/react-query'
import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { LiveEvent } from '@shared/live'
import { useScope } from './api'
import { authHeaders, session } from './session'

export type LiveState = 'live' | 'joining' | 'offline'
type Handler = (event: LiveEvent) => void

/** The server says something every 20 seconds. After this much silence the line is dead, whatever the phone thinks. */
const SILENCE = 50_000

export class Stream {
  private handlers = new Set<Handler>()
  private reopened = new Set<() => void>()
  private stop: AbortController | null = null
  private tries = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  /** When something last came in. */
  private heard = 0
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
    try {
      const res = await session.transport.fetch('/api/live', { headers: authHeaders(), signal: stop.signal })
      if (res.status === 401) return
      if (!res.ok || !res.body) throw new Error(`live ${res.status}`)
      const reader = res.body.getReader()
      stop.signal.addEventListener('abort', () => void reader.cancel().catch(() => {}))
      const decoder = new TextDecoder()
      let buffer = ''
      if (this.tries) this.reopened.forEach((h) => h())
      this.tries = 0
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
    if (Date.now() - this.heard > SILENCE) this.again()
  }
  close() {
    clearTimeout(this.timer)
    this.stop?.abort()
    this.tries = 0
  }
}

const LiveContext = createContext<{ stream: Stream; state: LiveState } | null>(null)

/** One live connection for the signed-in person. `who` changes when they switch hats, which reconnects. */
export function LiveProvider({ who, children }: { who: string; children: ReactNode }) {
  const stream = useMemo(() => new Stream(), [])
  const [state, setState] = useState<LiveState>('joining')
  useEffect(() => {
    stream.onState = setState
    void stream.open()
    const again = () => stream.again()
    const check = () => stream.check()
    const seen = () => document.hidden || stream.check()
    const timer = setInterval(check, 10_000)
    window.addEventListener('online', again)
    window.addEventListener('offline', again)
    document.addEventListener('visibilitychange', seen)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', again)
      window.removeEventListener('offline', again)
      document.removeEventListener('visibilitychange', seen)
      stream.close()
    }
  }, [stream, who])
  const value = useMemo(() => ({ stream, state }), [stream, state])
  return (
    <LiveContext value={value}>
      <LiveRefresh />
      {children}
    </LiveContext>
  )
}

/** Refetches the areas an event names. Put one inside every ApiProvider. */
export function LiveRefresh() {
  const live = use(LiveContext)
  const queryClient = useQueryClient()
  const scope = useScope()
  useEffect(() => {
    if (!live) return
    const offs = [
      live.stream.on((e) => {
        if (scope && e.societyId && e.societyId !== scope) return
        for (const area of e.touch) void queryClient.invalidateQueries({ queryKey: [[area]] })
        // Head office's page counts what every society's own first page counts.
        if (e.touch.includes('society')) void queryClient.invalidateQueries({ queryKey: [['org']] })
      }),
      live.stream.onReopen(() => void queryClient.invalidateQueries()),
    ]
    return () => offs.forEach((off) => off())
  }, [live, queryClient, scope])
  return null
}

/** Runs the handler for live events of one type. */
export function useLive(type: LiveEvent['type'], handler: Handler): void {
  const live = use(LiveContext)
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })
  useEffect(() => live?.stream.on((e) => e.type === type && latest.current(e)), [live, type])
}
export const useLiveState = (): LiveState => use(LiveContext)?.state ?? 'joining'
