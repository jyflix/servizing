import type { KeyboardEvent } from 'react'

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** Where this key leads from the choice that has the focus, or undefined when it leads nowhere. */
function next(group: Element, key: string): HTMLElement | undefined {
  const all = [...group.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled), [role="tab"]:not(:disabled)')]
  const at = all.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return undefined
  return key === 'Home' ? all[0] : key === 'End' ? all.at(-1) : STEP[key] ? all[(at + STEP[key] + all.length) % all.length] : undefined
}

/**
 * Keyboard use of a group where one thing is chosen, the way a native radio group works: Tab goes to the chosen one, arrow keys
 * move to the next and choose it, Home and End go to the ends. Put it on the `radiogroup` or `tablist`.
 */
export function arrowKeys(e: KeyboardEvent<HTMLElement>): void {
  const to = next(e.currentTarget, e.key)
  if (!to) return
  e.preventDefault()
  to.focus()
  to.click()
}

/**
 * For all groups that have no `arrowKeys` of their own, once for the whole app: whoever hears "radio button, one of four" reaches for the
 * arrows. Here they only go to the next choice, and Space or Enter takes it, because some of these choices act at once.
 */
export function roam(e: globalThis.KeyboardEvent): void {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof Element)) return
  const group = e.target.closest('[role="radio"], [role="tab"]')?.closest('[role="radiogroup"], [role="tablist"]')
  const to = group && next(group, e.key)
  if (!to) return
  e.preventDefault()
  to.focus()
}

/** Room for the ring around it. */
const ROOM = 12

/**
 * A browser leaves something alone once it can see a corner of it. In a strip that scrolls sideways the last one would have the focus and
 * hardly be there. Only for those who go by keyboard: under a finger nothing may move.
 */
export function inSight({ target: it }: FocusEvent): void {
  const strip = it instanceof Element && it.matches(':focus-visible') ? it.closest('.scroll-x') : null
  if (!strip || strip === it) return
  const around = strip.getBoundingClientRect()
  const { left, right, width } = (it as Element).getBoundingClientRect()
  if (width > around.width - 2 * ROOM) return
  if (left < around.left + ROOM) strip.scrollLeft += left - around.left - ROOM
  else if (right > around.right - ROOM) strip.scrollLeft += right - around.right + ROOM
}

/** Only the chosen one is a stop for the Tab key, or the first when nothing is chosen yet. */
export const tabStop = (on: boolean, index: number, anyOn: boolean): 0 | -1 => (on || (!anyOn && index === 0) ? 0 : -1)

/**
 * A field of many buttons, such as the windows of a tower, that is one stop for the Tab key and not fifty: the arrows walk through it, row by
 * row. A row is whatever has `data-row`. Whoever draws it keeps `tabIndex` 0 on the one that had the focus last.
 */
export function fieldKeys(e: KeyboardEvent<HTMLElement>): void {
  const rows = [...e.currentTarget.querySelectorAll('[data-row]')].map((r) => [...r.querySelectorAll<HTMLElement>('button:not(:disabled)')])
  const y = rows.findIndex((r) => r.includes(document.activeElement as HTMLElement))
  if (y < 0) return
  const x = rows[y]!.indexOf(document.activeElement as HTMLElement)
  const down = { ArrowDown: 1, ArrowUp: -1 }[e.key]
  const row = down ? rows[y + down] : undefined
  const to = down ? row?.[Math.min(x, row.length - 1)] : e.key === 'ArrowRight' ? rows[y]![x + 1] : e.key === 'ArrowLeft' ? rows[y]![x - 1] : e.key === 'Home' ? rows[y]![0] : e.key === 'End' ? rows[y]!.at(-1) : undefined
  if (!to) return
  e.preventDefault()
  to.focus()
}
