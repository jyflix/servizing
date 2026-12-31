import { Coin, PhoneCall, ShieldCheck } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { addDays, istDay } from '@shared/time'
import { Plan } from '@/art/Plans'
import { useBase } from '@/app/base'
import { useSociety } from '@/app/me'
import { useApiClient } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { goto, useMorph } from '@/lib/nav'
import { ButtonLink } from '@/ui/Button'
import { Lamp } from '@/ui/Lamp'
import { isPaused, onDay, priceWords, reason, useHere, type Place } from './words'

/** How many days to look through before saying "fully booked". */
const LOOK = 4

/** The first time this flat could really take, asked for a day at a time and no further than needed. */
export function useNextFree(a: Place) {
  const client = useApiClient()
  return useQuery({
    queryKey: [['amenities', 'nextFree'], { input: { amenityId: a.id }, type: 'query' }],
    enabled: a.status === 'open',
    staleTime: 60_000,
    queryFn: async (): Promise<{ at: Date | null; why: string | null }> => {
      const today = istDay()
      let why: string | null = null
      for (let i = 0; i <= Math.min(a.advanceDays, LOOK); i++) {
        const day = await client.amenities.slots.query({ amenityId: a.id, day: addDays(today, i) })
        const slot = day.slots.find((s) => s.open)
        if (slot) return { at: slot.startsAt, why: null }
        why = day.why
        if (why && !/^\S+ has used its/.test(why)) break
      }
      return { at: null, why }
    },
  })
}

/** When a place can next be had, in a few words. */
export function NextFree({ place: a }: { place: Place }) {
  const { t, day, time } = useWords()
  const next = useNextFree(a)
  if (a.status === 'closed') return <span className="text-stop-text">{t('Closed for now', 'अभी बंद है')}</span>
  if (a.myNext?.status === 'confirmed' && !a.shared) return <span className="flex items-center gap-1.5 text-enamel-text"><Lamp tone="enamel" />{t(`Yours ${onDay(day(a.myNext.startsAt))}, ${time(a.myNext.startsAt)}`, `आपकी: ${day(a.myNext.startsAt)}, ${time(a.myNext.startsAt)}`)}</span>
  if (a.shared && a.openNow && a.freeNow > 0) return <span className="flex items-center gap-1.5 text-go-text"><Lamp tone="go" />{t(`Open now, room for ${a.freeNow}`, `अभी खुला है, ${a.freeNow} की जगह`)}</span>
  if (!next.data) return <span className="text-ink-3">{next.isError ? a.hours : ' '}</span>
  if (next.data.at) return <span>{t(`Free ${onDay(day(next.data.at))}, ${time(next.data.at)}`, `खाली: ${day(next.data.at)}, ${time(next.data.at)}`)}</span>
  if (isPaused(next.data.why)) return <span className="text-bay-text">{t('On hold for your flat', 'आपके फ्लैट के लिए रुकी है')}</span>
  if (next.data.why) return <span className="line-clamp-2">{reason(next.data.why, t)}</span>
  return <span>{t('Full for the next few days', 'अगले कुछ दिन भरी है')}</span>
}

/** A place to book, seen from above, with what it costs and when it is next free. The picture grows into the page it opens. */
export function PlaceCard({ place: a, compact }: { place: Place; compact?: boolean }) {
  const { t } = useWords()
  const to = `${useHere()}/bookings/${a.id}`
  const morph = useMorph(to)
  const shut = a.status === 'closed'
  return (
    <Link to={to} viewTransition onClick={() => goto('push')} className="group block min-w-0 rounded-[1.25rem] transition-transform duration-100 active:scale-[0.98]">
      <span className="relative block overflow-hidden rounded-[1.25rem]" style={morph}>
        <Plan kind={a.kind} className={cx('block aspect-[8/5] w-full', shut && 'opacity-60 grayscale')} />
        {a.needsApproval && !compact && !shut && <span className="absolute bottom-2 left-2 rounded-lg bg-[rgb(12_19_16/0.78)] px-2 py-0.5 text-white t-small">{t('The office confirms', 'ऑफिस मंज़ूरी देगा')}</span>}
      </span>
      <span className="mt-2 flex items-baseline justify-between gap-2 px-1">
        <span className="min-w-0 font-[680] leading-snug [overflow-wrap:anywhere]">{a.name}</span>
        {!compact && <span className={cx('shrink-0 t-small', a.pricePaise ? 'font-[650]' : 'text-ink-3')}>{priceWords(a, t).split(' for ')[0]}</span>}
      </span>
      <span className="mt-0.5 block min-h-[1.15rem] px-1 text-ink-2 t-small"><NextFree place={a} /></span>
    </Link>
  )
}

/** Bookings have been paused over an old bill. Said once, kindly, with the way out and what is never touched. */
export function OnHold({ unit }: { unit: string }) {
  const { t } = useWords()
  const base = useBase()
  const { helpdesk } = useSociety()
  return (
    <section className="rounded-card bg-bay-soft p-5 text-bay-text" aria-label={t('Bookings are on hold', 'बुकिंग रुकी हुई है')}>
      <h2 className="t-heading">{t(`Bookings are on hold for ${unit}`, `${unit} के लिए बुकिंग रुकी हुई है`)}</h2>
      <p className="mt-1.5 max-w-[52ch]">{t('An old bill is still unpaid. Bookings open again as soon as the office has your payment, and tickets you already have still stand. If you need more time, talk to them. They can help.', 'एक पुराना बिल बाकी है। भुगतान पहुंचते ही बुकिंग फिर खुल जाएगी। जो टिकट आपके पास हैं वे चलेंगे। थोड़ा और समय चाहिए तो ऑफिस से बात करें, वे मदद करेंगे।')}</p>
      <div className="mt-4 grid max-w-md grid-cols-2 gap-2.5">
        <ButtonLink to={`${base}/bills`} icon={Coin} className="!px-3">{t('See the bill', 'बिल देखें')}</ButtonLink>
        {helpdesk.phone && <a href={`tel:${helpdesk.phone}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-control bg-card px-3 text-center font-[640] leading-tight text-ink active:scale-[0.985]"><PhoneCall size={20} weight="bold" aria-hidden />{t('Call the office', 'ऑफिस को फ़ोन करें')}</a>}
      </div>
      <p className="mt-4 flex items-start gap-2 t-label"><ShieldCheck size={19} weight="fill" className="mt-px shrink-0" aria-hidden />{t('The gate, water, power, lifts, complaints and SOS work as they always do.', 'गेट, पानी, बिजली, लिफ्ट, शिकायत और SOS पहले की तरह चलते रहेंगे।')}</p>
    </section>
  )
}
