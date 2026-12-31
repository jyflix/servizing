import type { CheckItem } from '@shared/settings'
import { cx } from '@/lib/cx'
import { along, dialFor, sideOf } from './dial'

/** A gauge laid flat, for a list of readings: the green part is what is allowed, and the pin is where it stood. */
export function RangeBar({ item, value, className }: { item: Pick<CheckItem, 'min' | 'max' | 'unit'>; value: number | null; className?: string }) {
  const dial = dialFor(item)
  if (!dial) return null
  const pct = (v: number) => `${Math.min(1, Math.max(0, along(dial, v))) * 100}%`
  const off = value !== null && sideOf(item, value) !== 'fine'
  return (
    <span className={cx('relative block h-6', className)} aria-hidden>
      <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-slab-2" />
      <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-go/55" style={{ left: pct(dial.from), right: `calc(100% - ${pct(dial.to)})` }} />
      {value !== null && <span className={cx('absolute top-0.5 h-5 w-[5px] -translate-x-1/2 rounded-full ring-2 ring-card', off ? 'bg-stop' : 'bg-ink')} style={{ left: pct(value) }} />}
    </span>
  )
}
