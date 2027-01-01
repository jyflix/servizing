import { useQueryClient } from '@tanstack/react-query'
import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { LiveEvent } from '@shared/live'
import { useScope } from './api'
import { useWords } from './i18n'
import { refresh, refreshUrgent } from './refresh'
import { session } from './session'
import { canShare, SharedStream } from './sharedStream'
import { Stream, type Handler, type LiveState } from './stream'

type Line = Pick<Stream, 'on' | 'onReopen' | 'onState' | 'open' | 'again' | 'check' | 'close'>
const LiveContext = createContext<{ stream: Line; state: LiveState } | null>(null)

/** One live connection for the signed-in person. `who` changes when they switch hats, which reconnects. */
export function LiveProvider({ who, children }: { who: string; children: ReactNode }) {
  const stream = useMemo<Line>(() => (canShare(session) ? new SharedStream(who) : new Stream()), [who])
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
  }, [stream])
  const value = useMemo(() => ({ stream, state }), [stream, state])
  return (
    <LiveContext value={value}>
      <LiveRefresh />
      {children}
    </LiveContext>
  )
}

/** Refetches the areas an event names, and everything when the language changes. Put one inside every ApiProvider. */
export function LiveRefresh() {
  const live = use(LiveContext)
  const queryClient = useQueryClient()
  const scope = useScope()
  const { lang } = useWords()
  const before = useRef(lang)
  // Some of what is here came with words of the server's own, in the language it was asked in.
  useEffect(() => {
    if (before.current === lang) return
    before.current = lang
    refresh(queryClient)
  }, [lang, queryClient])
  const open = live?.state === 'live'
  const opened = useRef(open)
  useEffect(() => {
    if (!open || opened.current) return
    opened.current = true
    refreshUrgent(queryClient)
  }, [open, queryClient])
  useEffect(() => {
    if (!live) return
    const offs = [
      live.stream.on((e) => {
        if (scope && e.societyId && e.societyId !== scope) return
        refresh(queryClient, e.touch)
        // Head office's page counts what every society's own first page counts.
        if (e.touch.includes('society')) refresh(queryClient, ['org'])
      }),
      live.stream.onReopen(() => refresh(queryClient)),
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
