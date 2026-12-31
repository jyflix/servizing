import { useRef, useState, type KeyboardEvent } from 'react'

export interface Spot {
  r: number
  c: number
}

/**
 * Arrow keys for a grid of buttons. Only one cell is in the tab order, so Tab goes past the grid instead of through every
 * cell of it. Give each cell `data-at="r:c"` and `tabIndex={grid.tab(r, c)}`.
 */
export function useGrid(rows: number, cols: number, onMove?: (to: Spot, e: KeyboardEvent) => void) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<Spot>({ r: 0, c: 0 })
  const go = (r: number, c: number) => {
    const to = { r: Math.min(rows - 1, Math.max(0, r)), c: Math.min(cols - 1, Math.max(0, c)) }
    setAt(to)
    box.current?.querySelector<HTMLElement>(`[data-at="${to.r}:${to.c}"]`)?.focus()
    return to
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const step: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
    const s = step[e.key]
    if (s) {
      e.preventDefault()
      onMove?.(go(at.r + s[0], at.c + s[1]), e)
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      go(e.ctrlKey ? (e.key === 'Home' ? 0 : rows - 1) : at.r, e.key === 'Home' ? 0 : cols - 1)
    }
  }
  return { box, at, setAt, go, onKeyDown, tab: (r: number, c: number) => (Math.min(at.r, rows - 1) === r && at.c === c ? 0 : -1) }
}
