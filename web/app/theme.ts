import { useEffect } from 'react'
import { useStored } from '@/lib/hooks'
import { istMinutes } from '@shared/time'

export type Theme = 'auto' | 'light' | 'dark'

/** A page that shows this one inside itself may have chosen already. */
const given = document.documentElement.dataset.theme

/** Applies the chosen theme. `clock` follows the hour instead of the phone: the gate is outdoors by day and dark by night. */
export function useTheme(clock = false) {
  const [theme, setTheme] = useStored<Theme>('theme', 'auto')
  useEffect(() => {
    const apply = () => {
      const m = istMinutes()
      const byClock = m >= 1140 || m < 360 ? 'dark' : 'light'
      const value = theme === 'auto' ? (clock ? byClock : given) : theme
      if (value) document.documentElement.dataset.theme = value
      else delete document.documentElement.dataset.theme
    }
    apply()
    if (!clock || theme !== 'auto') return
    const t = setInterval(apply, 60_000)
    return () => clearInterval(t)
  }, [theme, clock])
  return [theme, setTheme] as const
}
