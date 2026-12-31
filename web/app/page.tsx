import { lazy, type ComponentType } from 'react'

const ahead = new Set<() => Promise<unknown>>()

/**
 * A page in a bundle of its own. React keeps showing the page you are on until the next one has arrived, and `fetchAhead`
 * collects a role's other pages while the phone is idle, so nobody meets a loading gap and they are all there if the signal drops.
 */
export function page<M, K extends keyof M & string>(load: () => Promise<M>, name: K) {
  ahead.add(load)
  return lazy(async () => ({ default: (await load())[name] as ComponentType }))
}

/** Whether every page of this role is already here, so that going to one takes no time. */
export const pagesReady = (): boolean => ahead.size === 0

/** One page at a time, so a slow line stays free for what the person is doing. Skipped when they have asked to save data. */
export function fetchAhead(): () => void {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
  if (connection?.saveData) return () => {}
  let on = true
  const idle = window.requestIdleCallback ?? ((next: () => void) => window.setTimeout(next, 200))
  const next = () => {
    const [load] = ahead
    if (!on || !load) return
    ahead.delete(load)
    void load()
      .catch(() => ahead.add(load))
      .then(() => idle(next))
  }
  const timer = window.setTimeout(next, 2500)
  return () => {
    on = false
    window.clearTimeout(timer)
  }
}
