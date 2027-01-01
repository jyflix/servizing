import { MagnifyingGlass } from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { rupees } from '@shared/money'
import { addDays, istDay } from '@shared/time'
import { FlatPicker } from '@/features/gate/FlatPicker'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useLeft, useSettled } from '@/lib/hooks'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'
import { DayStrip } from '@/ui/Calendar'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Field, Input, SearchInput, Select, Stepper } from '@/ui/Form'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Row, Rows } from '@/ui/Surface'
import { SlotGrid } from './SlotGrid'
import { firstDay, forCrowds, type Place } from './words'

export interface Start {
  place?: Place
  day: string
  at?: Date
  /** Whose page the office came from. */
  flat?: Flat
}
interface Flat {
  id: string
  label: string
  who: string
}

/** For a family that phoned or walked in: whose flat, which place, what time. The same limits apply as in the app. */
export function BookForFlat({ start, places, onClose, onBooked }: { start: Start | null; places: Place[]; onClose: () => void; onBooked: (day: string) => void }) {
  const [kept, setKept] = useState(start)
  const [n, setN] = useState(0)
  // Whose booking it is stays while the office looks for another hour on the calendar. The button above it is for whoever calls next.
  const [caller, setCaller] = useState<Caller>(nobody)
  if (start && start !== kept) {
    setKept(start)
    setN(n + 1)
    if (!start.place) setCaller({ flat: start.flat ?? null, note: '' })
  }
  return <Sheet open={Boolean(start)} onClose={onClose} kind="side" width={620} title="Book for a flat">{kept && <Form key={n} start={kept} caller={caller} onCaller={(change) => setCaller((c) => ({ ...c, ...change }))} places={places.filter((a) => a.status === 'open')} onDone={(day) => { setCaller(nobody); onClose(); onBooked(day) }} />}</Sheet>
}

interface Caller {
  flat: Flat | null
  note: string
}
const nobody: Caller = { flat: null, note: '' }

function Form({ start, caller: { flat, note }, onCaller, places, onDone }: { start: Start; caller: Caller; onCaller: (change: Partial<Caller>) => void; places: Place[]; onDone: (day: string) => void }) {
  const api = useApi()
  const today = istDay()
  // The note is that family's as well.
  const setFlat = (f: Flat | null) => onCaller({ flat: f, note: '' })
  const [placeId, setPlaceId] = useState(start.place?.id ?? places[0]?.id ?? '')
  const place = places.find((a) => a.id === placeId)
  // A place whose last time of today has begun is looked at from tomorrow.
  const startOn = (a: Place | undefined, wanted: string) => (a && wanted < firstDay(a) ? firstDay(a) : wanted)
  const [day, setDay] = useState(start.at ? start.day : startOn(place, start.day))
  const [picked, setPicked] = useState<number[]>(start.at ? [start.at.getTime()] : [])
  const [people, setPeople] = useState(start.place?.shared ? 1 : 2)
  const [busy, setBusy] = useState(false)
  const q = useQuery(api.amenities.slots.queryOptions({ amenityId: placeId, day, unitId: flat?.id }, { enabled: Boolean(place), placeholderData: keepPreviousData }))
  const book = useAct(api.amenities.bookFor.mutationOptions(), { touch: ['amenities', 'billing'], feel: 'yes' })
  const d = q.data?.amenity.id === placeId ? q.data : undefined
  const settled = d?.day === day && !q.isPlaceholderData
  const chosen = useMemo(() => (d && settled ? d.slots.filter((s) => s.open && picked.includes(s.startsAt.getTime())) : []), [d, settled, picked])
  // Drop a time that this flat cannot have.
  useEffect(() => {
    if (settled && !busy && chosen.length !== picked.length) setPicked(chosen.map((s) => s.startsAt.getTime()))
  }, [settled, busy, chosen, picked])
  const most = d && d.weeklyLimit > 0 && flat ? Math.max(0, d.weeklyLimit - d.usedThisWeek) : 8
  const lastDay = place ? addDays(today, place.advanceDays) : today
  const from = day <= addDays(today, 13) ? today : addDays(day, -4)
  const since = useLeft()
  const send = async () => {
    if (!flat || !place) return
    const left = since()
    setBusy(true)
    let made = 0
    for (const s of chosen) {
      if (!(await book.run({ amenityId: place.id, unitId: flat.id, startsAt: s.startsAt, people, note: note.trim() }))) break
      made++
    }
    setBusy(false)
    if (!made) return
    toast(made < chosen.length ? `Booked ${made} of ${chosen.length} times for ${flat.label}. The rest had just been taken.` : `${place.name} is booked for ${flat.label}. They have been told.`, { tone: 'good' })
    if (!left()) onDone(day)
  }
  const missing = !flat ? 'Choose the flat' : !chosen.length ? 'Choose a time' : !people ? 'Say how many people' : null

  return (
    <div className="space-y-6 pb-2">
      {flat ? (
        <div className="card flex items-center gap-3 px-4 py-3"><Plate label={flat.label} /><span className="min-w-0 flex-1 truncate font-[640]">{flat.who || 'No name on record'}</span><Button size="s" tone="ghost" onClick={() => setFlat(null)}>Change</Button></div>
      ) : (
        <FindFlat onPick={setFlat} />
      )}
      <div className={cx('space-y-6', !flat && 'pointer-events-none opacity-40')} inert={!flat}>
        <Field label="Place">
          <Select value={placeId} onChange={(e) => { const next = places.find((a) => a.id === e.target.value); setPlaceId(e.target.value); setDay(startOn(next, day)); setPicked([]); setPeople(next?.shared ? 1 : 2) }}>
            {places.map((a) => <option key={a.id} value={a.id}>{a.name}{a.pricePaise ? `, ${rupees(a.pricePaise)}` : ''}</option>)}
          </Select>
        </Field>
        <Field label="Day" end={place && place.advanceDays > 13 ? <Input type="date" aria-label="Another day" min={today} max={lastDay} value={day} onChange={(e) => { if (e.target.value) { setDay(e.target.value); setPicked([]) } }} className="!h-10 !w-40 !px-3" /> : undefined}>
          <DayStrip label="Day" days={Array.from({ length: 14 }, (_, i) => addDays(from, i)).filter((x) => x <= lastDay)} value={day} onChange={(x) => { setDay(x); setPicked([]) }} />
        </Field>
        {d ? (
          <div inert={!settled} className={cx('space-y-4 transition-opacity', !settled && 'opacity-50')}>
            {d.why && <p className="rounded-2xl bg-bay-soft px-4 py-3.5 text-bay-text" role="status">{d.why}</p>}
            <SlotGrid day={d} picked={picked} onPick={setPicked} most={most} forOthers />
          </div>
        ) : (
          <Skeleton className="h-40" />
        )}
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <div><p className="mb-1.5 t-label">How many people</p>{place && forCrowds(place.kind) ? <Input inputMode="numeric" aria-label="How many people" value={people ? String(people) : ''} onChange={(e) => setPeople(Math.min(500, Number(e.target.value.replace(/\D/g, ''))))} className="!w-28" /> : <Stepper label="People" value={people} onChange={setPeople} max={place?.shared ? place.capacity : 30} />}</div>
          <Field label="Note" optional className="min-w-52 flex-1"><Input value={note} maxLength={200} onChange={(e) => onCaller({ note: e.target.value })} placeholder="Birthday lunch" /></Field>
        </div>
      </div>
      <Button size="l" full tone={missing ? 'slab' : 'enamel'} disabled={Boolean(missing)} busy={busy} onClick={() => void send()}>
        {missing ?? `Book ${chosen.length > 1 ? `these ${chosen.length} times` : 'it'} for ${flat!.label}${place?.pricePaise ? `, ${rupees(place.pricePaise * chosen.length)} on their bill` : ''}`}
      </Button>
    </div>
  )
}

/** Type what the caller says, or point at the window. */
function FindFlat({ onPick }: { onPick: (f: Flat) => void }) {
  const api = useApi()
  const [text, setText] = useState('')
  const query = useSettled(text.trim(), 180)
  const q = useQuery(api.people.search.queryOptions({ query }, { enabled: query.length >= 2 }))
  return (
    <div className="space-y-4">
      <SearchInput value={text} onChange={setText} placeholder="Flat, name or mobile" autoFocus />
      {query.length >= 2 ? (
        <Await query={q} isEmpty={(r) => !r.flats.length && !r.people.length} empty={<Empty compact icon={MagnifyingGlass} title="No flat or person matches" />}>
          {(r) => (
            <Rows>
              {r.flats.slice(0, 6).map((f) => <Row key={f.unitId} lead={<Plate label={f.unit} size="s" />} title={f.main ?? 'Nobody living there'} sub={`Tower ${f.tower}`} onClick={() => onPick({ id: f.unitId, label: f.unit, who: f.main ?? '' })} />)}
              {r.people.filter((p) => !r.flats.some((f) => f.unitId === p.unitId)).slice(0, 8).map((p) => <Row key={p.id} lead={<Plate label={p.unit} size="s" />} title={p.name} sub={p.relation === 'family' ? 'Family' : p.relation === 'owner' ? 'Owner' : 'Tenant'} onClick={() => onPick({ id: p.unitId, label: p.unit, who: p.name })} />)}
            </Rows>
          )}
        </Await>
      ) : (
        <FlatPicker picked={[]} onPick={(f) => onPick({ id: f.id, label: f.label, who: f.names[0] ?? '' })} />
      )}
    </div>
  )
}
