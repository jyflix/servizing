import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { useHref, useNavigate, useViewTransitionState, type NavigateOptions, type To, useSearchParams } from 'react-router'

import { useSettled } from './hooks'

export type Move = 'push' | 'pop' | 'tab'

/** Tells the stylesheet which way the next page change should travel. */
export function goto(move: Move): void {
  document.documentElement.dataset.nav = move
}

/** Navigate with a direction: deeper (`push`), back (`pop`) or sideways (`tab`). */
export function useGo() {
  const navigate = useNavigate()
  return useCallback(
    (to: To, move: Move = 'push', options: NavigateOptions = {}) => {
      goto(move)
      void navigate(to, { viewTransition: true, ...options })
    },
    [navigate],
  )
}

/** Back one page, or to `fallback` when this page was opened directly. */
export function useBack(fallback: string) {
  const navigate = useNavigate()
  return useCallback(() => {
    goto('pop')
    const depth = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (depth > 0) void navigate(-1)
    else void navigate(fallback, { replace: true, viewTransition: true })
  }, [navigate, fallback])
}

/**
 * Put the result on the thing that travels: a row in a list and the header of the page it opens.
 * It is only named while moving to or from that page, so a long list costs nothing.
 */
export function useMorph(to: string): CSSProperties {
  return useViewTransitionState(to) ? { viewTransitionName: 'morph' } : NONE
}
/** The same for a row. It crosses other rows on its way, so it brings its own paper: words over words cannot be read. */
export function useMorphRow(to: string): CSSProperties {
  return useViewTransitionState(to) ? ROW : NONE
}
const NONE: CSSProperties = {}
const ROW: CSSProperties = { viewTransitionName: 'morph', background: 'var(--card)', borderRadius: '1rem' }
export const useIsHere = (to: string): string => useHref(to)

/**
 * State that lives in the address, such as `?id=` for an open side panel or `?tab=`, so that messages can link straight to it.
 * It takes no step of its own in the history, and the page behind it stays where it was scrolled to. `set(null)` takes it out again.
 */
export function useParam(name: string): [string | null, (value: string | null) => void] {
  const [params, setParams] = useSearchParams()
  const set = (value: string | null) => {
    const next = new URLSearchParams(changing ?? params)
    if (value === null) next.delete(name)
    else next.set(name, value)
    if (!changing) queueMicrotask(() => (changing = null))
    changing = next
    setParams(next, { replace: true, preventScrollReset: true })
  }
  return [params.get(name), set]
}
/** What the address is about to be. Two changes in one tap would otherwise both start from the old one, and only the last would count. */
let changing: URLSearchParams | null = null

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
