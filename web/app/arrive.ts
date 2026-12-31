import { useEffect, useRef, useState, type RefObject } from 'react'
import { useLocation, useNavigationType } from 'react-router'
import { brand } from '@shared/brand'
import { toHeading } from '@/lib/hooks'

/** The very first page is read out by the browser itself. */
let arrived = false

/** While the code of the next page is on its way, the one before is only hidden, with its heading and with whatever had the focus. */
const seen = (el: Element) => el.getClientRects().length > 0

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
    let told: HTMLElement | undefined
    let due: ReturnType<typeof setTimeout> | undefined
    const look = () => {
      due = undefined
      const heading = [...box.querySelectorAll('h1')].find(seen)
      const name = known ?? heading?.textContent.trim()
      document.title = [name, inside, brand.name].filter(Boolean).join(' · ')
      const at = document.activeElement
      const lost = !at || at === document.body || !seen(at)
      // The heading of a page that was still loading can be replaced by another one, and then takes the focus with it.
      if (told && !told.isConnected && lost) there = false
      if (there || !heading?.textContent.trim()) return
      there = true
      if (!lost) return setSaid(name ?? '')
      const row = back && left !== pathname && box.querySelector<HTMLElement>(`a[href^="${CSS.escape(left)}"]`)
      if (row) row.focus({ preventScroll: true })
      else toHeading((told = heading))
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
