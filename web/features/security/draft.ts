import { useState } from 'react'
import { MINUTE } from '@shared/time'
import { useMe } from '@/app/me'

const drafts = new Map<string, { value: unknown; at: number }>()
/** Long enough to go and look something up, too short for the words about one thing to turn up under the next. */
const KEPT = 30 * MINUTE

/**
 * `useState` for words somebody takes the trouble to write. A tap beside a panel closes it, and so does a swipe; when it is opened
 * again they are still there. `sent` forgets them. Without a key nothing is kept.
 */
export function useDraft<T>(key: string | null, first: T): [value: T, set: (next: T) => void, sent: () => void] {
  const id = `${useMe().user.id} ${key}`
  const [value, setValue] = useState<T>(() => {
    const d = key === null ? undefined : drafts.get(id)
    return d && Date.now() - d.at < KEPT ? (d.value as T) : first
  })
  return [
    value,
    (next) => {
      if (key !== null) drafts.set(id, { value: next, at: Date.now() })
      setValue(next)
    },
    () => void drafts.delete(id),
  ]
}
