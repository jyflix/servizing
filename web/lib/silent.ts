import { useEffect, useState } from 'react'
import { canBeHeard, sound } from './sound'

/** Most people have touched the page long before that. */
const AWHILE_MS = 20_000
/** What counts for a browser. A finger that only comes down does not. */
const TOUCHES = ['click', 'pointerup', 'mousedown', 'keydown'] as const

/**
 * For a phone that has to ring. A browser keeps a page silent until somebody has touched it once since it was loaded: the tablet at the gate
 * that was switched on in the morning, or a page that a cheap phone has thrown out of its memory and loaded anew. True when it has been lying
 * there for a while and could not be heard.
 */
export function useSilent(on: boolean): boolean {
  const [silent, setSilent] = useState(false)
  useEffect(() => {
    if (!on) return
    const untouched = () => navigator.userActivation?.hasBeenActive === false
    let timer = setTimeout(() => {
      // An installed app may ring without being touched, so it is tried and not guessed.
      sound.unlock()
      timer = setTimeout(() => setSilent(!canBeHeard()), 500)
    }, AWHILE_MS)
    const touched = () => {
      if (untouched()) return
      clearTimeout(timer)
      sound.unlock()
      setSilent(false)
      stop()
    }
    const stop = () => TOUCHES.forEach((t) => window.removeEventListener(t, touched, true))
    TOUCHES.forEach((t) => window.addEventListener(t, touched, true))
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [on])
  return on && silent
}
