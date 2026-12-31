import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type PointerEvent } from 'react'
import { now } from './clock'

const tickers = new Map<number, { listeners: Set<() => void>; timer: ReturnType<typeof setInterval>; now: number }>()

/** The time, updated every `ms`. All users of the same rate share one timer. */
export function useNow(ms = 1000): number {
  const subscribe = useCallback(
    (l: () => void) => {
      let t = tickers.get(ms)
      if (!t) {
        const made = { listeners: new Set<() => void>(), now: now(), timer: setInterval(() => { made.now = now(); made.listeners.forEach((f) => f()) }, ms) }
        t = made
        tickers.set(ms, t)
      }
      t.now = now()
      t.listeners.add(l)
      return () => {
        t.listeners.delete(l)
        if (!t.listeners.size) {
          clearInterval(t.timer)
          tickers.delete(ms)
        }
      }
    },
    [ms],
  )
  return useSyncExternalStore(subscribe, () => tickers.get(ms)?.now ?? roundNow(ms))
}
const roundNow = (ms: number) => Math.floor(now() / ms) * ms

export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (l: () => void) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', l)
      return () => m.removeEventListener('change', l)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}
/** Room for a sidebar and two columns. */
export const useWide = (): boolean => useMedia('(min-width: 900px)')
export const useCalm = (): boolean => useMedia('(prefers-reduced-motion: reduce)')

/** Waits before showing a skeleton, so quick answers never flash one. */
export function useSlow(waiting: boolean, after = 200): boolean {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!waiting) {
      setSlow(false)
      return
    }
    const t = setTimeout(() => setSlow(true), after)
    return () => clearTimeout(t)
  }, [waiting, after])
  return waiting && slow
}

/** The value once typing has paused. */
export function useSettled<T>(value: T, ms = 250): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return settled
}

/**
 * For a button that has to be held or pulled. A screen reader, a voice ("tap SOS") or a switch can do neither: all they have is a click,
 * and no finger or mouse has been near the button just before it. That click does it at once.
 */
export function useAssistedClick(run: () => void) {
  const touched = useRef(-Infinity)
  const note = (e: PointerEvent) => void (touched.current = e.timeStamp)
  return { onPointerDownCapture: note, onPointerUpCapture: note, onClick: (e: MouseEvent) => void (e.timeStamp - touched.current > 700 && run()) }
}

/** State remembered on this device. Falls back to memory when storage is blocked. */
export function useStored<T>(key: string, initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw === null ? initial : (JSON.parse(raw) as T)
    } catch {
      return initial
    }
  })
  const set = useCallback(
    (next: T) => {
      setValue(next)
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        /* storage blocked */
      }
    },
    [key],
  )
  return [value, set]
}
