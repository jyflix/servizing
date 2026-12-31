import { useEffect, useRef, useState, type RefObject } from 'react'
import { useLocation, useNavigationType } from 'react-router'
import { brand } from '@shared/brand'

/** The very first page is read out by the browser itself. */
let arrived = false

/**
 * A page change in an app is silent: nothing tells somebody who cannot see it that there is another page, and the row they had pressed
 * is gone, with the focus. So the page is named in the title (which also tells eight tabs apart), and the focus goes to its heading,
 * or on the way back to the row that had been opened. If it is still somewhere, in the menu or a search box, the name is only said.
 *
 * `known` is the name of a page from the menu. All others are called by their heading.
 */
export function useArrival(main: RefObject<HTMLElement | null>, known: string | undefined, inside: string | undefined): string {
  const { pathname } = useLocation()
  const back = useNavigationType() === 'POP'
  const from = useRef(pathname)
  const [said, setSaid] = useState('')
  useEffect(() => {
    const box = main.current!
    const left = from.current
    from.current = pathname
    let there = !arrived
    let due: ReturnType<typeof setTimeout> | undefined
    const look = () => {
      due = undefined
      const heading = box.querySelector('h1')
      const name = known ?? heading?.textContent.trim()
      document.title = [name, inside, brand.name].filter(Boolean).join(' · ')
      if (there || !heading) return
      there = true
      const at = document.activeElement
      if (at && at !== document.body) return setSaid(name ?? '')
      const row = back && left !== pathname && box.querySelector<HTMLElement>(`a[href^="${CSS.escape(left)}"]`)
      if (!row) heading.tabIndex = -1
      ;(row || heading).focus({ preventScroll: true })
    }
    look()
    arrived = true
    // The page may still be on its way, and headings that count something change.
    const watch = new MutationObserver(() => void (due ??= setTimeout(look, 150)))
    watch.observe(box, { childList: true, subtree: true, characterData: true })
    return () => {
      watch.disconnect()
      clearTimeout(due)
      setSaid('')
    }
  }, [pathname, known, inside]) // eslint-disable-line react/exhaustive-deps
  return said
}
