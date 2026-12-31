import { CalendarBlank } from '@phosphor-icons/react'
import { useState } from 'react'
import { plural } from '@shared/money'
import { fmtTime, present } from '@shared/time'
import { Plan } from '@/art/Plans'
import { Empty, SkeletonRows } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Menu, type MenuItem } from '@/ui/Menu'
import { Plate } from '@/ui/Plate'
import { Row, Rows, Section } from '@/ui/Surface'
import type { Booking, Place } from './words'

/** The same day for a phone: what is on in the order it happens, then the places themselves. */
export function DayAgenda({ places, bookings, today, loading, onPick, menu }: { places: Place[]; bookings: Booking[]; today: boolean; loading: boolean; onPick: (b: Booking) => void; menu?: (a: Place) => MenuItem[] }) {
  const [all, setAll] = useState(false)
  // What is over today is folded away: the question is always what comes next. On a day gone by, all of it is the answer.
  const now = present()
  const over = today && !all ? bookings.filter((b) => b.endsAt.getTime() <= now) : []
  const shown = bookings.filter((b) => !over.includes(b))
  return (
    <div className="space-y-7">
      {loading ? (
        <SkeletonRows rows={4} />
      ) : bookings.length ? (
        <Rows>
          {over.length > 0 && <li><button type="button" onClick={() => setAll(true)} className="w-full py-3.5 text-center font-[640] text-enamel-text active:bg-slab">{plural(over.length, 'booking')} earlier today</button></li>}
          {!shown.length && <li className="px-4 py-6 text-center text-ink-2">Nothing more today.</li>}
          {shown.slice(0, 60).map((b) => (
            <Row
              key={b.id}
              lead={<span className="w-16 text-right leading-tight"><span className="block font-[700] t-label t-num">{fmtTime(b.startsAt)}</span><span className="block text-ink-3 t-small t-num">{fmtTime(b.endsAt)}</span></span>}
              title={b.amenity}
              sub={`${b.bookedBy}, ${plural(b.people, 'person', 'people')}`}
              end={<span className="flex flex-col items-end gap-1"><Plate label={b.unit} size="s" />{b.status === 'pending' && <span className="text-bay-text t-small">waiting</span>}</span>}
              onClick={() => onPick(b)}
              className={b.endsAt.getTime() <= now ? 'opacity-80' : undefined}
            />
          ))}
        </Rows>
      ) : (
        <div className="card"><Empty compact icon={CalendarBlank} title="Nothing is booked this day" /></div>
      )}
      <Section title="Places">
        <ul className="ruled card overflow-clip">
          {places.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-4 py-2.5">
              <Plan kind={a.kind} className={`h-10 w-14 shrink-0 rounded-lg ${a.status === 'closed' ? 'opacity-50 grayscale' : ''}`} />
              <span className="min-w-0 flex-1 leading-snug"><span className="block font-[640]">{a.name}</span><span className="block text-ink-2 t-small">{a.status === 'closed' ? a.closedNote : `${a.hours}, ${plural(bookings.filter((b) => b.amenityId === a.id).length, 'booking')}`}</span></span>
              {a.status === 'closed' && <Status tone="stop" bare>Closed</Status>}
              {menu && <Menu items={menu(a)} label={`More for ${a.name}`} />}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}
