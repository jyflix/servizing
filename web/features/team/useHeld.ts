import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { haptic } from '@/lib/haptics'

/** How long a tap can be taken back. Nobody else hears of it before that. */
export const UNDO_MS = 6000

export interface Held<T> {
  value: T
  /** Sent, and waiting for the list to come back with it. */
  sent: boolean
}

/**
 * Answers given with one tap that cannot be taken back once they have gone out: each waits a few seconds first, so a slip of
 * the thumb costs nothing. `scope` is what the taps belong to, such as a day; changing it, leaving the page or locking the phone
 * sends whatever still waits, because none of those is a change of mind.
 */
export function useHeld<T>(scope: string, send: (key: string, value: T) => Promise<unknown>) {
  const cache = useQueryClient()
  const [held, setHeld] = useState<Record<string, Held<T>>>({})
  const timers = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; value: T; send: typeof send }>())
  const run = useRef(send)
  run.current = send
  const drop = useCallback((key: string) => setHeld((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== key))), [])

  const commit = useCallback(
    (key: string) => {
      const h = timers.current.get(key)
      if (!h) return
      clearTimeout(h.timer)
      timers.current.delete(key)
      setHeld((x) => (x[key] ? { ...x, [key]: { ...x[key], sent: true } } : x))
      void h.send(key, h.value).then((ok) => {
        if (!ok) return drop(key)
        // Leaving sends this and opens the next page at the same moment. What that page is reading for the first time may be from just
        // before, and nothing makes it read again by itself.
        for (const q of cache.getQueryCache().findAll({ fetchStatus: 'fetching', predicate: (x) => x.state.data === undefined })) void Promise.resolve(q.promise).catch(() => {}).then(() => cache.invalidateQueries({ queryKey: q.queryKey, exact: true }))
      })
    },
    [cache, drop],
  )

  useEffect(() => {
    const flush = () => [...timers.current.keys()].forEach(commit)
    const hidden = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      flush()
      setHeld({})
    }
  }, [commit, scope])

  return {
    held,
    /** Forgets a sent answer once the list shows it. */
    drop,
    hold: (key: string, value: T) => {
      haptic('light')
      const before = timers.current.get(key)
      if (before) clearTimeout(before.timer)
      timers.current.set(key, { value, send: run.current, timer: setTimeout(() => commit(key), UNDO_MS) })
      setHeld((x) => ({ ...x, [key]: { value, sent: false } }))
    },
    undo: (key: string) => {
      haptic('tap')
      const h = timers.current.get(key)
      if (h) clearTimeout(h.timer)
      timers.current.delete(key)
      drop(key)
    },
  }
}
