import { CalendarBlank, CaretDown, Clock, MapPin } from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useParams } from 'react-router'
import { addDays, dateHi, fmtDate, istDay } from '@shared/time'
import { placeHi } from '@shared/placeWords'
import { Plan } from '@/art/Plans'
import { useMe } from '@/app/me'
import { NotFound } from '@/app/Root'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useGo, useMorph, useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { DayStrip, MonthGrid, MonthNav } from '@/ui/Calendar'
import { Await, Skeleton, Trouble } from '@/ui/Feedback'
import { FlatChoice } from '@/ui/FlatChoice'
import { Lamp } from '@/ui/Lamp'
import { BackButton, Page } from '@/ui/Page'
import { Sheet } from '@/ui/Sheet'
import { BookingBar } from './BookingBar'
import { OnHold, PICTURE } from './places'
import { SlotGrid } from './SlotGrid'
import { TornTicket, type Torn } from './TornTicket'
import { firstDay, isPaused, lengthWords, priceWords, reason, toVisits, useHere, type Booking, type Place, type Slot } from './words'

/** One place: pick a day, see all of it, take a time. */
export function BookAmenity() {
  const { amenityId = '' } = useParams()
  const api = useApi()
  const here = useHere()
  const list = useQuery(api.amenities.list.queryOptions())
  return (
    <Await query={list} skeleton={<div className="mx-auto max-w-2xl space-y-5"><Skeleton className="h-52 !rounded-none" /><div className="space-y-4 px-4"><Skeleton className="h-8 w-1/2" /><Skeleton className="h-20" /><Skeleton className="h-48" /></div></div>}>
      {(places) => {
        const place = places.find((a) => a.id === amenityId)
        return place ? <Booker key={place.id} place={place} /> : <NotFound home={`${here}/bookings`} />
      }}
    </Await>
  )
}

function Booker({ place: a }: { place: Place }) {
  const api = useApi()
  const me = useMe()
  const go = useGo()
  const here = useHere()
  const wide = useWide()
  const { t } = useWords()
  const today = istDay()
  const homes = me.homes.filter((h) => h.status === 'active' && h.livesHere)
  const [unitId, setUnitId] = useState(homes[0]?.unitId)
  const [asked, setAsked] = useParam('day')
  const lastDay = addDays(today, a.advanceDays)
  const first = firstDay(a)
  const day = asked && asked >= today && asked <= lastDay ? asked : first
  const [picked, setPicked] = useState<number[]>([])
  const [torn, setTorn] = useState<Torn | null>(null)
  /** The times on their way to the server. They stay as they were asked for until every one has its answer. */
  const [sending, setSending] = useState<Slot[] | null>(null)
  const busy = sending !== null
  const bar = useRef<HTMLDivElement>(null)
  const q = useQuery(api.amenities.slots.queryOptions({ amenityId: a.id, day, unitId }, { placeholderData: keepPreviousData }))
  const mine = useQuery(api.amenities.mine.queryOptions()).data
  const book = useAct(api.amenities.book.mutationOptions(), { touch: ['amenities', 'billing'], feel: 'none' })
  const d = q.data
  const settled = d?.day === day && !q.isPlaceholderData
  const chosen = useMemo(() => (d && settled ? d.slots.filter((s) => s.open && picked.includes(s.startsAt.getTime())) : []), [d, settled, picked])
  // A time can go while it is being looked at. It leaves the choice as soon as it does.
  useEffect(() => {
    if (settled && !busy && chosen.length !== picked.length) setPicked(chosen.map((s) => s.startsAt.getTime()))
  }, [settled, busy, chosen, picked])
  const most = d && d.weeklyLimit > 0 ? Math.max(0, d.weeklyLimit - d.usedThisWeek) : 8

  const pickDay = (next: string) => {
    setPicked([])
    setAsked(next === first ? null : next)
  }
  const send = async (people: number, note: string): Promise<boolean> => {
    if (!unitId || !chosen.length || busy) return false
    setSending(chosen)
    const from = bar.current!.getBoundingClientRect()
    const made: Booking[] = []
    // One after another: each time is its own booking, and if one has just gone the rest are not lost.
    for (const s of chosen) {
      const b = await book.run({ amenityId: a.id, unitId, startsAt: s.startsAt, people, note })
      if (!b) break
      made.push(b)
    }
    setSending(null)
    if (!made.length) {
      // What was picked and typed stays, to try again. A time that has just gone drops out by itself.
      void q.refetch()
      return false
    }
    setPicked([])
    const missed = made.length < chosen.length ? t(`We got ${made.length} of the ${chosen.length} times. The rest had just been taken.`, `${chosen.length} में से ${made.length} समय मिले। बाकी अभी-अभी चले गए।`) : null
    setTorn({ visit: toVisits(made)[0]!, from, missed })
    return true
  }
  const taking = sending ?? chosen

  const facts = (
    <div className="space-y-4">
      <div>
        <h1 className="t-title">{t(a.name, placeHi(a.name))}</h1>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-ink-2 t-label">
          <span className="flex items-center gap-1.5"><Clock size={17} weight="bold" className="text-ink-3" aria-hidden />{t(a.hours, a.hours.replace(' to ', ' से '))}</span>
          {a.place && <span className="flex items-center gap-1.5"><MapPin size={17} weight="bold" className="text-ink-3" aria-hidden />{t(a.place, placeHi(a.place))}</span>}
        </p>
      </div>
      <p className="t-label">
        <span className="font-[700]">{priceWords(a, t)}</span>
        <span className="text-ink-2">
          {a.pricePaise > 0 && t(', on your next bill', ', अगले बिल में')}
          {t('. ', '। ')}
          {a.shared ? t(`Shared, up to ${a.capacity} people at a time.`, `एक समय में ${a.capacity} लोग तक।`) : t(`Yours alone for ${lengthWords(a.slotMinutes, t)}.`, `${lengthWords(a.slotMinutes, t)} सिर्फ़ आपकी।`)}
          {a.needsApproval && t(' The office confirms each booking.', ' हर बुकिंग ऑफिस मंज़ूर करता है।')}
        </span>
      </p>
    </div>
  )
  // The times go beside the calendar where there is room for both, and below it where there is not.
  const beside = wide && a.advanceDays > 13
  const times = (
    <div className={cx('space-y-5', beside && '@min-[40rem]:grid @min-[40rem]:grid-cols-[minmax(17rem,21rem)_minmax(0,1fr)] @min-[40rem]:items-start @min-[40rem]:gap-7 @min-[40rem]:space-y-0')}>
      {homes.length > 1 && <FlatChoice className={beside ? '@min-[40rem]:col-span-2' : undefined} label={t('Which flat', 'कौन सा फ्लैट')} value={unitId} onChange={(id) => { setUnitId(id); setPicked([]) }} flats={homes.map((h) => ({ unitId: h.unitId, unit: h.label }))} />}
      <Days place={a} day={day} today={today} lastDay={lastDay} onPick={pickDay} marked={new Set(mine?.upcoming.filter((b) => b.amenityId === a.id).map((b) => istDay(b.startsAt)))} />
      {q.isError && !d ? (
        <Trouble error={q.error} retry={() => void q.refetch()} compact />
      ) : !d ? (
        <div className="grid grid-cols-4 gap-2">{Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="h-[3.6rem]" />)}</div>
      ) : isPaused(d.why) ? (
        <OnHold unit={d.flat?.label ?? ''} />
      ) : (
        // Until the day that was chosen is there, these are the times of the one before. A tap on them would come to nothing.
        <div inert={!settled} className={cx('space-y-4 transition-opacity duration-150', !settled && 'opacity-50')}>
          {d.why && <p className="rounded-2xl bg-slab px-4 py-3.5 font-[600]" role="status">{reason(d.why, t)}</p>}
          {a.status === 'open' && <SlotGrid day={d} picked={picked} onPick={setPicked} most={most} />}
          {!d.why && d.flat && d.weeklyLimit > 0 && <p className="px-0.5 text-ink-3 t-small">{t(`${d.flat.label} can book here ${d.usedThisWeek ? (most === 1 ? 'once more' : `${most} more times`) : most === 1 ? 'once' : `${most} times`} that week.`, `${d.flat.label} उस हफ़्ते यहां ${d.usedThisWeek ? 'और ' : ''}${most} बार बुक कर सकता है।`)}</p>}
        </div>
      )}
    </div>
  )
  const booking = (
    <AnimatePresence>
      {taking.length > 0 && d && (
        <motion.div key="bar" ref={bar} initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0, transition: { duration: 0.12 } }} transition={spring.calm} className={torn || busy ? 'pointer-events-none' : undefined}>
          <BookingBar place={a} slots={taking} busy={busy} onBook={send} />
        </motion.div>
      )}
    </AnimatePresence>
  )

  return (
    <>
      {wide ? (
        <Page wide>
          <div className="grid grid-cols-[minmax(0,min(24rem,40%))_minmax(0,46rem)] items-start gap-9 pt-4">
            <div className="sticky top-6 space-y-5">
              <BackButton to={`${here}/bookings`} />
              <Hero place={a} still={Boolean(torn)} className="rounded-card" />
              {facts}
              <Rules rules={a.rules} open />
            </div>
            <div className="@container space-y-6 pt-14">{times}{booking}</div>
          </div>
        </Page>
      ) : (
        <div className="mx-auto max-w-2xl">
          <Hero place={a} still={Boolean(torn)}><span className="absolute left-3 top-[calc(0.75rem+var(--safe-top))] rounded-full bg-card shadow-lift [&_button]:!m-0"><BackButton to={`${here}/bookings`} /></span></Hero>
          <div className="space-y-6 px-4 pb-6 pt-5">
            {facts}
            {times}
            <Rules rules={a.rules} />
          </div>
          <div data-action-bar className="sticky bottom-[var(--tabbar)] z-10 px-3">{booking}</div>
        </div>
      )}
      <TornTicket torn={torn} onDone={() => go(`${here}/bookings`, 'pop', { replace: true, state: { fresh: torn?.visit.first.id } })} />
    </>
  )
}

/** The place from above. It arrives from its card on the page before, and what lies on it travels along. `still` is for leaving with a ticket, which is then the one thing that moves. */
function Hero({ place: a, still, className, children }: { place: Place; still: boolean; className?: string; children?: ReactNode }) {
  const morph = useMorph(useLocation().pathname)
  return (
    <div className={cx('relative overflow-hidden', className)} style={still ? undefined : morph}>
      <Plan kind={a.kind} className={cx('block w-full', PICTURE, a.status === 'closed' && 'opacity-60 grayscale')} />
      {children}
    </div>
  )
}

/** Two weeks to tap from, and the whole calendar for a party planned ahead. */
function Days({ place: a, day, today, lastDay, onPick, marked }: { place: Place; day: string; today: string; lastDay: string; onPick: (d: string) => void; marked: Set<string> }) {
  const { t } = useWords()
  const wide = useWide()
  const [far, setFar] = useState(false)
  const from = day <= addDays(today, 13) ? today : addDays(day, -3)
  const days = Array.from({ length: Math.min(14, a.advanceDays + 1) }, (_, i) => addDays(from, i)).filter((x) => x <= lastDay)
  if (wide && a.advanceDays > 13) return <div className="card max-w-[23rem] p-4"><Month day={day} today={today} lastDay={lastDay} onPick={onPick} marked={marked} /></div>
  return (
    <div>
      <DayStrip label={t('Day', 'दिन')} days={days} value={day} onChange={onPick} mark={(x) => marked.has(x) && <Lamp tone={x === day ? 'bay' : 'enamel'} size={7} />} />
      {a.advanceDays > 13 && (
        <button type="button" onClick={() => setFar(true)} className="mt-2 flex min-h-11 items-center gap-2 rounded-xl px-1 font-[620] text-enamel-text">
          <CalendarBlank size={19} weight="bold" aria-hidden />{t('Choose another date', 'कोई और तारीख चुनें')}
        </button>
      )}
      <Sheet open={far} onClose={() => setFar(false)} title={t('Choose a date', 'तारीख चुनें')} width={420}>
        <Month day={day} today={today} lastDay={lastDay} marked={marked} onPick={(x) => { onPick(x); setFar(false) }} />
      </Sheet>
    </div>
  )
}

function Month({ day, today, lastDay, onPick, marked }: { day: string; today: string; lastDay: string; onPick: (d: string) => void; marked: Set<string> }) {
  const { t } = useWords()
  const [month, setMonth] = useState(day.slice(0, 7))
  return (
    <>
      <MonthNav month={month} onChange={setMonth} min={today.slice(0, 7)} max={lastDay.slice(0, 7)} className="mb-3" />
      <MonthGrid
        month={month}
        className="pb-2"
        cell={(x) => {
          const off = x < today || x > lastDay
          return (
            <button type="button" disabled={off} aria-pressed={x === day} aria-label={t(fmtDate(x, { weekday: true }), dateHi(fmtDate(x, { weekday: true })))} onClick={() => onPick(x)} className={cx('relative grid aspect-square w-full place-items-center rounded-xl font-[640] t-num disabled:font-[450] disabled:text-ink-3 disabled:opacity-45', x === day ? 'bg-enamel text-white enamelled' : !off && 'bg-card shadow-[inset_0_0_0_1px_var(--line)] hover:bg-slab')}>
              {Number(x.slice(8))}
              {marked.has(x) && <Lamp tone={x === day ? 'bay' : 'enamel'} size={6} className="absolute bottom-1" />}
            </button>
          )
        }}
      />
    </>
  )
}

function Rules({ rules, open }: { rules: string[]; open?: boolean }) {
  const { t } = useWords()
  if (!rules.length) return null
  return (
    <details open={open} className="group rounded-2xl bg-slab/60 px-4">
      <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-3 font-[640] [&::-webkit-details-marker]:hidden">
        {t('Good to know before you come', 'आने से पहले जान लें')}
        <CaretDown size={18} weight="bold" className="text-ink-3 transition-transform duration-150 group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="space-y-2 pb-4 text-ink-2">{rules.map((r) => <li key={r} className="grid grid-cols-[1.1rem_minmax(0,1fr)] leading-snug"><span className="mt-[0.5em] size-1.5 rounded-full bg-ink-3" aria-hidden />{r}</li>)}</ul>
    </details>
  )
}
