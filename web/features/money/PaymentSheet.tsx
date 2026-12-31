import { ArrowUUpLeft, ListNumbers, Prohibit } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useLocation } from 'react-router'
import { rupees, type Paise } from '@shared/money'
import { fmtDate } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { Button, ButtonLink } from '@/ui/Button'
import { Await, Skeleton } from '@/ui/Feedback'
import { Field, MoneyInput } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { AskReason } from './AskReason'
import { useKept, useRound } from './hooks'
import { DocActions } from './Print'
import { ReceiptPaper } from './ReceiptPaper'
import { PaymentFacts, Sent } from './ReceiptSheet'
import { type OfficePayment } from './words'

/** One payment beside the list: its receipt, and the two rare things that undo it. */
export function PaymentSheet({ id, known, onClose }: { id: string | null; known?: OfficePayment; onClose: () => void }) {
  const kept = useKept(id)
  const row = useKept(known)
  const p = row?.id === kept ? row : null
  return (
    <Sheet open={id !== null} onClose={onClose} kind="side" width={560} title={p?.status === 'rejected' ? (p.reversed ? 'Taken back' : 'Not accepted') : 'Receipt'}>
      <div className="pb-4">{kept && (p?.status === 'rejected' ? <Refused p={p} /> : <Confirmed id={kept} known={p} onClose={onClose} />)}</div>
    </Sheet>
  )
}

/** The next question about a payment is what else the flat owes. Not asked when its account is the page behind this. */
function ToAccount({ unitId, unit }: { unitId: string; unit: string }) {
  const to = `${useBase()}/dues/${unitId}`
  if (useLocation().pathname === to) return null
  return <ButtonLink to={to} tone="line" full icon={ListNumbers}>All of {unit}'s bills and payments</ButtonLink>
}

function Refused({ p }: { p: OfficePayment }) {
  return (
    <div className="space-y-5">
      <div className="rounded-card bg-stop-soft p-4 text-stop-text">
        <p className="font-[660] leading-snug [overflow-wrap:anywhere]">{p.note}</p>
        <p className="mt-1 t-label">{[p.receiptNo && `Receipt ${p.receiptNo} is cancelled`, p.decidedBy && `by ${p.decidedBy}`, p.decidedAt && fmtDate(p.decidedAt)].filter(Boolean).join(', ')}</p>
      </div>
      <PaymentFacts p={p} />
      <ToAccount unitId={p.unitId} unit={p.unit} />
      <Sent p={p} office />
    </div>
  )
}

function Confirmed({ id, known, onClose }: { id: string; known: OfficePayment | null; onClose: () => void }) {
  const api = useApi()
  const me = useMe()
  const [ask, setAsk] = useState<'bounce' | 'cancel' | null>(null)
  const q = useQuery(api.billing.receipt.queryOptions({ paymentId: id }))
  const bounce = useAct(api.billing.bounce.mutationOptions(), { touch: ['billing'], done: (r) => `Cheque taken back. The flat owes ${rupees(r.outstandingPaise)}${r.chargePaise ? `, and ${rupees(r.chargePaise)} goes on its next bill` : ''}.`, onDone: onClose })
  const cancel = useAct(api.billing.cancelPayment.mutationOptions(), { touch: ['billing'], done: (r) => `Cancelled. The flat owes ${rupees(r.outstandingPaise)}.`, onDone: onClose })
  return (
    <Await query={q} skeleton={<Skeleton className="h-[30rem] rounded-none" />}>
      {(r) => (
        <div className="space-y-5">
          <ReceiptPaper receipt={r} />
          <DocActions doc={{ kind: 'receipt', receipt: r }} />
          <ToAccount unitId={r.unitId} unit={r.unit} />
          {known && <Sent p={known} office />}
          {me.can('bill.manage') && (
            <div className="grid gap-2 border-t border-line pt-4">
              {r.method === 'cheque' && <Button tone="line" icon={ArrowUUpLeft} onClick={() => setAsk('bounce')}>The cheque came back</Button>}
              <Button tone="ghost" icon={Prohibit} className="text-stop-text" onClick={() => setAsk('cancel')}>This was entered by mistake</Button>
            </div>
          )}
          <Bounce open={ask === 'bounce'} onClose={() => setAsk(null)} busy={bounce.busy} what={`${rupees(r.amountPaise)} from ${r.unit}`} onYes={(reason, chargePaise) => void bounce.run({ paymentId: id, reason, chargePaise: chargePaise ?? undefined })} />
          <AskReason
            open={ask === 'cancel'}
            onClose={() => setAsk(null)}
            title="Cancel this receipt?"
            body={`${rupees(r.amountPaise)} comes off ${r.unit}, and the bills it paid are open again. The number ${r.receiptNo} stays used, and ${r.from} is told why.`}
            yes="Cancel receipt"
            busy={cancel.busy}
            usual={['Wrong flat', 'Wrong amount', 'Entered twice']}
            onYes={(reason) => void cancel.run({ paymentId: id, reason })}
          />
        </div>
      )}
    </Await>
  )
}

function Bounce(props: { open: boolean; onClose: () => void; busy: boolean; what: string; onYes: (reason: string, charge: Paise | null) => void }) {
  return <BounceForm key={useRound(props.open)} {...props} />
}
function BounceForm({ open, onClose, busy, what, onYes }: { open: boolean; onClose: () => void; busy: boolean; what: string; onYes: (reason: string, charge: Paise | null) => void }) {
  const [charge, setCharge] = useState<Paise | null>(null)
  return (
    <AskReason
      open={open}
      onClose={onClose}
      title="The cheque came back?"
      body={`${what} is taken off again. The bills it paid open up, with interest as if it had never come.`}
      yes="Take it back"
      busy={busy}
      label="What did the bank say?"
      usual={['Not enough money in the account', 'The signature does not match', 'The account is closed']}
      onYes={(reason) => onYes(reason, charge)}
    >
      <Field label="Bank charge to pass on" optional hint="Goes on their next bill, without GST.">
        <MoneyInput value={charge} onChange={setCharge} />
      </Field>
    </AskReason>
  )
}
