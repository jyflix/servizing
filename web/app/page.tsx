import { lazy, type ComponentType } from 'react'

const ahead = new Set<() => Promise<unknown>>()

/**
 * A page in a bundle of its own. React keeps showing the page you are on until the next one has arrived, and `fetchAhead`
 * collects a role's other pages while the phone is idle, so nobody meets a loading gap and they are all there if the signal drops.
 */
export function page<M, K extends keyof M & string>(load: () => Promise<M>, name: K) {
  ahead.add(load)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return lazy(async () => ({ default: (await load())[name] as M[K] & ComponentType<any> }))
}

let coming = 0
/** Whether every page of this role is already here, so that going to one takes no time. */
export const pagesReady = (): boolean => ahead.size === 0 && coming === 0

/**
 * A few pages at a time on a good line, one on a slow one, and none while the page that is open waits for its own data (`busy`), so
 * that the line stays free for what the person is doing. Skipped when they have asked to save data.
 */
export function fetchAhead(busy: () => boolean): () => void {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  if (connection?.saveData) return () => {}
  let on = true
  const timers = new Set<number>()
  const idle = window.requestIdleCallback ?? ((next: () => void) => window.setTimeout(next, 200))
  const next = () => {
    const [load] = ahead
    if (!on || !load) return
    if (busy()) return void timers.add(window.setTimeout(next, 400))
    ahead.delete(load)
    coming++
    void load()
      .then(() => idle(next))
      .catch(() => {
        // The line is gone. Asking again at once would only keep the phone busy.
        ahead.add(load)
        timers.add(window.setTimeout(next, 8000))
      })
      .finally(() => coming--)
  }
  const lanes = (connection?.effectiveType ?? '4g') === '4g' ? 4 : 1
  timers.add(window.setTimeout(() => Array.from({ length: lanes }, next), 2500))
  return () => {
    on = false
    timers.forEach((t) => window.clearTimeout(t))
  }
}
