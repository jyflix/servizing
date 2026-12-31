import { use, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { UNSAFE_DataRouterContext as DataRouter, UNSAFE_NavigationContext as Navigation, UNSAFE_ViewTransitionContext as Turning, useLocation, type Navigator } from 'react-router'
import { goto } from '@/lib/nav'
import { pagesReady } from './page'

/**
 * Lets pages change with movement. Links and `navigate` inside a role's own `<Routes>` reach the router by a path that leaves
 * out `viewTransition`, so this hands it on. While the role's other pages are still being fetched it holds back: the browser
 * freezes the screen until the new page is there, and a hard cut is better than a frozen phone.
 */
export function PageChanges({ children }: { children: ReactNode }) {
  const plain = use(Navigation)
  const data = use(DataRouter)
  const value = useMemo(() => {
    if (!data) return plain
    const go =
      (replace: boolean): Navigator['push'] =>
      (to, state, options) =>
        void data.router.navigate(to, { replace, state, preventScrollReset: options?.preventScrollReset, viewTransition: options?.viewTransition && pagesReady() })
    return { ...plain, navigator: { ...plain.navigator, push: go(false), replace: go(true) } }
  }, [plain, data])
  // The phone's own back button and swipe go back too, so the page must leave the other way.
  useEffect(() => {
    const back = () => goto('pop')
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  // `data-arriving` from the moment the next page is in the document until the change is over. The stylesheet names the page by it.
  const { isTransitioning } = use(Turning)
  const { key } = useLocation()
  const from = useRef(key)
  useLayoutEffect(() => {
    if (!isTransitioning) from.current = key
    document.documentElement.toggleAttribute('data-arriving', isTransitioning && key !== from.current)
  }, [isTransitioning, key])
  return <Navigation value={value}>{children}</Navigation>
}
