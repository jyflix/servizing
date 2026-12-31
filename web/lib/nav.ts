import { useCallback, type CSSProperties } from 'react'
import { useHref, useNavigate, useViewTransitionState, type NavigateOptions, type To, useSearchParams } from 'react-router'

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
const NONE: CSSProperties = {}
export const useIsHere = (to: string): string => useHref(to)

/**
 * State that lives in the address, such as `?id=` for an open side panel or `?tab=`, so that messages can link straight to it.
 * It takes no step of its own in the history, and the page behind it stays where it was scrolled to. `set(null)` takes it out again.
 */
export function useParam(name: string): [string | null, (value: string | null) => void] {
  const [params, setParams] = useSearchParams()
  const set = (value: string | null) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now)
        if (value === null) next.delete(name)
        else next.set(name, value)
        return next
      },
      { replace: true, preventScrollReset: true },
    )
  return [params.get(name), set]
}
