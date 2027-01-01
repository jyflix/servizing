import { useEffect, useSyncExternalStore } from 'react'

/**
 * Who has the screen before anybody else. A ring from the gate or a flat's answer comes up at any moment and takes all of it: over the
 * alarm somebody is reading, over the last seconds before a call for help goes out, or just as the thumb comes down on the SOS button
 * (`button`). So those say so here, and the rest waits. Somebody else's alarm waits for `calling` alone.
 */
type Urgent = 'calling' | 'alarm' | 'button'
const held: Record<Urgent, number> = { calling: 0, alarm: 0, button: 0 }
const listeners = new Set<() => void>()
function change(who: Urgent, by: number): void {
  held[who] += by
  listeners.forEach((l) => l())
}
const watch = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** For as long as `on` is true. */
export function useHold(who: Urgent, on: boolean): void {
  useEffect(() => {
    if (!on) return
    change(who, 1)
    return () => change(who, -1)
  }, [who, on])
}
export const useHeld = (who: Urgent): boolean => useSyncExternalStore(watch, () => held[who] > 0)
