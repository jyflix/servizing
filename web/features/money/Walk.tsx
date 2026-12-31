import { useEffect, useRef, type ReactNode } from 'react'
import { useKeys } from './hooks'

const rowsIn = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('tr[tabindex]')]

/**
 * Up and down arrows walk the rows of the table inside, as they do in a spreadsheet; Enter opens the one you are on. With `start`, the
 * down arrow steps into the table from anywhere on the page.
 */
export function Walk({ children, start, className }: { children: ReactNode; start?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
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
    el.addEventListener('keydown', walk)
    return () => el.removeEventListener('keydown', walk)
  }, [])
  useKeys({ ArrowDown: start ? () => rowsIn(box.current!)[0]?.focus() : undefined }, { on: Boolean(start) })
  return <div ref={box} className={className}>{children}</div>
}
