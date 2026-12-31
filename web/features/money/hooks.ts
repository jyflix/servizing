import { useQuery } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Area } from '@shared/live'
import { istMonth } from '@shared/time'
import { useSettled } from '@/lib/hooks'
import { useParam } from '@/lib/nav'

/** The last thing shown, held while its sheet slides away so its words do not vanish first. */
export function useKept<T>(value: T | null | undefined): T | null {
  const [kept, setKept] = useState<T | null>(value ?? null)
  if (value !== null && value !== undefined && value !== kept) setKept(value)
  return value ?? kept
}

/** Counts openings: a `key` that gives a sheet fresh fields each time it opens, without cutting its closing short. With `useDraft`, fresh means what was typed and not yet sent. */
export function useRound(open: boolean): number {
  const [seen, setSeen] = useState({ open, n: 0 })
  if (open !== seen.open) setSeen({ open, n: seen.n + (open ? 1 : 0) })
  return seen.n
}

/**
 * For answering one thing after another with the same key, where the next takes the place of the last. Each is answered once, and by
 * key only when it has stood there long enough to be seen: the second half of a double press must not answer for the next one.
 * An answer that did not go through (`undefined`) may be given again.
 */
export function useTurn(id: string | undefined) {
  const at = useRef({ since: 0, answered: false })
  useEffect(() => {
    at.current = { since: performance.now(), answered: false }
  }, [id])
  return async <T>(answer: () => Promise<T | undefined>, byKey = false): Promise<T | undefined> => {
    const turn = at.current
    if (turn.answered || (byKey && performance.now() - turn.since < 300)) return undefined
    turn.answered = true
    const out = await answer()
    turn.answered = out !== undefined
    return out
  }
}

/** Keeps the chosen one in view inside a row or list that scrolls, without moving the page. Put the ref on what scrolls. */
export function useChosenInView<T extends HTMLElement>(chosen: unknown) {
  const box = useRef<T>(null)
  useEffect(() => {
    const el = box.current?.querySelector('[aria-selected="true"], [aria-checked="true"], [aria-current="true"]')
    if (!el) return
    const [at, frame] = [el.getBoundingClientRect(), box.current!.getBoundingClientRect()]
    if (at.left < frame.left || at.right > frame.right) box.current!.scrollLeft += at.left - frame.left - (frame.width - at.width) / 2
    if (at.top < frame.top || at.bottom > frame.bottom) box.current!.scrollTop += at.top - frame.top - (frame.height - at.height) / 2
  }, [chosen])
  return box
}

let inSight = true
/**
 * The month's name travels from the short bill to its full page and back. Scrolled under the top bar or off the screen it stays where
 * it is, both ways, or it would cross the title of the page. `morph` is what it travels with; the ref goes on the name in the list.
 */
export function useTravel<T extends HTMLElement>(morph: CSSProperties) {
  const name = useRef<T>(null)
  const on = 'viewTransitionName' in morph
  useLayoutEffect(() => {
    // A moment later, when the page is scrolled to where it was, and still before the browser takes its picture.
    if (on) queueMicrotask(() => {
      const at = name.current?.getBoundingClientRect()
      if (!at) return
      inSight = at.top > 56 && at.bottom < innerHeight
      if (!inSight) name.current!.style.viewTransitionName = 'none'
    })
  }, [on])
  return name
}
export const travels = () => inSight

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
/**
 * Keys that act on the page, for people who work without a mouse. They stay quiet while something is being typed, while a sheet
 * is open over the page (unless `inSheet`), and with Ctrl or Cmd held, so nothing in the browser stops working.
 */
export function useKeys(keys: Record<string, ((e: KeyboardEvent) => void) | undefined>, { inSheet = false, on = true }: { inSheet?: boolean; on?: boolean } = {}): void {
  const latest = useRef(keys)
  useEffect(() => {
    latest.current = keys
  })
  useEffect(() => {
    if (!on) return
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.repeat && !e.key.startsWith('Arrow')) || typing(e.target)) return
      if (!inSheet && document.querySelector('dialog[open]')) return
      const act = latest.current[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!act) return
      e.preventDefault()
      act(e)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [inSheet, on])
}

const PAGE = 60
/**
 * A whole filtered list, so sorting a column sorts all of it. The server hands out sixty at a time: the first page says how many
 * there are, and the rest come together in one request. Past `most` it stops and says there is more.
 */
export function useWhole<I, P extends { items: I[]; more: boolean }>(area: Area, name: string, input: object, fetch: (offset: number) => Promise<P>, count: (first: P) => number, { most = 600, enabled = true }: { most?: number; enabled?: boolean } = {}) {
  return useQuery({
    queryKey: [[area, name], { input, type: 'whole', most }],
    enabled,
    queryFn: async (): Promise<P> => {
      const first = await fetch(0)
      if (!first.more) return first
      const total = Math.min(count(first), most)
      const rest = await Promise.all(Array.from({ length: Math.ceil(total / PAGE) - 1 }, (_, i) => fetch((i + 1) * PAGE)))
      return { ...first, items: [...first.items, ...rest.flatMap((p) => p.items)], more: rest.at(-1)?.more ?? first.more }
    },
    // Keep the rows on screen while a filter changes, so the table does not blink.
    placeholderData: (before) => before,
  })
}

/** What is typed in a search box, kept in the address once the typing pauses, so a filtered list can be reloaded or sent to somebody. */
export function useSearchBox(name = 'q'): { text: string; setText: (v: string) => void; query: string } {
  const [kept, keep] = useParam(name)
  const [text, setText] = useState(kept ?? '')
  const query = useSettled(text.trim(), 220)
  useEffect(() => {
    if ((kept ?? '') !== query) keep(query || null)
  }, [query]) // eslint-disable-line react/exhaustive-deps
  return { text, setText, query }
}

/**
 * The month a list shows. This month to begin with, because that is what is being worked on; but a search with no month chosen looks
 * through every month, or it would say "nothing" about a payment made in October.
 */
export function useMonth(searching: boolean): { month: string | undefined; value: string; set: (v: string) => void } {
  const [asked, setAsked] = useParam('month')
  const now = istMonth()
  const value = asked === 'any' || (asked && /^\d{4}-\d{2}$/.test(asked)) ? asked : searching ? 'any' : now
  return { month: value === 'any' ? undefined : value, value, set: (v) => setAsked(v === now && !searching ? null : v) }
}
