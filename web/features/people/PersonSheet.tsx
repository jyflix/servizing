import { useState } from 'react'
import { fmtPhone } from '@shared/format'
import { istDay } from '@shared/time'
import { useCodes } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'
import { Choice, Field, Input, PhoneInput, Switch } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { useKeptFields } from './fields'
import type { Flat } from './FlatPage'
import type { FlatPerson } from './FlatPeople'
import { everyone, relationWords, type Relation } from './words'

/** Add someone to a flat, or change what we know about them. */
export function PersonSheet({ open, onClose, person, flat }: { open: boolean; onClose: () => void; person: FlatPerson | null; flat: Flat }) {
  const [kept, setKept] = useState(person)
  if (open && person !== kept) setKept(person)
  return (
    <Sheet careful={Boolean(kept)} open={open} onClose={onClose} title={kept ? kept.name : `Add to ${flat.label}`} width={500}>
      <PersonForm key={`${kept?.id}${open}`} person={kept} flat={flat} onDone={onClose} />
    </Sheet>
  )
}

const english = (en: string) => en
function PersonForm({ person: p, flat, onDone }: { person: FlatPerson | null; flat: Flat; onDone: () => void }) {
  const api = useApi()
  const tenanted = flat.people.some((x) => x.relation === 'tenant' && x.livesHere)
  const likely: Relation = flat.people.some((x) => x.livesHere) ? 'family' : flat.people.some((x) => x.relation === 'owner') ? 'tenant' : 'owner'
  const f = useKeptFields(`person-${p?.id ?? flat.id}`, {
    name: p?.name ?? '', phone: p?.phone ?? '', movedInOn: p ? (p.movedInOn ?? '') : istDay(),
    relation: p?.relation ?? likely, child: p?.child ?? false, senior: p?.senior ?? false, lives: p?.livesHere ?? true,
  }, p !== null)
  const { relation, child, senior, lives } = f.v
  const said = { touch: ['people', 'gate', 'helpers'] as ('people' | 'gate' | 'helpers')[], feel: 'yes' as const, quiet: true }
  const add = useAct(api.people.addResident.mutationOptions(), said)
  const change = useAct(api.people.updateResident.mutationOptions(), said)
  const busy = add.busy || change.busy
  const error = add.error ?? change.error
  const owner = relation === 'owner'
  const letting = relation === 'tenant' && (!p || p.relation !== 'tenant') ? flat.people.filter((x) => x.id !== p?.id && x.livesHere && x.relation !== 'tenant') : []
  const moves = letting.some((x) => x.relation === 'owner')
  const codes = useCodes()
  const digits = f.v.phone.replace(/\D/g, '').slice(-10)
  const newNumber = Boolean(p?.phone) && digits !== p?.phone
  const livesHere = owner && (lives !== true || p) ? lives : undefined
  const send = async () => {
    const both = { name: f.v.name, phone: child ? (p?.child ? (p.phone ?? '') : '') : f.v.phone, relation, child, senior: senior && !child, movedInOn: f.v.movedInOn || undefined, ...(livesHere === undefined ? {} : { livesHere }) }
    const out = p ? await change.run({ residentId: p.id, ...both }) : await add.run({ unitId: flat.id, ...both, livesHere: owner ? lives && !tenanted : undefined })
    if (!out) return
    f.sent()
    const what = p ? 'Saved' : 'already' in out && out.already ? `${out.name} was listed already, and now has a number` : `${out.name} is in ${out.unit}`
    toast(out.letBy.length ? `${what}. ${everyone(out.letBy, english)} keeps the bills, and the gate now rings the tenant.` : what, { tone: 'good', ms: out.letBy.length ? 6000 : undefined })
    if (!(p ? change : add).left()) onDone()
  }
  return (
    <form className="space-y-5 pb-2" onSubmit={(e) => { e.preventDefault(); if (f.v.name.trim().length > 1) void send() }}>
      <Choice<Relation> label="They are" columns={3} value={relation} onChange={(r) => { f.set('relation', r); if (r !== 'family') f.set('child', false); add.reset(); change.reset() }} options={(['owner', 'tenant', 'family'] as const).map((r) => ({ value: r, label: relationWords[r].en }))} />
      <Field label="Name"><Input {...f.bind('name')} autoComplete="off" autoCapitalize="words" maxLength={80} autoFocus={!p} /></Field>
      {!child && (
        <Field label="Mobile number" optional error={error} hint={newNumber ? `${fmtPhone(p!.phone!)} stops opening ${flat.label} as soon as you save.` : `${codes ? 'With a number they can sign in.' : 'With a number you can send them a joining link.'} Leave it empty for someone who shares a phone.`}>
          <PhoneInput {...f.bind('phone')} onChange={(e) => { f.set('phone', e.target.value); add.reset(); change.reset() }} autoComplete="off" />
        </Field>
      )}
      <Field label={p ? 'Living here since' : 'Moving in on'} optional={p !== null && !p.movedInOn}><Input type="date" {...f.bind('movedInOn')} /></Field>
      <div className="card divide-y divide-line px-4 py-1">
        {owner && !(tenanted && !p) && <Switch checked={lives} onChange={(v) => f.set('lives', v)} label="They live in the flat" sub={lives ? undefined : 'They keep the bills. The gate rings whoever lives here.'} />}
        {relation === 'family' && <Switch checked={child} onChange={(v) => { f.set('child', v); if (v) f.set('senior', false) }} label="Child" sub="The guard asks a parent before they go out alone" />}
        {!child && <Switch checked={senior} onChange={(v) => f.set('senior', v)} label="Senior" sub="Included in the morning calls, where the society has them" />}
      </div>
      {moves && <p className="rounded-control bg-bay-soft p-3.5 t-label text-bay-text">A tenant takes over the gate. {everyone(letting.map((x) => x.name), english)} will be shown as living elsewhere, and keeps the bills.</p>}
      {owner && tenanted && !p && <p className="t-small text-ink-3">The flat is rented, so the owner is added as living elsewhere.</p>}
      {child && error && <p role="alert" className="t-label text-stop-text">{error}</p>}
      <Button type="submit" size="l" full busy={busy} disabled={f.v.name.trim().length < 2}>{p ? 'Save' : `Add to ${flat.label}`}</Button>
    </form>
  )
}
