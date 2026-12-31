import { useEffect, useRef } from 'react'
import { useDraft } from '@/features/community/useDraft'

/**
 * `useFields` for the longer forms that live in a sheet. A tap beside a sheet closes it, so what was typed for something new is
 * kept until it has been `sent`. Changing something that exists starts from what is saved each time: that is `fresh`.
 */
export function useKeptFields<T extends Record<string, unknown>>(name: string, blank: T, fresh = false) {
  const [v, change, clear] = useDraft<T>(name, blank)
  const forget = useRef(clear)
  forget.current = clear
  useEffect(() => (fresh ? () => forget.current() : undefined), [fresh])
  const set = <K extends keyof T>(key: K, value: T[K]) => change({ [key]: value } as unknown as Partial<T>)
  return {
    v,
    set,
    sent: () => clear(),
    bind: <K extends keyof T>(key: K) => ({
      name: String(key),
      value: v[key] as string,
      onChange: (e: { target: { value: string } }) => set(key, e.target.value as T[K]),
    }),
  }
}
