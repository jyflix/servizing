import { Check } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { plural, rupees } from '@shared/money'
import { useAct, useApi } from '@/lib/api'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Plate } from '@/ui/Plate'
import { Section } from '@/ui/Surface'
import { AskWhy } from './AskWhy'
import { declineReasons } from './BookingPanel'
import { noteParts } from './VisitSheet'
import type { Booking } from './words'

/** Families waiting for a yes, the soonest first. Each can be answered here without opening it. */
export function WaitingList({ list, onOpen }: { list: Booking[]; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false)
  const shown = all ? list : list.slice(0, 4)
  return (
    <Section title="Waiting for your answer" count={list.length} action={list.length > 4 ? <Button size="s" tone="ghost" onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show all'}</Button> : undefined}>
      <ul className="@container ruled overflow-clip rounded-card bg-card shadow-[inset_0_0_0_2px_var(--bay)]">
        <AnimatePresence initial={false} mode="popLayout">
          {shown.map((b) => (
            <motion.li key={b.id} layout exit={{ opacity: 0, x: 40, transition: { duration: 0.14 } }} transition={spring.base}>
              <Ask booking={b} onOpen={() => onOpen(b.id)} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Section>
  )
}

function Ask({ booking: b, onOpen }: { booking: Booking; onOpen: () => void }) {
  const api = useApi()
  const [no, setNo] = useState(false)
  const decide = useAct(api.amenities.decide.mutationOptions(), { touch: ['amenities'], feel: 'yes', done: (r) => (r.status === 'confirmed' ? `Confirmed. ${r.unit} has been told.` : `Declined. ${r.unit} has been told why.`), onDone: () => setNo(false) })
  const { own } = noteParts(b.note, (en) => en)
  return (
    <div className="grid gap-x-5 gap-y-3 px-4 py-3.5 @min-[40rem]:grid-cols-[minmax(0,1fr)_auto] @min-[40rem]:items-center">
      {/* How many come, and why, stands below the rest until there is room for it beside them. */}
      <button type="button" onClick={onOpen} className="grid min-w-0 gap-x-6 gap-y-1.5 text-left @min-[40rem]:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)] @min-[62rem]:grid-cols-[minmax(10rem,0.7fr)_minmax(13rem,0.9fr)_minmax(0,1.4fr)] @min-[62rem]:items-center">
        <span className="flex min-w-0 items-center gap-2.5"><Plate label={b.unit} size="s" /><span className="min-w-0 truncate font-[640]">{b.bookedBy}</span></span>
        <span className="min-w-0"><span className="block font-[680] leading-snug">{b.amenity}</span><span className="block text-ink-2 t-label">{b.when}</span></span>
        <span className="min-w-0 text-ink-2 t-label @min-[40rem]:col-span-2 @min-[62rem]:col-span-1"><span className="font-[640] text-ink">{plural(b.people, 'person', 'people')}, {b.amountPaise ? rupees(b.amountPaise) : 'free'}</span>{own && <span className="line-clamp-2">{own}</span>}</span>
      </button>
      <div className="grid grid-cols-2 gap-2.5 @min-[40rem]:w-64">
        <Button size="s" tone="slab" className="!min-h-11" onClick={() => setNo(true)}>Decline</Button>
        <Button size="s" tone="go" className="!min-h-11" icon={Check} busy={decide.busy && !no} onClick={() => void decide.run({ bookingId: b.id, answer: 'confirm' })}>Confirm</Button>
      </div>
      <AskWhy open={no} onClose={() => setNo(false)} title={`Decline ${b.unit}?`} body={`${b.amenity}, ${b.when}`} reasons={declineReasons} yes="Decline" busy={decide.busy} onYes={(reason) => void decide.run({ bookingId: b.id, answer: 'reject', reason })} />
    </div>
  )
}
