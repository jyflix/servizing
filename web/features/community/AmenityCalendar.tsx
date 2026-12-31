import { ArrowCounterClockwise, CalendarBlank, GearSix, Plus, Wrench } from '@phosphor-icons/react'
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { plural } from '@shared/money'
import { addDays, fmtDayName, fmtTime, istDay, MINUTE, present, startOfDay } from '@shared/time'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useAct, useApi } from '@/lib/api'
import { useWide } from '@/lib/hooks'
import { useGo, useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { DayStrip, MonthGrid, MonthNav } from '@/ui/Calendar'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Lamp } from '@/ui/Lamp'
import type { MenuItem } from '@/ui/Menu'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Row, Rows } from '@/ui/Surface'
import { BookForFlat, type Start } from './BookForFlat'
import { BookingPanel } from './BookingPanel'
import { ClosePlace } from './ClosePlace'
import { DayAgenda } from './DayAgenda'
import { DayBoard, type Busy } from './DayBoard'
import { useHere, type Booking, type Place } from './words'
import { WaitingList } from './WaitingList'

/** The office's day: what still needs a yes or a no, then every place hour by hour. */
export function AmenityCalendar() {
  const api = useApi()
  const me = useMe()
  const go = useGo()
  const here = useHere()
  const wide = useWide()
  const today = istDay()
  const runs = me.can('booking.manage')
  const setsUp = me.can('amenity.manage')
  const [asked, setAsked] = useParam('day')
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today
  const [byBooking, setByBooking] = useParam('booking')
  const [byId, setById] = useParam('id')
  const open = byBooking ?? byId
  const close = () => (byBooking ? setByBooking(null) : setById(null))
  const [start, setStart] = useState<Start | null>(null)
  // "Book a place" on a flat's own page.
  const [flatId, setFlatId] = useParam('flat')
  const flat = useQuery(api.people.flat.queryOptions({ unitId: flatId ?? '' }, { enabled: runs && flatId !== null })).data
  const [closing, setClosing] = useState<Place | null>(null)
  const [there, setThere] = useState<{ place: Place; list: Booking[]; from: Date } | null>(null)
  const places = useQuery(api.amenities.list.queryOptions())
  const cal = useQuery(api.amenities.calendar.queryOptions({ from: day, to: day }, { enabled: runs, placeholderData: keepPreviousData }))
  const ready = places.isSuccess
  useEffect(() => {
    if (!flat || !ready || flat.id !== flatId) return
    const who = flat.people.find((p) => p.primary && p.livesHere) ?? flat.people.find((p) => p.livesHere && !p.child)
    setStart({ day: day < today ? today : day, flat: { id: flat.id, label: flat.label, who: who?.name ?? '' } })
    setFlatId(null)
  }, [flat, ready]) // eslint-disable-line react/exhaustive-deps
  const reopen = useAct(api.amenities.setStatus.mutationOptions(), { touch: ['amenities'], done: 'Open again. Residents can book it now.' })
  const bookings = cal.data?.from === day ? cal.data.bookings : []
  const waiting = cal.data?.waiting ?? []
  const known = [...bookings, ...waiting].find((b) => b.id === open) ?? null

  const menu = (a: Place): MenuItem[] => [
    { label: a.status === 'closed' ? 'Open it again' : 'Close it for repairs', icon: a.status === 'closed' ? ArrowCounterClockwise : Wrench, onClick: () => (a.status === 'closed' ? void reopen.run({ amenityId: a.id, status: 'open' }) : setClosing(a)) },
    { label: 'Hours, price and rules', icon: GearSix, onClick: () => go(`${here}/bookings/setup?place=${a.id}`) },
  ]
  const book = runs && <Button icon={Plus} full={!wide} size={wide ? 'm' : 'l'} onClick={() => setStart({ day: day < today ? today : day })}>Book for a flat</Button>
  const setup = (setsUp || me.active.role === 'hq') && <Button tone="slab" icon={GearSix} full={!wide} onClick={() => go(`${here}/bookings/setup`)}>Places and rules</Button>

  return (
    <Page wide title="Bookings" actions={wide ? places.data?.length !== 0 && <>{setup}{book}</> : <TopActions />}>
      <Await
        query={places}
        skeleton={<div className="space-y-5"><Skeleton className="h-18 max-w-3xl" /><Skeleton className="h-96 !rounded-card" /></div>}
        empty={<Empty icon={CalendarBlank} title="There is nothing to book yet" action={setsUp && <Button icon={Plus} onClick={() => go(`${here}/bookings/setup?place=new`)}>Add the first place</Button>}>Add the court, the hall or the guest room, with its hours and rules, and residents can book it from their phones.</Empty>}
      >
        {(list) => (
          <div className="space-y-7">
            {!wide && book}
            {waiting.length > 0 && <WaitingList list={waiting} onOpen={setByBooking} />}
            <section className="space-y-4" aria-label={`Bookings on ${fmtDayName(day)}`}>
              <DayPicker day={day} today={today} onPick={(d) => setAsked(d === today ? null : d)} count={runs && cal.data && cal.data.from === day ? bookings.length : null} />
              {!runs ? (
                <FromAfar places={list} day={day} />
              ) : wide ? (
                <div className={cal.isPlaceholderData ? 'opacity-55 transition-opacity' : 'transition-opacity'}>
                  <DayBoard places={list} bookings={bookings} day={day} picked={open} onPick={(b) => setByBooking(b.id)} onSlot={(place, there, from) => setThere({ place, list: there, from })} onEmpty={(place, at) => at.getTime() > present() && setStart({ place, day, at })} menu={setsUp ? menu : undefined} />
                  <p className="mt-3 text-ink-3 t-small">Click an empty hour to book it for a flat. Yellow is waiting for an answer.</p>
                </div>
              ) : (
                <DayAgenda key={day} places={list} bookings={bookings} today={day === today} loading={cal.isPlaceholderData || cal.isPending} onPick={(b) => setByBooking(b.id)} menu={setsUp ? menu : undefined} />
              )}
              {cal.data?.more && <p className="text-bay-text t-label">Only the first 500 bookings of the day are shown.</p>}
            </section>
            {!wide && setup}
          </div>
        )}
      </Await>
      <BookingPanel id={open} known={known} day={day} onDay={(d) => go({ search: d === today ? '' : `?day=${d}` }, 'tab', { replace: true, viewTransition: false })} onClose={close} />
      <BookForFlat start={start} places={places.data ?? []} onClose={() => setStart(null)} onBooked={(d) => setAsked(d === today ? null : d)} />
      <ClosePlace place={closing} onClose={() => setClosing(null)} />
      <Sheet open={Boolean(there)} onClose={() => setThere(null)} title={there?.place.name} sub={there && `${fmtTime(there.from)}, ${plural(there.list.reduce((n, b) => n + b.people, 0), 'person', 'people')} of ${there.place.capacity}`}>
        {there && <Rows className="mb-2">{there.list.map((b) => <Row key={b.id} lead={<Plate label={b.unit} size="s" />} title={b.bookedBy} sub={plural(b.people, 'person', 'people')} onClick={() => { setThere(null); setByBooking(b.id) }} chevron />)}</Rows>}
      </Sheet>
    </Page>
  )
}

/** Two weeks at a glance, and any other day a tap away. */
function DayPicker({ day, today, onPick, count }: { day: string; today: string; onPick: (d: string) => void; count: number | null }) {
  const [far, setFar] = useState(false)
  const [month, setMonth] = useState(day.slice(0, 7))
  const from = day >= today && day <= addDays(today, 13) ? today : addDays(day, -4)
  return (
    <div>
      <div className="mb-3 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="t-heading">{fmtDayName(day)}{count !== null && <span className="ml-2 font-[500] text-ink-3">{plural(count, 'booking')}</span>}</h2>
        <span className="ml-auto flex items-center gap-1">
          {day !== today && <Button size="s" tone="ghost" onClick={() => onPick(today)}>Today</Button>}
          <Button size="s" tone="ghost" icon={CalendarBlank} onClick={() => { setMonth(day.slice(0, 7)); setFar(true) }}>Another day</Button>
        </span>
      </div>
      <DayStrip label="Day" days={Array.from({ length: 14 }, (_, i) => addDays(from, i))} value={day} onChange={onPick} mark={(d) => d === today && d !== day && <Lamp tone="stop" size={6} />} />
      <Sheet open={far} onClose={() => setFar(false)} title="Go to a day" width={420}>
        <MonthNav month={month} onChange={setMonth} className="mb-3" />
        <MonthGrid month={month} className="pb-3" cell={(d) => <button type="button" aria-label={d} aria-pressed={d === day} onClick={() => { onPick(d); setFar(false) }} className={`grid aspect-square w-full place-items-center rounded-xl font-[640] t-num ${d === day ? 'bg-enamel text-white enamelled' : d === today ? 'bg-card shadow-[inset_0_0_0_2px_var(--stop)]' : 'bg-card shadow-[inset_0_0_0_1px_var(--line)] hover:bg-slab'}`}>{Number(d.slice(8))}</button>} />
      </Sheet>
    </div>
  )
}

/** Head office may see how full a society's places are. Who has booked them stays with that society's office. */
function FromAfar({ places, day }: { places: Place[]; day: string }) {
  const api = useApi()
  const days = useQueries({ queries: places.map((a) => api.amenities.slots.queryOptions({ amenityId: a.id, day })) })
  const midnight = startOfDay(day).getTime()
  const busy = new Map(
    days.flatMap((q) => (q.data ? [[q.data.amenity.id, q.data.slots.filter((s) => s.left < q.data.amenity.capacity).map((s): Busy => ({ from: (s.startsAt.getTime() - midnight) / MINUTE, to: (s.endsAt.getTime() - midnight) / MINUTE, people: q.data.amenity.capacity - s.left }))] as const] : [])),
  )
  return (
    <div>
      <DayBoard places={places} bookings={[]} day={day} picked={null} onPick={() => {}} onSlot={() => {}} busy={busy} />
      <p className="mt-3 text-ink-3 t-small">How full each place is. Names and requests stay with the society’s own office.</p>
    </div>
  )
}
