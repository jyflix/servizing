import { HandHeart, Plus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { rupees, type Paise } from '@shared/money'
import { fmtDate } from '@shared/time'
import { useAct, useApi, type Out } from '@/lib/api'
import { useDraft } from '@/lib/draft'
import { Button } from '@/ui/Button'
import { Await, SkeletonRows } from '@/ui/Feedback'
import { Choice, Field, Input, MoneyInput, Switch } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { Section } from '@/ui/Surface'
import { AskReason } from './AskReason'
import { useKept, useRound } from './hooks'

type Charge = Out['billing']['charges']['items'][number]

/** One-off amounts that will be on a flat's next bill, and the two things the office does with them: add one, or let one go. */
export function Charges({ unitId, unit, mayEdit }: { unitId: string; unit: string; mayEdit: boolean }) {
  const api = useApi()
  const waiting = useQuery(api.billing.charges.queryOptions({ unitId, state: 'waiting' }))
  const gone = useQuery(api.billing.charges.queryOptions({ unitId, state: 'waived' }))
  const [add, setAdd] = useState(false)
  const [ask, setAsk] = useState<Charge | null>(null)
  const kept = useKept(ask)
  const waive = useAct(api.billing.waiveCharge.mutationOptions(), { touch: ['billing'], done: 'Let go. It will not be on the bill.', onDone: () => setAsk(null) })
  const total = waiting.data?.items.reduce((n, c) => n + c.amountPaise, 0) ?? 0
  return (
    <Section title="On the next bill" action={mayEdit ? <Button size="s" tone="ghost" icon={Plus} onClick={() => setAdd(true)}>Add a charge</Button> : undefined}>
      <Await query={waiting} skeleton={<SkeletonRows rows={2} />} isEmpty={(d) => !d.items.length} empty={<p className="px-1 text-ink-2">Only the monthly bill. Work done in the flat and bookings show here as they happen.</p>}>
        {(d) => (
          <ul className="card ruled overflow-clip">
            {d.items.map((c) => (
              <li key={c.id} className="flex items-start gap-3 py-3 pl-4 pr-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block font-[600] leading-snug [overflow-wrap:anywhere]">{c.label}</span>
                  <span className="mt-0.5 block t-small text-ink-2">{c.basis}{c.by && `, by ${c.by}`}{!c.taxable && ', no GST'}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block pr-1.5 font-[640] t-num">{rupees(c.amountPaise)}</span>
                  {mayEdit && <button type="button" onClick={() => setAsk(c)} className="mt-0.5 min-h-8 rounded-lg px-1.5 t-label font-[640] text-enamel-text hover:bg-slab">Let go</button>}
                </span>
              </li>
            ))}
            {d.items.length > 1 && <li className="flex justify-between px-4 py-3 font-[680]"><span>Together</span><span className="t-num">{rupees(total)}</span></li>}
          </ul>
        )}
      </Await>
      {(gone.data?.items.length ?? 0) > 0 && (
        <ul className="mt-3 space-y-1.5 px-1">
          {gone.data!.items.slice(0, 3).map((c) => <li key={c.id} className="flex items-start gap-2 t-small text-ink-3"><HandHeart size={16} className="mt-px shrink-0" aria-hidden /><span>{c.label}, {rupees(c.amountPaise)}: let go by {c.waivedBy ?? 'the office'}{c.waivedAt && `, ${fmtDate(c.waivedAt)}`}</span></li>)}
        </ul>
      )}
      <AddCharge open={add} onClose={() => setAdd(false)} unitId={unitId} unit={unit} />
      <AskReason
        open={ask !== null}
        onClose={() => setAsk(null)}
        tone="enamel"
        title={kept ? `Let go ${rupees(kept.amountPaise)}?` : ''}
        body={kept && `${kept.label} will not be on ${unit}'s next bill. Your name and the reason stay on record.`}
        yes="Let it go"
        busy={waive.busy}
        usual={['Charged by mistake', 'Covered by warranty', 'Goodwill, agreed with the committee']}
        onYes={(reason) => kept && void waive.run({ chargeId: kept.id, reason })}
      />
    </Section>
  )
}

interface AddProps {
  open: boolean
  onClose: () => void
  unitId: string
  unit: string
}
interface Draft {
  source: 'other' | 'fine'
  label: string
  amount: Paise | null
  taxable: boolean | null
}
const AddCharge = (props: AddProps) => <AddForm key={useRound(props.open)} {...props} />

function AddForm({ open, onClose, unitId, unit }: AddProps) {
  const api = useApi()
  const id = useId()
  const [d, set, clear] = useDraft<Draft>(`charge ${unitId}`, { source: 'other', label: '', amount: null, taxable: null })
  const { source, label, amount, taxable } = d
  // A fine is a penalty and not a service, so it starts without GST. Either can be changed.
  const taxed = taxable ?? source !== 'fine'
  const add = useAct(api.billing.addCharge.mutationOptions(), { touch: ['billing'], done: `Added. ${unit} has been told.`, always: () => clear(d), onDone: onClose })
  const ready = Boolean(amount) && label.trim().length > 0
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Add a charge for ${unit}`}
      sub="It goes on their next bill, and they are told today."
      footer={<Button type="submit" form={id} size="l" full busy={add.busy} disabled={!ready}>{amount ? `Add ${rupees(amount)}` : 'Add the charge'}</Button>}
    >
      <form
        id={id}
        className="space-y-5 pb-1"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready && !add.busy) void add.run({ unitId, label: label.trim(), amountPaise: amount!, source, taxable: taxed })
        }}
      >
        <Choice<'other' | 'fine'> label="What kind" value={source} onChange={(source) => set({ source })} options={[{ value: 'other', label: 'A service or repair', sub: 'Something they got' }, { value: 'fine', label: 'A fine', sub: 'Something against the rules' }]} />
        <Field label="What it is for" hint="They read these words on the bill, so say it plainly."><Input value={label} onChange={(e) => set({ label: e.target.value })} maxLength={80} placeholder={source === 'fine' ? 'Parking in slot B-112, 28 Dec' : 'New door lock, supplied and fitted'} autoFocus autoComplete="off" /></Field>
        <Field label="Amount" hint={amount && taxed ? `With 18% GST it comes to ${rupees(Math.round((amount * 1.18) / 100) * 100)}, if the society charges GST.` : ' '}><MoneyInput value={amount} onChange={(amount) => set({ amount })} /></Field>
        <div className="card px-4"><Switch checked={taxed} onChange={(taxable) => set({ taxable })} label="Add GST" sub="Services carry it. Fines do not." /></div>
      </form>
    </Sheet>
  )
}
