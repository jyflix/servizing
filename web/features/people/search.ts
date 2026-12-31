import { useEffect, useState } from 'react'
import { useSettled } from '@/lib/hooks'
import { useParam } from '@/lib/nav'

/**
 * The words in a search box, kept in the address as `?q=`. Somebody who opens the first of five results and comes back
 * finds the other four, not an empty box. `typed` is what they had written once their fingers rested.
 */
export function useSearch(ms = 200): { text: string; setText: (text: string) => void; typed: string } {
  const [q, setQ] = useParam('q')
  const [text, setText] = useState(q ?? '')
  const typed = useSettled(text.trim(), ms)
  useEffect(() => {
    if (typed !== (q ?? '')) setQ(typed || null)
  }, [typed]) // eslint-disable-line react/exhaustive-deps
  return { text, setText, typed }
}
