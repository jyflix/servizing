import { ArrowRight, Minus, Plus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { rupees } from '@shared/money'
import { placeHi } from '@/features/gate/placeWords'
import { useApi } from '@/lib/api'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Chips, Field, Input, Textarea } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { lengthOf } from './SlotGrid'
import { tornBottom } from './Ticket'
import { useDraft } from '@/lib/draft'
import { forCrowds, lengthWords, useSpan, whole, type Place, type Slot } from './words'

/** What a stretch of time costs, said the way it will appear on the bill. */
export function useCost(place: Place, count: number): string {
  const api = useApi()
  const { t } = useWords()
  const gst = useQuery(api.billing.rates.queryOptions(undefined, { enabled: place.pricePaise > 0, staleTime: 10 * 60_000 })).data
  if (!place.pricePaise) return t('Free', 'मुफ़्त')
  const total = rupees(place.pricePaise * count)
  const tax = gst?.gst === 'always' ? t(` plus ${gst.gstPct}% GST`, ` और ${gst.gstPct}% GST`) : ''
  return place.needsApproval ? t(`${total}${tax}, on your next bill if the office says yes`, `${total}${tax}, मंज़ूरी मिलने पर अगले बिल में`) : t(`${total}${tax}, on your next bill`, `${total}${tax}, अगले बिल में`)
}

/** The ticket before it is torn off: when, how many and what it costs, with the one button that books it. */
export function BookingBar({ place: a, slots, busy, onBook }: { place: Place; slots: Slot[]; busy: boolean; onBook: (people: number, note: string) => Promise<boolean> }) {
  const { t } = useWords()
  const span = useSpan()
  const cost = useCost(a, slots.length)
  const room = a.shared ? Math.min(...slots.map((s) => s.left)) : 12
  const [asked, setAsked] = useState(a.shared ? 1 : 2)
  const [more, setMore] = useState(false)
  const people = Math.min(asked, Math.max(1, room))
  const crowd = forCrowds(a.kind) && !a.shared
  const step = (by: number) => {
    haptic('tap')
    setAsked(Math.min(room, Math.max(1, people + by)))
  }
  const btn = 'grid size-11 place-items-center rounded-xl bg-slab active:scale-90 disabled:opacity-35'
  return (
    <div className="relative" style={{ filter: 'drop-shadow(0 -4px 18px rgb(10 18 14 / 0.2))' }}>
      {/* Keeps what scrolls behind from showing through the holes. */}
      <span className="absolute inset-x-0 bottom-0 h-2.5 bg-paper" aria-hidden />
      <div className="relative rounded-t-[1.25rem] bg-card px-4 pb-6 pt-3.5" style={tornBottom}>
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-lg font-[740] leading-snug [font-stretch:104%] t-num">{whole(span({ startsAt: slots[0]!.startsAt, endsAt: slots.at(-1)!.endsAt }))}</span>
          <span className="text-ink-2 t-label">{lengthWords(lengthOf(slots), t)}</span>
        </p>
        <p className="mt-0.5 text-ink-2 t-label">{cost}</p>
        <div className="mt-3 flex items-center gap-3">
          {!crowd && (
            <div className="flex shrink-0 items-center gap-1" role="group" aria-label={t('How many people', 'कितने लोग')}>
              <button type="button" className={btn} aria-label={t('Fewer', 'कम')} disabled={people <= 1} onClick={() => step(-1)}><Minus size={18} weight="bold" /></button>
              <output className="w-14 text-center leading-none" aria-live="polite"><span className="block text-xl t-figure t-num">{people}</span><span className="mt-0.5 block text-ink-3 t-small">{t(people === 1 ? 'person' : 'people', 'लोग')}</span></output>
              <button type="button" className={btn} aria-label={t('More', 'ज़्यादा')} disabled={people >= room} onClick={() => step(1)}><Plus size={18} weight="bold" /></button>
            </div>
          )}
          {crowd || a.needsApproval ? (
            <Button className="flex-1" after={ArrowRight} onClick={() => setMore(true)}>{t('Next', 'आगे')}</Button>
          ) : (
            <Button className="flex-1" busy={busy} onClick={() => void onBook(people, '')}>{t('Book it', 'बुक करें')}</Button>
          )}
        </div>
      </div>
      <Sheet open={more} onClose={() => !busy && setMore(false)} title={t(a.name, placeHi(a.name))} sub={span({ startsAt: slots[0]!.startsAt, endsAt: slots.at(-1)!.endsAt })}>
        <Details place={a} cost={cost} busy={busy} crowd={crowd} people={people} onBook={onBook} />
      </Sheet>
    </div>
  )
}

/** For the hall and the like: how many guests, and what it is for, so the office can say yes without ringing back. */
function Details({ place: a, cost, busy, crowd, people, onBook }: { place: Place; cost: string; busy: boolean; crowd: boolean; people: number; onBook: (people: number, note: string) => Promise<boolean> }) {
  const { t } = useWords()
  const [{ guests, note }, set, sent] = useDraft(`book ${a.id}`, { guests: '', note: '' })
  const n = crowd ? Number(guests) : people
  const good = Number.isInteger(n) && n >= 1 && n <= 500
  return (
    <form className="space-y-5 pb-2" onSubmit={async (e) => { e.preventDefault(); if (good && (await onBook(n, note.trim()))) sent() }}>
      {crowd && (
        <Field label={t('About how many people?', 'करीब कितने लोग?')}>
          <Chips label={t('How many people', 'कितने लोग')} value={guests} onChange={(v) => set({ guests: v })} options={['20', '40', '60', '100'].map((v) => ({ value: v, label: v }))} className="mb-2.5" />
          <Input inputMode="numeric" value={guests} onChange={(e) => set({ guests: e.target.value.replace(/\D/g, '').slice(0, 3) })} placeholder={t('Or type a number', 'या संख्या लिखें')} aria-label={t('How many people', 'कितने लोग')} />
        </Field>
      )}
      <Field label={t('What is it for?', 'किस काम के लिए?')} hint={a.needsApproval ? t('The office reads this before it answers.', 'जवाब देने से पहले ऑफिस यह पढ़ता है।') : undefined}>
        <Textarea rows={2} maxLength={200} value={note} onChange={(e) => set({ note: e.target.value })} className="!min-h-[4.5rem]" placeholder={t('Tara’s sixth birthday, lunch for family', 'तारा का छठा जन्मदिन, परिवार के लिए खाना')} />
      </Field>
      <p className="rounded-2xl bg-slab/70 px-4 py-3 font-[600]">{cost}</p>
      <Button type="submit" size="l" full busy={busy} disabled={!good}>{!good ? t('Say how many people', 'लोगों की संख्या बताएं') : a.needsApproval ? t('Ask the office', 'ऑफिस से मांगें') : t('Book it', 'बुक करें')}</Button>
    </form>
  )
}
