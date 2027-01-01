import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { useLocation } from 'react-router'

const kept = new Map<string, unknown>()
/** Further back than anybody goes. */
const STEPS = 400

/**
 * `useState` that is still there when somebody comes back to the page: how a table was sorted, how far it had been opened, a form
 * they only left to look something up. It belongs to the step in the history, so a fresh visit starts afresh. What a colleague
 * should find as well when they are sent the link goes into the address instead: `useParam`.
 */
export function useAsLeft<T>(name: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const { key } = useLocation()
  const at = `${key} ${name}`
  const [value, setValue] = useState<T>(() => (kept.has(at) ? (kept.get(at) as T) : initial))
  useEffect(() => {
    kept.delete(at)
    kept.set(at, value)
    if (kept.size > STEPS) kept.delete(kept.keys().next().value!)
  }, [at, value])
  return [value, setValue]
}
/** A form has been sent: whoever goes back to that step in the history must not find it filled in, and send it again. */
export function forget(step: string): void {
  for (const at of kept.keys()) if (at.startsWith(`${step} `)) kept.delete(at)
}
