import { useState } from 'react'
import { useMe } from '@/app/me'

const kept = new Map<string, unknown>()

/**
 * Something half written, kept until it is sent. Closing a sheet by accident, or looking at another complaint in between, must
 * not cost anybody their words or a photo they already took.
 */
export function useDraft<T>(what: string, blank: T): [value: T, set: (next: T) => void, sent: () => void] {
  const key = `${useMe().user.id}/${what}`
  const [value, setValue] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : blank))
  const set = (next: T) => {
    kept.set(key, next)
    setValue(next)
  }
  return [value, set, () => { kept.delete(key); setValue(blank) }]
}
