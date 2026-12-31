import { useRef } from 'react'
import { useAct } from '@/lib/api'

/**
 * `useAct`, but a second tap before the first has been answered is the same tap. A button only turns grey with the next frame, and
 * a cold thumb is faster than that.
 */
export const useOnce: typeof useAct = (options, extra) => {
  const act = useAct(options, extra)
  const going = useRef(false)
  return {
    ...act,
    run: async (input) => {
      if (going.current) return undefined
      going.current = true
      const out = await act.run(input)
      // The sheet the button sits in is still sliding away for a moment after a success.
      setTimeout(() => (going.current = false), out === undefined ? 0 : 350)
      return out
    },
  }
}
