import { Plus, SlidersHorizontal } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Plan } from '@/art/Plans'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useBack, useGo, useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { PlaceForm } from './PlaceForm'
import { priceWords, useHere, type Place } from './words'
import { inWords } from './placeWords'

const english = (en: string) => en

/** What can be booked and on what terms. The list on one side, the terms of one place on the other. */
export function AmenitySetup() {
  const api = useApi()
  const here = useHere()
  const wide = useWide()
  const may = useMe().can('amenity.manage')
  const go = useGo()
  const back = useBack(`${here}/bookings/setup`)
  const [picked, setPicked] = useParam('place')
  // On a phone a place opens as a page of its own, and the way back is the list.
  const open = (id: string) => (wide ? setPicked(id) : go(`${here}/bookings/setup?place=${id}`))
  const places = useQuery(api.amenities.list.queryOptions())
  const list = places.data ?? []
  const place = list.find((a) => a.id === picked) ?? (wide && picked !== 'new' ? list[0] : undefined)
  const making = picked === 'new' && may
  const add = may && <Button icon={Plus} full={!wide} onClick={() => open('new')}>Add a place</Button>
  const form = making ? (
    <PlaceForm key="new" place={null} nextSort={Math.max(0, ...list.map((a) => a.sort)) + 1} onSaved={(id) => setPicked(id)} onCancel={() => (wide ? setPicked(null) : back())} />
  ) : place ? (
    may ? <PlaceForm key={place.id} place={place} nextSort={place.sort} onSaved={() => !wide && back()} onCancel={() => setPicked(null)} /> : <ReadOnly place={place} />
  ) : null

  if (!wide && form) return <Page title={making ? 'Add a place' : place!.name} back={`${here}/bookings/setup`} key="form">{form}</Page>
  return (
    <Page wide title="Places and rules" back={`${here}/bookings`} actions={wide && !(places.isSuccess && !list.length) ? add : undefined}>
      <Await query={places} skeleton={<SkeletonRows rows={6} />} empty={making ? undefined : <Empty icon={SlidersHorizontal} title="No places yet" action={add || undefined}>Start with the one people ask about most. You can change its hours, price and rules at any time.</Empty>}>
        {() => (
          <div className={wide ? 'grid grid-cols-[16rem_minmax(0,1fr)] items-start gap-6 min-[1280px]:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)] min-[1280px]:gap-8' : undefined}>
            <ul className={cx('ruled card', wide ? 'sticky top-[calc(5rem+var(--strip,0px))] max-h-[calc(100dvh-6rem)] overflow-y-auto' : 'overflow-clip')}>
              {list.map((a) => (
                <li key={a.id}>
                  <button type="button" aria-pressed={place?.id === a.id && !making} onClick={() => open(a.id)} className={cx('flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors duration-100', wide && place?.id === a.id && !making ? 'bg-enamel-soft' : 'hover:bg-slab/50 active:bg-slab')}>
                    <Plan kind={a.kind} className={cx('h-11 w-[4.25rem] shrink-0 rounded-lg', a.status === 'closed' && 'opacity-50 grayscale')} />
                    <span className="min-w-0 flex-1"><span className="block font-[640] leading-snug [overflow-wrap:anywhere]">{a.name}</span><span className="mt-0.5 block text-ink-2 t-small">{priceWords(a, english)}, <span className="whitespace-nowrap">{a.hours}</span></span></span>
                    {a.status === 'closed' && <Status tone="stop" bare>Closed</Status>}
                  </button>
                </li>
              ))}
            </ul>
            {wide ? form : list.length > 0 && add && <div className="mt-4">{add}</div>}
          </div>
        )}
      </Await>
    </Page>
  )
}

/** Head office can read the terms. The society's admin sets them. */
function ReadOnly({ place: a }: { place: Place }) {
  return (
    <section className="card max-w-2xl overflow-hidden">
      <Plan kind={a.kind} className="h-44 w-full" />
      <div className="space-y-4 p-6">
        <h2 className="t-title">{a.name}</h2>
        <p className="text-lg leading-relaxed">{inWords(a)}</p>
        {a.rules.length > 0 && <ul className="list-disc space-y-1.5 pl-5 text-ink-2">{a.rules.map((r) => <li key={r}>{r}</li>)}</ul>}
        <p className="border-t border-line pt-4 text-ink-3 t-label">The society’s admin sets these.</p>
      </div>
    </section>
  )
}
