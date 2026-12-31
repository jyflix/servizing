import { Coin, PhoneCall, ShieldCheck } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { addDays, istDay } from '@shared/time'
import { Plan } from '@/art/Plans'
import { useBase } from '@/app/base'
import { useMe, useSociety } from '@/app/me'
import { placeHi } from '@/features/gate/placeWords'
import { useApiClient } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { goto, useMorph } from '@/lib/nav'
import { ButtonLink } from '@/ui/Button'
import { Lamp } from '@/ui/Lamp'
import { firstDay, isPaused, onDay, priceShort, reason, useHere, whole, type Place } from './words'

/** How many days to look through before saying "fully booked". */
const LOOK = 4

/** The first time this flat could really take, asked for a day at a time and no further than needed. Not asked for an owner who has let the flat. */
export function useNextFree(a: Place) {
  const client = useApiClient()
  const lives = useMe().homes.some((h) => h.status === 'active' && h.livesHere)
  return useQuery({
    queryKey: [['amenities', 'nextFree'], { input: { amenityId: a.id }, type: 'query' }],
    enabled: a.status === 'open' && lives,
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
function NextFree({ place: a, next }: { place: Place; next: ReturnType<typeof useNextFree> }) {
  const { t, day, time } = useWords()
  if (a.status === 'closed') return <span className="text-stop-text">{t('Closed for now', 'अभी बंद है')}</span>
  if (a.myNext?.status === 'confirmed' && !a.shared) return <span className="text-enamel-text"><Lamp tone="enamel" className="mr-1.5 -translate-y-px" />{whole(t(`Yours ${onDay(day(a.myNext.startsAt))}, ${time(a.myNext.startsAt)}`, `आपकी: ${day(a.myNext.startsAt)}, ${time(a.myNext.startsAt)}`))}</span>
  if (a.shared && a.openNow && a.freeNow > 0) return <span className="text-go-text"><Lamp tone="go" className="mr-1.5 -translate-y-px" />{t(`Open now, room for ${a.freeNow}`, `अभी खुला है, ${a.freeNow} की जगह`)}</span>
  if (!next.data) return <span className="text-ink-3">{next.isError || !next.isLoading ? t(a.hours, a.hours.replace(' to ', ' से ')) : ' '}</span>
  if (next.data.at) return <span>{whole(t(`Free ${onDay(day(next.data.at))}, ${time(next.data.at)}`, `खाली: ${day(next.data.at)}, ${time(next.data.at)}`))}</span>
  if (isPaused(next.data.why)) return <span className="text-bay-text">{t('On hold for your flat', 'आपके फ्लैट के लिए रुकी है')}</span>
  if (next.data.why) return <span className="line-clamp-2">{reason(next.data.why, t)}</span>
  return <span>{t('Full for the next few days', 'अगले कुछ दिन भरी है')}</span>
}

/** The picture of a place has one shape everywhere. It grows from the card into the page it opens, and any other shape would blur on the way. */
export const PICTURE = 'aspect-video'

/** A place to book, seen from above, with what it costs and when it is next free. It opens on that day. */
export function PlaceCard({ place: a, compact }: { place: Place; compact?: boolean }) {
  const { t } = useWords()
  const to = `${useHere()}/bookings/${a.id}`
  const morph = useMorph(to)
  const next = useNextFree(a)
  const day = next.data?.at ? istDay(next.data.at) : null
  const shut = a.status === 'closed'
  return (
    <Link to={day && day !== firstDay(a) ? `${to}?day=${day}` : to} viewTransition onClick={() => goto('push')} className="group block min-w-0 rounded-[1.25rem] transition-transform duration-100 active:scale-[0.98]">
      <span className="relative block overflow-hidden rounded-[1.25rem]" style={morph}>
        <Plan kind={a.kind} className={cx('block w-full', PICTURE, shut && 'opacity-60 grayscale')} />
        {a.needsApproval && !compact && !shut && <span className="absolute bottom-2 left-2 rounded-lg bg-[rgb(12_19_16/0.78)] px-2 py-0.5 text-white t-small">{t('On request', 'मंज़ूरी से')}</span>}
      </span>
      <span className="mt-2 flex items-baseline justify-between gap-2 px-1">
        <span className="min-w-0 font-[680] leading-snug [overflow-wrap:anywhere]">{t(a.name, placeHi(a.name))}</span>
        {!compact && <span className={cx('shrink-0 t-small', a.pricePaise ? 'font-[650]' : 'text-ink-3')}>{priceShort(a, t)}</span>}
      </span>
      <span className="mt-0.5 block min-h-[1.15rem] px-1 text-ink-2 t-small"><NextFree place={a} next={next} /></span>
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
