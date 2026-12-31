import { Minus, Plus } from '@phosphor-icons/react'
import { useEffect, useRef, type PointerEvent } from 'react'
import { haptic } from '@/lib/haptics'
import { Input } from '@/ui/Form'

/** A number to type or to nudge. Nothing typed is changed behind the person's back: a number that is too big stays and is explained. */
export function NumberStep({ value, onChange, min = 1, max, label }: { value: number | null; onChange: (n: number | null) => void; min?: number; max: number; label: string }) {
  const nudge = (by: number) => {
    haptic('tap')
    onChange(Math.min(max, Math.max(min, (value ?? 0) + by)))
  }
  const latest = useRef(nudge)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const ran = useRef(false)
  useEffect(() => {
    latest.current = nudge
  })
  useEffect(() => () => clearTimeout(timer.current), [])
  const stop = () => clearTimeout(timer.current)
  // Press once for one, keep pressing for more: twenty floors should not take twenty taps.
  const keys = (by: number) => ({
    onClick: () => {
      if (!ran.current) nudge(by)
      ran.current = false
    },
    onPointerDown: (e: PointerEvent) => {
      if (e.button) return
      ran.current = false
      let wait = 420
      const again = () => {
        ran.current = true
        latest.current(by)
        wait = Math.max(60, wait * 0.6)
        timer.current = setTimeout(again, wait)
      }
      timer.current = setTimeout(again, wait)
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
  })
  const button = 'grid size-11 shrink-0 touch-manipulation select-none place-items-center rounded-xl bg-slab transition-[transform,background-color] duration-100 hover:bg-slab-2 active:scale-90 disabled:opacity-35'
  return (
    <span className="flex items-center gap-1.5">
      <button type="button" aria-label={`Fewer: ${label}`} disabled={(value ?? 0) <= min} className={button} {...keys(-1)}>
        <Minus size={18} weight="bold" />
      </button>
      <span className="min-w-0 flex-1">
        <Input
          inputMode="numeric"
          autoComplete="off"
          value={value ?? ''}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 5)
            onChange(digits === '' ? null : Number(digits))
          }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
            e.preventDefault()
            nudge(e.key === 'ArrowUp' ? 1 : -1)
          }}
          onFocus={(e) => e.target.select()}
          className="!px-1 text-center text-lg font-[700] t-num"
        />
      </span>
      <button type="button" aria-label={`More: ${label}`} disabled={(value ?? 0) >= max} className={button} {...keys(1)}>
        <Plus size={18} weight="bold" />
      </button>
    </span>
  )
}
