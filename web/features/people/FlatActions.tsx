import { CalendarPlus, ChatCircleText, CurrencyInr, Wrench, type Icon } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useGo } from '@/lib/nav'
import type { Flat } from './FlatPage'
import { TellSheet } from './TellSheet'

/**
 * What callers ask for, always in the same place and the same order. The arrow keys move along the row. Three of them need only
 * the flat's name, so they stand there before the rest of the flat has arrived. `known` is the flat in full.
 */
export function FlatActions({ flat, known, className, focusFirst }: { flat: Pick<Flat, 'id' | 'label'>; known: Flat | undefined; className?: string; focusFirst?: boolean }) {
  const me = useMe()
  const go = useGo()
  const base = useBase()
  const row = useRef<HTMLDivElement>(null)
  const [tell, setTell] = useState(false)
  const items: { icon: Icon; label: string; run: () => void; on: boolean; wait?: boolean }[] = [
    { icon: Wrench, label: 'Raise a complaint', run: () => go(`${base}/complaints/new?unit=${flat.id}`), on: me.can('ticket.raiseForOthers') },
    { icon: CalendarPlus, label: 'Book a place', run: () => go(`${base}/bookings?flat=${flat.id}`), on: me.can('booking.manage') },
    { icon: CurrencyInr, label: 'Take a payment', run: () => go(`${base}/take-payment?flat=${flat.id}`), on: me.can('payment.record') },
    { icon: ChatCircleText, label: 'Let someone know', run: () => setTell(true), on: true, wait: !known },
  ]
  const shown = items.filter((i) => i.on)
  return (
    <div className={cx('@container', className)}>
      <div
        ref={row}
        role="toolbar"
        aria-label={`For ${flat.label}`}
        className={cx('grid grid-cols-2 gap-2.5', shown.length > 2 && '@min-[25rem]:grid-cols-4')}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
          if (!step) return
          const all = [...row.current!.querySelectorAll('button')]
          const next = all[all.indexOf(document.activeElement as HTMLButtonElement) + step]
          if (next) { e.preventDefault(); next.focus() }
        }}
      >
        {shown.map((i, n) => (
          <button key={i.label} type="button" autoFocus={focusFirst && n === 0} disabled={i.wait} onClick={() => { haptic('tap'); i.run() }} className="flex min-h-[5.25rem] flex-col items-start justify-between gap-2 rounded-2xl bg-slab p-3.5 text-left t-label font-[640] leading-tight transition-[transform,background-color] duration-100 hover:bg-slab-2 active:scale-[0.98]">
            <i.icon size={26} weight="duotone" className="shrink-0 text-enamel-text" aria-hidden />
            {i.label}
          </button>
        ))}
      </div>
      {known && <TellSheet open={tell} onClose={() => setTell(false)} flat={known} />}
    </div>
  )
}
