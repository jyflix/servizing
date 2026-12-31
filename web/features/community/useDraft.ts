import { useRef, useState } from 'react'
import { useMe, useSociety } from '@/app/me'

const drafts = new Map<string, unknown>()

/**
 * What is being typed in a panel. A panel forgets everything when it closes, and a tap beside it closes it, so the words are
 * kept here until they are sent. `clear` is for when they have been, and leaves the panel as it was, or as `next`.
 */
export function useDraft<T extends object>(name: string, blank: T): [draft: T, set: (change: Partial<T>) => void, clear: (next?: T) => void] {
  // The office computer is shared: what one person was typing is not for the next one who signs in.
  const key = `${useMe().active.id} ${useSociety().id} ${name}`
  const [draft, setDraft] = useState<T>(() => (drafts.get(key) as T | undefined) ?? blank)
  const latest = useRef(draft)
  const set = (change: Partial<T>) => {
    latest.current = { ...latest.current, ...change }
    drafts.set(key, latest.current)
    setDraft(latest.current)
  }
  const clear = (next: T = blank) => {
    drafts.delete(key)
    latest.current = next
    setDraft(next)
  }
  return [draft, set, clear]
}
