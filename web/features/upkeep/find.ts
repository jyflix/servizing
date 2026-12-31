import { useEffect, useState } from 'react'
import { useSettled } from '@/lib/hooks'
import { useParam } from '@/lib/nav'

/** What somebody is looking for, kept in the address: whoever opens one of the finds and comes back still has the others. */
export function useFind(): [string, (text: string) => void] {
  const [kept, keep] = useParam('find')
  const [text, setText] = useState(kept ?? '')
  const now = useSettled(text, 250).trim()
  useEffect(() => {
    if ((kept ?? '') !== now) keep(now || null)
  }, [now]) // eslint-disable-line react-hooks/exhaustive-deps -- only when the words change, not when the address does
  return [text, setText]
}
