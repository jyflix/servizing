import { CalendarCheck, House } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { useMe } from '@/app/me'
import { placeHi } from '@/features/gate/placeWords'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Row, Rows, Section } from '@/ui/Surface'
import { OnHold, PICTURE, PlaceCard, useNextFree } from './places'
import { Flight, flying, Ticket } from './Ticket'
import { bookingWords, isPaused, toVisits, useHere, useSpan, whole, type Place, type Visit } from './words'
import { VisitSheet } from './VisitSheet'

/** My tickets, then every place I can book. */
export function Bookings() {
  const api = useApi()
  const me = useMe()
  const here = useHere()
  const wide = useWide()
  const { t } = useWords()
  const [id, setId] = useParam('id')
  const places = useQuery(api.amenities.list.queryOptions())
  const mine = useQuery(api.amenities.mine.queryOptions())
  const lives = me.homes.some((h) => h.status === 'active' && h.livesHere)
  const upcoming = toVisits(mine.data?.upcoming ?? [])
  const past = toVisits(mine.data?.past ?? []).toReversed()
  const open = [...upcoming, ...past].find((v) => v.parts.some((b) => b.id === id)) ?? null

  const tickets = upcoming.length > 0 && <Tickets visits={upcoming} onOpen={setId} />
  const earlier = past.length > 0 && <Earlier visits={past} onOpen={setId} />
  return (
    <Page title={t('Bookings', 'बुकिंग')} back={here} wide={wide}>
      <Await
        query={places}
        empty={<Empty icon={CalendarCheck} title={t('No places to book yet', 'अभी बुक करने की कोई जगह नहीं')}>{t('When the office opens the court, the hall or the pool for booking, you will find them here.', 'ऑफिस कोर्ट, हॉल या पूल की बुकिंग खोलेगा तो वे यहां दिखेंगे।')}</Empty>}
        skeleton={<div className="grid grid-cols-2 gap-x-3.5 gap-y-6 min-[900px]:grid-cols-4">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i}><Skeleton className={cx(PICTURE, '!rounded-[1.25rem]')} /><Skeleton className="mt-3 h-4 w-3/5" /></div>)}</div>}
      >
        {(list) => {
          const probe = list.find((a) => a.status === 'open')
          return (
            <div className={wide ? cx('grid items-start gap-9', upcoming.length || past.length ? 'grid-cols-[minmax(0,1fr)_minmax(20rem,25rem)]' : '') : 'space-y-8'}>
              {!wide && tickets}
              <div className="space-y-6">
                {lives ? probe && <Hold place={probe} /> : <p className="flex items-start gap-3 rounded-card bg-slab p-4"><House size={24} weight="duotone" className="shrink-0 text-ink-2" aria-hidden />{t('These are for the people living in your flat. If you need one yourself, the office can book it for you.', 'ये आपके फ्लैट में रहने वालों के लिए हैं। आपको चाहिए तो ऑफिस बुक कर सकता है।')}</p>}
                <Section title={t('Book a place', 'जगह बुक करें')}>
                  <div className={cx('grid gap-x-3.5 gap-y-6', wide ? 'grid-cols-[repeat(auto-fill,minmax(11.75rem,1fr))]' : 'grid-cols-2')}>
                    {list.map((a) => <PlaceCard key={a.id} place={a} />)}
                  </div>
                </Section>
              </div>
              {wide ? (tickets || earlier) && <div className="space-y-8">{tickets}{earlier}</div> : earlier}
            </div>
          )
        }}
      </Await>
      <VisitSheet visit={open} missing={Boolean(id && mine.data && !open)} onClose={() => setId(null)} />
    </Page>
  )
}

function Hold({ place }: { place: Place }) {
  const unit = useMe().homes.find((h) => h.status === 'active' && h.livesHere)?.label ?? ''
  return isPaused(useNextFree(place).data?.why ?? null) ? <OnHold unit={unit} /> : null
}

function Tickets({ visits, onOpen }: { visits: Visit[]; onOpen: (id: string) => void }) {
  const { t } = useWords()
  const wide = useWide()
  const { state } = useLocation() as { state: { fresh?: string } | null }
  // The one that was torn off a moment ago is on its way here, so it has to be in sight.
  const [fresh, setFresh] = useState(state?.fresh)
  const isFresh = (v: Visit) => Boolean(fresh) && v.parts.some((b) => b.id === fresh)
  useEffect(() => {
    const landed = setTimeout(() => setFresh(undefined), 900)
    return () => clearTimeout(landed)
  }, [])
  // Two on a phone, so the places to book stay within reach.
  const most = wide ? 4 : 2
  const [all, setAll] = useState(() => visits.findIndex(isFresh) >= most)
  const shown = all || visits.length === most + 1 ? visits : visits.slice(0, most)
  return (
    <Section title={t('Your tickets', 'आपके टिकट')}>
      <Flight />
      <ul className="space-y-3.5">
        {shown.map((v) => (
          <li key={v.key} style={isFresh(v) ? flying : undefined}>
            <button type="button" onClick={() => onOpen(v.first.id)} className="block w-full transition-transform duration-100 active:scale-[0.985]"><Ticket visit={v} /></button>
          </li>
        ))}
      </ul>
      {visits.length > shown.length && <Button tone="slab" full className="mt-3.5" onClick={() => setAll(true)}>{t(`Show all ${visits.length}`, `सभी ${visits.length} देखें`)}</Button>}
    </Section>
  )
}

function Earlier({ visits, onOpen }: { visits: Visit[]; onOpen: (id: string) => void }) {
  const { t, day } = useWords()
  const span = useSpan()
  const [n, setN] = useState(5)
  return (
    <Section title={t('Past and cancelled', 'पुरानी और रद्द')}>
      <Rows>
        {visits.slice(0, n).map((v) => {
          const s = bookingWords[v.first.status]
          return <Row key={v.key} title={t(v.first.amenity, placeHi(v.first.amenity))} sub={whole(`${day(v.startsAt)}, ${span(v)}`)} end={v.first.status === 'confirmed' ? undefined : <Status bare tone={s.tone}>{t(s.en, s.hi)}</Status>} onClick={() => onOpen(v.first.id)} />
        })}
        {visits.length > n && <li><button type="button" onClick={() => setN(n + 25)} className="w-full py-3.5 text-center font-[640] text-enamel-text hover:bg-slab/50">{t('Show more', 'और देखें')}</button></li>}
      </Rows>
    </Section>
  )
}
