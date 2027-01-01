import { useIsPresent } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type PointerEvent, type RefObject } from 'react'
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
/** A phone on its side, like `sideways:` in the styles. */
export const useSideways = (): boolean => useMedia('(orientation: landscape) and (max-height: 32rem)')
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

/** How often somebody has touched the screen, pressed a key or gone back. */
let doings = 0
if (typeof window !== 'undefined') for (const what of ['pointerdown', 'keydown', 'popstate']) window.addEventListener(what, () => void doings++, { capture: true, passive: true })

const panels = () => [...document.querySelectorAll<HTMLDialogElement>('dialog[open]:not([data-by-itself], [data-leaving])')]

/**
 * For an answer that can be long on its way. Take `left = since()` with the tap, and ask `left()` when it comes: whether they have gone on
 * to something else by then. That is when they have left the page, closed the panel (`open`, where this stands outside of it) or opened
 * another one over it. What has gone by itself, like a card that is dealt with, nobody has left. Several changes after one tap are one tap:
 * take it once, before the first.
 */
export function useLeft(open = true): () => () => boolean {
  const on = useIsPresent() && open
  // The same panel opened again is another one.
  const at = useRef({ on })
  useLayoutEffect(() => {
    if (!on) return
    const now = { on: true as boolean }
    at.current = now
    return () => void (now.on = false)
  }, [on])
  return useCallback(() => {
    const then = at.current
    const asked = { on: then.on, doings, panels: panels() }
    return () => !asked.on || (!then.on && doings !== asked.doings) || panels().some((d) => !asked.panels.includes(d))
  }, [])
}

/** Gives the heading of the page the focus: it is read out, and the Tab key goes on from there. */
export function toHeading(heading = document.querySelector<HTMLElement>('main h1')): void {
  if (!heading) return
  heading.tabIndex = -1
  heading.focus({ preventScroll: true })
}

/**
 * Opens a panel, and closes it before it leaves the page: only then does the browser give the focus back to whatever opened it. If that is
 * gone by now, like a case that leaves its list once it has been looked at, the focus goes to the heading of the page and not nowhere.
 */
export function useModal(ref: RefObject<HTMLDialogElement | null>, show = (d: HTMLDialogElement) => d.showModal()): void {
  useLayoutEffect(() => {
    const d = ref.current!
    const from = document.activeElement
    show(d)
    return () => {
      d.close()
      // With nowhere to go back to, the focus is still inside the closed panel at this moment.
      if (!from?.isConnected && (document.activeElement === document.body || d.contains(document.activeElement))) toHeading()
    }
  }, [ref]) // eslint-disable-line react/exhaustive-deps
}

/** Puts a panel above everything else. The focus is on the panel itself and not on its first button, where the next space would press it. */
export function toFront(d: HTMLDialogElement): void {
  if (d.open) d.close()
  d.showModal()
  d.focus({ preventScroll: true })
}

/** Whoever is still typing has not seen it yet. That shows when the fingers go from key to key: on one spot somebody is after that button. */
const STILL_MS = 500
const LONGEST_MS = 4000
const SPOT_PX = 40

/**
 * For a panel that nobody asked for: an alarm, the bell of the gate, the answer of a flat. It comes up while somebody is typing, or has the
 * thumb on its way to something else, and the screen belongs to whoever reads it and not to that finger. So in the first moment none of its
 * buttons listens, and a little longer while the fingers go on typing. Says whether that is over. The panel needs a `tabIndex` of -1.
 */
export function useTakeover(ref: RefObject<HTMLDialogElement | null>, ms = 800): boolean {
  const [ready, setReady] = useState(ms === 0)
  const here = useIsPresent()
  useModal(ref, toFront)
  // Something that was on its way already, like the receipt from a message tapped a moment ago, may still open a panel. It waits behind this one.
  useEffect(() => {
    if (!here) return
    const d = ref.current!
    const watch = new MutationObserver((changes) => {
      if (changes.some(({ target: x }) => x instanceof HTMLDialogElement && x.open && x.dataset.byItself === undefined)) toFront(d)
    })
    watch.observe(document.body, { subtree: true, attributeFilter: ['open'] })
    return () => watch.disconnect()
  }, [ref, here])
  useEffect(() => {
    const d = ref.current!
    // For `useLeft`: nobody has gone on to this, it has come to them.
    d.dataset.byItself = ''
    // The second Escape in a row closes a panel whatever the page says. This one goes when it has been answered.
    const again = () => d.isConnected && !d.open && toFront(d)
    d.addEventListener('close', again)
    const since = performance.now()
    const open = () => setReady(true)
    let timer = setTimeout(open, ms)
    const typing = () => {
      const age = performance.now() - since
      clearTimeout(timer)
      timer = setTimeout(open, Math.max(ms - age, Math.min(STILL_MS, LONGEST_MS - age)))
    }
    let last: globalThis.PointerEvent | undefined
    const touched = (e: globalThis.PointerEvent) => {
      if (!last || Math.hypot(e.clientX - last.clientX, e.clientY - last.clientY) > SPOT_PX) typing()
      last = e
    }
    // Letters, a space, Enter. With Tab and the arrows somebody is looking for the buttons of this very panel.
    const pressed = (e: KeyboardEvent) => {
      if (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace') typing()
    }
    window.addEventListener('pointerdown', touched, true)
    window.addEventListener('keydown', pressed, true)
    return () => {
      d.removeEventListener('close', again)
      window.removeEventListener('pointerdown', touched, true)
      window.removeEventListener('keydown', pressed, true)
      clearTimeout(timer)
    }
  }, [ref, ms])
  return ready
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
