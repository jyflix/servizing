import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useKeys } from './hooks'

const rowsIn = (box: ParentNode) => [...box.querySelectorAll<HTMLElement>('tr[tabindex]')]
/** The row last stood on, for each page: opening one and coming back must not mean starting again at the top. */
const stood = new Map<string, number>()

/** From a search box into the rows it found. With `open`, a single row left is the one that was meant. */
export function intoRows(open: boolean): void {
  const rows = rowsIn(document.querySelector('main') ?? document)
  rows[0]?.focus()
  if (open && rows.length === 1) rows[0]!.click()
}

/**
 * Up and down arrows walk the rows of the table inside, as they do in a spreadsheet; Enter opens the one you are on. With `start`, the
 * down arrow steps into the table from anywhere on the page, onto the row you left.
 */
export function Walk({ children, start, className }: { children: ReactNode; start?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  useEffect(() => {
    const el = box.current!
    const walk = (e: KeyboardEvent) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
      const rows = rowsIn(el)
      const at = rows.indexOf(e.target as HTMLElement)
      if (at < 0) return
      const next = rows[e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : at + (e.key === 'ArrowDown' ? 1 : -1)]
      if (!next) return
      e.preventDefault()
      e.stopPropagation()
      next.focus()
    }
    const stand = (e: FocusEvent) => {
      const at = rowsIn(el).indexOf(e.target as HTMLElement)
      if (at >= 0) stood.set(pathname, at)
    }
    el.addEventListener('keydown', walk)
    el.addEventListener('focusin', stand)
    return () => {
      el.removeEventListener('keydown', walk)
      el.removeEventListener('focusin', stand)
    }
  }, [pathname])
  const enter = () => {
    const rows = rowsIn(box.current!)
    ;(rows[stood.get(pathname) ?? 0] ?? rows[0])?.focus()
  }
  useKeys({ ArrowDown: start ? enter : undefined }, { on: Boolean(start) })
  return <div ref={box} className={className}>{children}</div>
}
