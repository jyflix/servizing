import type { KeyboardEvent } from 'react'

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/**
 * Keyboard use of a group where one thing is chosen, the way a native radio group works: Tab goes to the chosen one, arrow keys
 * move to the next and choose it, Home and End go to the ends. Put it on the `radiogroup` or `tablist`.
 */
export function arrowKeys(e: KeyboardEvent<HTMLElement>): void {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled), [role="tab"]:not(:disabled)')]
  const at = all.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : STEP[e.key] ? (at + STEP[e.key]! + all.length) % all.length : -1
  if (to < 0) return
  e.preventDefault()
  all[to]!.focus()
  all[to]!.click()
}

/** Only the chosen one is a stop for the Tab key, or the first when nothing is chosen yet. */
export const tabStop = (on: boolean, index: number, anyOn: boolean): 0 | -1 => (on || (!anyOn && index === 0) ? 0 : -1)
