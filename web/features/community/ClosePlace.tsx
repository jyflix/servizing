import { CheckCircle } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { plural, rupees } from '@shared/money'
import { addDays, fmtDate, istDay, present } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useAct, useApi, useApiClient } from '@/lib/api'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Await, SkeletonRows } from '@/ui/Feedback'
import { Chips, Field, Input, Switch, Textarea } from '@/ui/Form'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Row, Rows } from '@/ui/Surface'
import { useDraft } from '@/lib/draft'
import type { Booking, Place } from './words'

const usual = ['Under repair', 'Being repainted', 'Deep cleaning', 'Taken for a society event', 'Water being treated']

/** Everyone who has this place booked from now on. The server answers a month at a time, so the months are read in turn. */
function useAhead(place: Place | null) {
  const client = useApiClient()
  return useQuery({
    queryKey: [['amenities', 'ahead'], { input: { amenityId: place?.id }, type: 'query' }],
    enabled: Boolean(place),
    queryFn: async (): Promise<Booking[]> => {
      const today = istDay()
      const found = new Map<string, Booking>()
      for (let from = 0; from <= place!.advanceDays; from += 31) {
        const { bookings } = await client.amenities.calendar.query({ from: addDays(today, from), to: addDays(today, from + 30), amenityId: place!.id })
        for (const b of bookings) if (b.startsAt.getTime() > present()) found.set(b.id, b)
      }
      return [...found.values()]
    },
  })
}

/** Shuts a place for a while. Before anything happens it shows whose plans that spoils, with their numbers. */
export function ClosePlace({ place, onClose }: { place: Place | null; onClose: () => void }) {
  const [kept, setKept] = useState(place)
  if (place && place !== kept) setKept(place)
  return <Sheet open={Boolean(place)} onClose={onClose} kind="side" title={`Close ${kept?.name ?? ''}`} sub="Nobody can book it until you open it again.">{kept && <Form key={kept.id} place={kept} onDone={onClose} />}</Sheet>
}

function Form({ place: a, onDone }: { place: Place; onDone: () => void }) {
  const base = useBase()
  const me = useMe()
  const api = useApi()
  const [{ why, until, drop }, set, sent] = useDraft(`close ${a.id}`, { why: '', until: '', drop: true })
  const ahead = useAhead(a)
  const close = useAct(api.amenities.setStatus.mutationOptions(), {
    touch: ['amenities', 'billing'],
    done: (r, _, here) => (r.onBills.length && here ? null : r.cancelled ? `Closed. ${plural(r.cancelled, 'booking')} cancelled, and each family has been told.` : r.upcoming ? `Closed. ${plural(r.upcoming, 'booking')} still ${r.upcoming === 1 ? 'stands' : 'stand'}, so please let them know.` : 'Closed. Nobody had it booked.'),
    always: () => sent(),
    onDone: (r) => { if (!r.onBills.length) onDone() },
  })
  const note = `${why.trim().replace(/[.\s]+$/, '')}${until ? ` until ${fmtDate(until, { weekday: true })}` : ''}.`
  const hit = ahead.data?.filter((b) => !until || istDay(b.startsAt) <= until) ?? []
  const spared = (ahead.data?.length ?? 0) - hit.length
  const billed = close.last?.onBills ?? []
  if (billed.length)
    return (
      <div className="space-y-5 pb-2">
        <p className="flex items-start gap-3 rounded-2xl bg-go-soft px-4 py-3.5 font-[600] text-go-text"><CheckCircle size={22} weight="fill" className="shrink-0" aria-hidden />{a.name} is closed. {plural(close.last!.cancelled, 'booking')} cancelled, and each family has been told.</p>
        <section>
          <h3 className="t-heading">{billed.length === 1 ? 'One of them is on a bill already' : `${billed.length} of them are on a bill already`}</h3>
          <p className="mt-1.5 text-ink-2">A bill that has gone out does not change by itself. Accounts can cancel it and make it again, without the booking.</p>
          <Rows className="mt-3">
            {billed.map((b) => <Row key={`${b.unit} ${b.number}`} lead={<Plate label={b.unit} size="s" />} title={b.number} sub="On this bill" end={<span className="font-[660] t-num">{rupees(b.amountPaise)}</span>} to={me.can('bill.view') ? `${base}/bills?q=${encodeURIComponent(b.number)}` : undefined} />)}
          </Rows>
        </section>
        <Button size="l" full onClick={onDone}>Done</Button>
      </div>
    )
  return (
    <div className="space-y-6 pb-2">
      <Field label="Why is it closed?" hint="Residents read this where the place used to be.">
        <Chips label="Usual reasons" value={why} onChange={(v) => set({ why: v })} options={usual.map((u) => ({ value: u, label: u }))} className="mb-3" />
        <Textarea rows={2} maxLength={110} value={why} onChange={(e) => set({ why: e.target.value })} className="!min-h-[4.25rem]" />
      </Field>
      <Field label="Closed until" optional className="max-w-60"><Input type="date" min={istDay()} value={until} onChange={(e) => set({ until: e.target.value })} /></Field>
      <Await query={ahead} skeleton={<SkeletonRows rows={3} />}>
        {() =>
          hit.length ? (
            <section>
              <h3 className="t-heading">{plural(hit.length, 'booking')} in the way</h3>
              <Rows className="mt-3">
                {hit.slice(0, 40).map((b) => <Row key={b.id} lead={<Plate label={b.unit} size="s" />} title={b.bookedBy} sub={b.when} end={<CallButton phone={b.phone} name={b.bookedBy} />} />)}
              </Rows>
              {hit.length > 40 && <p className="mt-2 text-ink-3 t-small">And {hit.length - 40} more.</p>}
              <div className="card mt-3 px-4 py-1">
                <Switch checked={drop} onChange={(v) => set({ drop: v })} label={ahead.data!.length === hit.length ? 'Cancel them and tell each family' : `Cancel every booking ahead, ${ahead.data!.length} in all`} sub={drop ? 'What they were to pay comes off the next bill. If it is on a bill already, you are told which.' : 'They keep their times, in case the work is over early. Please call them.'} />
              </div>
              {drop && spared > 0 && <p className="mt-2 text-bay-text t-label">{plural(spared, 'booking')} after that date would be cancelled too. Turn this off if they should stay.</p>}
            </section>
          ) : (
            <p className="flex items-center gap-3 rounded-2xl bg-go-soft px-4 py-3.5 font-[600] text-go-text"><CheckCircle size={22} weight="fill" className="shrink-0" aria-hidden />Nobody has it booked{until ? ' in that time' : ''}.</p>
          )
        }
      </Await>
      <Button size="l" full tone={why.trim().length < 3 ? 'slab' : 'stop'} disabled={why.trim().length < 3 || !ahead.data} busy={close.busy} onClick={() => void close.run({ amenityId: a.id, status: 'closed', note, cancelBookings: drop && hit.length > 0 })}>
        {why.trim().length < 3 ? 'Say why it is closed' : drop && hit.length ? `Close it and cancel ${plural(ahead.data!.length, 'booking')}` : 'Close it'}
      </Button>
    </div>
  )
}
