import { BellSlash, Broom, CurrencyInr, House, Key } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import { plural, rupees } from '@shared/money'
import { fmtDate, istDay } from '@shared/time'
import { useAct, useApi } from '@/lib/api'
import { Button } from '@/ui/Button'
import { CheckRow, Field, Input } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import type { Flat } from './FlatPage'
import { everyone, first, relationWords } from './words'

const english = (en: string) => en
/** Records that people have left, and says beforehand exactly what stops and what stays. */
export function MoveOutSheet({ leaving, onClose, flat }: { leaving: string[] | null; onClose: () => void; flat: Flat }) {
  return (
    <Sheet careful open={leaving !== null} onClose={onClose} title={`Moving out of ${flat.label}`} width={520}>
      {leaving && <Leave key={leaving.join()} start={leaving} flat={flat} onDone={onClose} />}
    </Sheet>
  )
}

function Leave({ start, flat, onDone }: { start: string[]; flat: Flat; onDone: () => void }) {
  const api = useApi()
  const [chosen, setChosen] = useState(start)
  const [on, setOn] = useState(istDay())
  const out = useAct(api.people.moveOut.mutationOptions(), { touch: ['people', 'gate', 'helpers'], feel: 'yes', done: (r) => (r.vacant ? `Recorded. ${r.unit} is vacant now.` : `Recorded. ${everyone(r.names, english)} left ${r.unit}.`), onDone })
  const people = flat.people.filter((p) => chosen.includes(p.id))
  const living = flat.people.filter((p) => p.livesHere)
  const empties = living.length > 0 && living.every((p) => chosen.includes(p.id))
  const names = everyone(people.map((p) => first(p.name)), english)
  const many = people.length > 1
  // The server clears all of these when nobody of the household is left.
  const things = [flat.vehicles.length && plural(flat.vehicles.length, 'vehicle'), flat.helpers.length && `${flat.helpers.length} house help`, flat.homePhone && 'the phone at home', 'bookings still to come', 'the rules for deliveries and cabs'].filter((x): x is string => Boolean(x))
  const owes = flat.dues?.outstandingPaise ?? 0
  return (
    <div className="space-y-6 pb-2">
      <ul className="card ruled overflow-clip" aria-label="Who is leaving">
        {flat.people.map((p) => (
          <li key={p.id}><CheckRow checked={chosen.includes(p.id)} onChange={(v) => setChosen(v ? [...chosen, p.id] : chosen.filter((x) => x !== p.id))} end={<span className="t-small text-ink-3">{p.child ? 'Child' : relationWords[p.relation].en}{!p.livesHere && ', elsewhere'}</span>}>{p.name}</CheckRow></li>
        ))}
      </ul>
      <Field label="They left on" hint={on < istDay() ? `Recorded as ${fmtDate(on, { year: true })}. Everything below still happens now.` : undefined}><Input type="date" max={istDay()} value={on} onChange={(e) => setOn(e.target.value)} /></Field>
      {people.length > 0 && (
        <section aria-live="polite">
          <h3 className="mb-3 t-heading">What happens when you record this</h3>
          <ul className="space-y-3">
            <Fact icon={BellSlash}>The gate stops ringing {names} for {flat.label}, and the passes they made stop working.</Fact>
            <Fact icon={Key}>{many ? 'They are' : `${names} is`} signed out here, unless they have another flat in the society.</Fact>
            {empties && <Fact icon={House}>{flat.label} becomes vacant, so its window goes dark.</Fact>}
            {empties && <Fact icon={Broom}>The next family starts clean: {everyone(things, english)} come off the flat.{flat.helpers.length > 0 && ' The helpers stay registered at the gate.'}</Fact>}
            <Fact icon={CurrencyInr}>{owes ? `${rupees(owes)} is unpaid. It stays on the flat's account and does not hold anyone back.` : 'Bills, payments and complaints stay with the flat.'}</Fact>
          </ul>
        </section>
      )}
      <Button tone="stop" size="l" full busy={out.busy} disabled={!people.length || !on} onClick={() => void out.run({ unitId: flat.id, residentIds: chosen, on })}>{people.length ? (empties ? `Record that ${flat.label} is empty` : `Record that ${names} left`) : 'Choose who is leaving'}</Button>
    </div>
  )
}
const Fact = ({ icon: I, children }: { icon: typeof House; children: ReactNode }) => <li className="flex gap-3 t-label leading-snug"><I size={20} weight="duotone" className="shrink-0 text-ink-3" aria-hidden /><span>{children}</span></li>
