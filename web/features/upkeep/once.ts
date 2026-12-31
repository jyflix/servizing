import { useRef } from 'react'
import { useAct } from '@/lib/api'

/**
 * `useAct`, but the same thing sent again before it has been answered is one tap, not two. A button turns grey only when the page has
 * drawn again, and on a slow phone two taps fit in before that: two vendors, or two bulbs gone from the shelf.
 */
export const useOnce: typeof useAct = (options, extra) => {
  const act = useAct(options, extra)
  const going = useRef(new Set<string>())
  return {
    ...act,
    run: async (input) => {
      const same = JSON.stringify(input) ?? ''
      if (going.current.has(same)) return undefined
      going.current.add(same)
      const out = await act.run(input)
      // The sheet the button sits in is still sliding away for a moment after it went through.
      setTimeout(() => going.current.delete(same), out === undefined ? 0 : 400)
      return out
    },
  }
}
