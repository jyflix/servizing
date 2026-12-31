import { CheckCircle, PencilSimple, Plus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fmtPhone } from '@shared/format'
import { fmtSpan } from '@shared/duty'
import { count, rupees } from '@shared/money'
import { fmtDate, fmtDayName, fmtTime, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { passFace } from '@/features/gate/words'
import { toPayBy } from '@/features/money/toPay'
import { categoryIcon, statusWords } from '@/features/tickets/face'
import { TimeLeft } from '@/features/tickets/TimeLeft'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Avatar } from '@/ui/Avatar'
import { Button, ButtonLink } from '@/ui/Button'
import { Skeleton } from '@/ui/Feedback'
import { Field, Input, PhoneInput, Switch, useFields } from '@/ui/Form'
import { Lamp, Status } from '@/ui/Lamp'
import { Sheet } from '@/ui/Sheet'
import { Facts, Row, Rows, Section, Tile } from '@/ui/Surface'
import type { Flat } from './FlatPage'
import { useWhere } from './helperBits'
import { VehicleRow, type VehicleLine } from './plates'
import { crewLine } from './PermitSlip'
import { helperWords, permitFace, permitState } from './words'
import { VehicleSheet } from './VehicleSheet'

/** What the flat owes, for whoever may see money or take a payment at the desk. */
export function useAccount(unitId: string | undefined) {
  const api = useApi()
  const me = useMe()
  const may = me.can('bill.view') || me.can('payment.record')
  return useQuery(api.billing.account.queryOptions({ unitId: unitId ?? '' }, { enabled: may && Boolean(unitId) }))
}

export function Dues({ flat }: { flat: Flat }) {
  const me = useMe()
  const base = useBase()
  const q = useAccount(flat.id)
  if (!q.data) return q.isPending && q.fetchStatus !== 'idle' ? <Section title="Dues"><Skeleton className="h-[9.75rem] rounded-card" /></Section> : null
  const a = q.data
  const late = a.daysLate > 0
  const last = a.payments.find((p) => p.status === 'confirmed' && !p.reversed)
  const [first, ...later] = toPayBy({ bills: a.bills, checkingPaise: 0, toPayPaise: a.outstandingPaise })
  return (
    <Section title="Dues" action={me.can('bill.view') ? <ButtonLink to={`${base}/dues/${flat.id}`} tone="ghost" size="s">Account</ButtonLink> : undefined}>
      <div className="card p-5">
        {a.outstandingPaise ? (
          <>
            <p className="text-[2.25rem] t-figure t-num">{rupees(a.outstandingPaise)}</p>
            <p className={late ? 'mt-2 t-label text-stop-text' : 'mt-2 t-label text-ink-2'}>{first && (later.length ? `${rupees(first.paise)} of it ${first.daysLate > 0 ? `is ${first.daysLate} days late` : `by ${fmtDate(first.dueOn)}`}` : first.daysLate > 0 ? `${first.daysLate} days past the due date` : `Due on ${fmtDate(first.dueOn)}`)}{a.latePaise > 0 && `, with ${rupees(a.latePaise)} interest`}</p>
          </>
        ) : (
          <p className="flex items-center gap-2.5 t-heading"><CheckCircle size={26} weight="duotone" className="text-go-text" aria-hidden />Nothing to pay</p>
        )}
        <Facts className="mt-4" items={[['Being checked', a.checkingPaise ? rupees(a.checkingPaise) : null], ['Paid ahead', a.advancePaise ? rupees(a.advancePaise) : null], ['Last payment', last ? `${rupees(last.amountPaise)} on ${fmtDate(last.paidOn)}, ${last.methodLabel}` : 'None yet']]} />
      </div>
    </Section>
  )
}

export function OpenComplaints({ flat }: { flat: Flat }) {
  const base = useBase()
  const list = flat.tickets
  if (!list) return null
  return (
    <Section title="Open complaints" count={list.length || undefined}>
      {list.length ? (
        <Rows>
          {list.map((x) => {
            const s = statusWords[x.status]
            return <Row key={x.id} to={`${base}/complaints/${x.id}`} chevron={false} lead={<Tile icon={categoryIcon(x.category)} tone={x.priority === 'emergency' ? 'stop' : 'off'} />} title={x.title} sub={<span className="flex flex-wrap items-center gap-x-1.5"><Lamp tone={s.tone} live={s.live} /><span className="min-w-0">{s.en}{x.assignee && `, ${x.assignee.name}`}</span><span className="whitespace-nowrap text-ink-3">#{x.number}</span></span>} end={<TimeLeft ticket={x} />} />
          })}
        </Rows>
      ) : <p className="card p-4 text-ink-2">Nothing is open for this flat.</p>}
    </Section>
  )
}

export function Vehicles({ flat }: { flat: Flat }) {
  const manage = useMe().can('people.manage')
  const [car, setCar] = useState<VehicleLine | 'new' | null>(null)
  return (
    <Section title="Vehicles" count={flat.vehicles.length || undefined} action={manage ? <Button size="s" tone="slab" icon={Plus} onClick={() => setCar('new')}>Add</Button> : undefined}>
      {flat.vehicles.length ? <Rows>{flat.vehicles.map((v) => <VehicleRow key={v.id} vehicle={v} onEdit={manage ? () => setCar(v) : undefined} />)}</Rows> : <p className="card p-4 text-ink-2">No vehicle on the list.</p>}
      <VehicleSheet open={car !== null} onClose={() => setCar(null)} unitId={flat.id} unit={flat.label} vehicle={car === 'new' ? null : car} office />
    </Section>
  )
}

export function HouseHelp({ flat }: { flat: Flat }) {
  const base = useBase()
  const link = useMe().can('helper.manage')
  const where = useWhere()
  if (!flat.helpers.length) return null
  return (
    <Section title="House help" count={flat.helpers.length}>
      <Rows>
        {flat.helpers.map((h) => {
          const now = where(h)
          return <Row key={h.id} to={link ? `${base}/helpers?id=${h.id}` : undefined} chevron={false} lead={<Avatar name={h.name} photoId={h.photoId} />} title={h.name} sub={helperWords[h.kind].en} end={h.status === 'blocked' ? <Status tone="stop" bare>Not allowed in</Status> : <Status tone={now.tone} live={now.live} bare className="text-ink-2">{now.text}</Status>} />
        })}
      </Rows>
    </Section>
  )
}

/** Guests and deliveries this flat has told the gate about. */
export function Comings({ flat }: { flat: Flat }) {
  if (!flat.passes?.length) return null
  return (
    <Section title="Expected at the gate" count={flat.passes.length}>
      <Rows>
        {flat.passes.map((p) => {
          const face = passFace[p.kind]
          const today = istDay(p.validTo) === istDay()
          return <Row key={p.id} lead={<Tile icon={face.icon} />} title={p.name || p.company || face.en} sub={`${face.en}, from ${p.by}`} end={<span className="t-small text-ink-2">{today ? `until ${fmtTime(p.validTo)}` : `until ${fmtDayName(p.validTo)}`}</span>} />
        })}
      </Rows>
    </Section>
  )
}

export function Permits({ flat }: { flat: Flat }) {
  const api = useApi()
  const base = useBase()
  const { t } = useWords()
  const q = useQuery(api.security.permits.queryOptions({ only: 'open' }))
  const list = q.data?.items.filter((p) => p.unitId === flat.id) ?? []
  if (!list.length) return null
  return (
    <Section title="Moving and works" count={list.length}>
      <Rows>
        {list.map((p) => {
          const s = permitState(p)
          return <Row key={p.id} to={`${base}/permits?id=${p.id}`} lead={<Tile icon={permitFace[p.kind].icon} tone={p.status === 'asked' ? 'bay' : 'go'} />} title={permitFace[p.kind].en} sub={[fmtSpan(p.fromDay, p.toDay), crewLine(p, t)].filter(Boolean).join(' · ')} end={<Status tone={s.tone} live={s.live} bare className="text-ink-2">{s.en}</Status>} chevron={false} />
        })}
      </Rows>
    </Section>
  )
}

/** What is true of the flat whoever lives in it, and the phone to ring where nobody watches the app. */
export function Details({ flat }: { flat: Flat }) {
  const manage = useMe().can('people.manage')
  const [edit, setEdit] = useState(false)
  return (
    <Section title="The flat" action={manage ? <Button size="s" tone="ghost" icon={PencilSimple} onClick={() => setEdit(true)}>Change</Button> : undefined}>
      <div className="card p-4">
        <Facts items={[['Layout', flat.layout], ['Area', `${count(flat.areaSqft)} sq ft`], ['Keys given', flat.handedOverOn ? fmtDate(flat.handedOverOn, { year: true }) : 'Not yet'], ['Phone at home', flat.homePhone ? fmtPhone(flat.homePhone) : null], ['At the gate', flat.occupancy === 'vacant' ? null : flat.callFirst ? 'The guard phones them, not the app' : 'The app rings them']]} />
      </div>
      <Sheet careful open={edit} onClose={() => setEdit(false)} title={`About ${flat.label}`} width={460}><DetailsForm flat={flat} onDone={() => setEdit(false)} /></Sheet>
    </Section>
  )
}

function DetailsForm({ flat, onDone }: { flat: Flat; onDone: () => void }) {
  const api = useApi()
  const me = useMe()
  const area = me.can('society.settings')
  const [first, setFirst] = useState(flat.callFirst)
  const f = useFields({ layout: flat.layout, area: String(flat.areaSqft), homePhone: flat.homePhone })
  const save = useAct(api.people.saveFlat.mutationOptions(), { touch: ['people', 'gate'], feel: 'yes', quiet: true, done: 'Saved', onDone })
  const resized = Number(f.v.area) !== flat.areaSqft
  return (
    <form className="space-y-5 pb-2" onSubmit={(e) => { e.preventDefault(); void save.run({ unitId: flat.id, layout: f.v.layout, areaSqft: Number(f.v.area), homePhone: f.v.homePhone, callFirst: first }) }}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Layout"><Input {...f.bind('layout')} maxLength={30} /></Field>
        <Field label="Area, sq ft"><Input {...f.bind('area')} inputMode="numeric" disabled={!area} className="t-num" /></Field>
      </div>
      <p className="-mt-3 t-small text-ink-3">{area ? (resized ? `The next bill is worked out on ${f.v.area} sq ft. Earlier bills stay as they are.` : 'Bills are worked out from the area.') : 'Bills are worked out from the area, so only the society admin can change it.'}</p>
      <Field label="Phone at home" optional hint="The mobile of somebody there who does not use the app."><PhoneInput {...f.bind('homePhone')} autoComplete="off" /></Field>
      <div className="card px-4 py-1"><Switch checked={first} onChange={setFirst} label="The guard phones instead of the app" sub="For homes where nobody watches the app" /></div>
      {save.error && <p role="alert" className="rounded-control bg-stop-soft p-3.5 t-label text-stop-text">{save.error}</p>}
      <Button type="submit" size="l" full busy={save.busy} disabled={!Number(f.v.area) || !f.v.layout.trim()}>Save</Button>
    </form>
  )
}
