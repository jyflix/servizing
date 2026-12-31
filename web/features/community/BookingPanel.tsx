import { CalendarBlank, CheckCircle } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { rupees } from '@shared/money'
import { addDays, istDay } from '@shared/time'
import { Plan } from '@/art/Plans'
import { useAct, useApi, useApiClient } from '@/lib/api'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Facts } from '@/ui/Surface'
import { AskWhy } from './AskWhy'
import { bookingWords, midWhen, ticketNo, useSpan, type Booking } from './words'
import { noteParts } from './VisitSheet'

export const declineReasons = ['It is already promised to another family.', 'The place is under repair that day.', 'That is more people than it can hold.', 'The society has its own event then.']
const cancelReasons = ['The family asked us to.', 'The place is under repair that day.', 'The society has its own event then.']
const english = (en: string) => en

/** Finds a booking a message points at. The day is not in the message, so the weeks around today are searched in turn. */
function useFind(id: string | null, known: Booking | null) {
  const client = useApiClient()
  return useQuery({
    queryKey: [['amenities', 'findBooking'], { input: { id }, type: 'query' }],
    enabled: Boolean(id && !known),
    queryFn: async (): Promise<Booking | null> => {
      const today = istDay()
      for (const from of [-7, 24, 55, -38]) {
        const { bookings } = await client.amenities.calendar.query({ from: addDays(today, from), to: addDays(today, from + 30), cancelled: true })
        const hit = bookings.find((b) => b.id === id)
        if (hit) return hit
      }
      return null
    },
  })
}

/** One booking for the office: whose it is, how to reach them, and yes, no or cancel. `day` is the one on the board behind it. */
export function BookingPanel({ id, known, day, onDay, onClose }: { id: string | null; known: Booking | null; day: string; onDay: (day: string) => void; onClose: () => void }) {
  const found = useFind(id, known)
  const b = known ?? found.data ?? null
  const [kept, setKept] = useState(b)
  if (id && b && b !== kept) setKept(b)
  const show = b ?? (id ? null : kept)
  return (
    <Sheet open={Boolean(id)} onClose={onClose} kind="side" width={470} title={show?.amenity ?? 'Booking'} sub={show?.when}>
      {show ? <Body key={show.id} booking={show} onDay={istDay(show.startsAt) === day ? undefined : () => onDay(istDay(show.startsAt))} onClose={onClose} /> : <Await query={found} skeleton={<div className="space-y-4"><Skeleton className="h-36" /><Skeleton className="h-24" /></div>}>{() => <Empty compact title="We could not find this booking">It may be more than a month old, or it was for a place that has been removed.</Empty>}</Await>}
    </Sheet>
  )
}

function Body({ booking: b, onDay, onClose }: { booking: Booking; onDay?: () => void; onClose: () => void }) {
  const api = useApi()
  const span = useSpan()
  const [asking, setAsking] = useState<'decline' | 'cancel' | null>(null)
  const decide = useAct(api.amenities.decide.mutationOptions(), { touch: ['amenities'], feel: 'yes', done: (r) => (r.status === 'confirmed' ? `Confirmed. ${r.unit} has been told.` : `Declined. ${r.unit} has been told why.`), onDone: onClose })
  const cancel = useAct(api.amenities.cancel.mutationOptions(), { touch: ['amenities'], done: (r) => (r.onBill ? `Cancelled. The charge is already on bill ${r.onBill}, so take it off there.` : `Cancelled. ${b.unit} has been told.`), onDone: onClose })
  const s = bookingWords[b.status]
  const note = noteParts(b.note, english)
  const open = b.canCancel
  return (
    <div className="space-y-6 pb-2">
      <Plan kind={b.kind} className="h-32 w-full rounded-2xl" />
      <div className="flex items-center gap-3">
        <Plate label={b.unit} size="l" />
        <div className="min-w-0 flex-1"><p className="truncate font-[680]">{b.byOffice ? 'Booked by the office' : b.bookedBy}</p><p className="text-ink-2 t-label">{b.byOffice ? b.bookedBy : `Asked ${midWhen(b.createdAt)}`}</p></div>
        <CallButton phone={b.phone} name={b.bookedBy} />
      </div>
      <div className="flex min-h-11 items-center justify-between gap-3"><Status tone={s.tone}>{s.en}</Status>{onDay && <Button size="s" tone="ghost" icon={CalendarBlank} onClick={onDay}>See that day</Button>}</div>
      <Facts
        items={[
          ['Time', span(b)],
          ['People', b.people],
          ['Cost', b.amountPaise ? `${rupees(b.amountPaise)}, ${b.status === 'confirmed' ? 'on their next bill' : 'if you confirm'}` : 'Free'],
          ['For', note.own],
          ['Answered by', b.decidedBy],
          [b.status === 'cancelled' ? 'Why it was cancelled' : 'What we told them', note.office],
          ['Ticket', ticketNo(b.id)],
        ]}
      />
      {b.status === 'pending' && open ? (
        <div className="grid grid-cols-2 gap-3 border-t border-line pt-5">
          <Button tone="slab" size="l" onClick={() => setAsking('decline')}>Decline</Button>
          <Button tone="go" size="l" icon={CheckCircle} busy={decide.busy} onClick={() => void decide.run({ bookingId: b.id, answer: 'confirm' })}>Confirm</Button>
        </div>
      ) : (
        open && <Button tone="slab" full className="!text-stop-text" onClick={() => setAsking('cancel')}>Cancel this booking</Button>
      )}
      <AskWhy open={asking === 'decline'} onClose={() => setAsking(null)} title={`Decline ${b.unit}?`} reasons={declineReasons} yes="Decline" busy={decide.busy} onYes={(reason) => void decide.run({ bookingId: b.id, answer: 'reject', reason })} />
      <AskWhy open={asking === 'cancel'} onClose={() => setAsking(null)} title={`Cancel it for ${b.unit}?`} body={b.amountPaise ? `The ${rupees(b.amountPaise)} comes off their next bill, unless it is already billed.` : undefined} reasons={cancelReasons} yes="Cancel it" busy={cancel.busy} onYes={(reason) => void cancel.run({ bookingId: b.id, reason })} />
    </div>
  )
}
