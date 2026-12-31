import { Check, ImageSquare, X } from '@phosphor-icons/react'
import { useState } from 'react'
import { rupees } from '@shared/money'
import { fmtDate, fmtWhen } from '@shared/time'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { Button } from '@/ui/Button'
import { Empty } from '@/ui/Feedback'
import { Field, Input } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Photo } from '@/ui/Photo'
import { Sheet } from '@/ui/Sheet'
import { Facts } from '@/ui/Surface'
import { AskReason } from './AskReason'
import { expenseState } from './expenseWords'
import { useKept, useKeys } from './hooks'
import { Kbd } from './Kbd'
import type { Expense } from './words'

/** One bill the society has to pay: the paper itself, what it is, and the decision. Once decided, the next one takes its place. */
export function ExpenseSheet({ expense, missing, onClose, onNext, onDecided }: { expense: Expense | null; missing: boolean; onClose: () => void; onNext: (step: 1 | -1) => void; onDecided: () => void }) {
  const e = useKept(expense)
  const open = expense !== null
  return (
    <Sheet open={open || missing} onClose={onClose} kind="side" width={540} title={missing ? 'Not here' : (e?.title ?? '')} sub={!missing && e ? e.categoryLabel : undefined}>
      {missing ? (
        <Empty icon={ImageSquare} title="We could not find that expense">It may have been removed, or it belongs to another society.</Empty>
      ) : (
        e && <Body key={e.id} e={e} live={open} onNext={onNext} onDecided={onDecided} />
      )}
    </Sheet>
  )
}

function Body({ e, live, onNext, onDecided }: { e: Expense; live: boolean; onNext: (step: 1 | -1) => void; onDecided: () => void }) {
  const api = useApi()
  const me = useMe()
  const [refuse, setRefuse] = useState(false)
  const [note, setNote] = useState('')
  const touch = { touch: ['expenses' as const], feel: 'yes' as const }
  const decide = useAct(api.expenses.decide.mutationOptions(), { ...touch, done: (r) => (r.status === 'approved' ? `Approved. Accounts can pay ${rupees(e.amountPaise)}.` : 'Not approved. They have been told why.'), onDone: () => { setRefuse(false); onDecided() } })
  const pay = useAct(api.expenses.markPaid.mutationOptions(), { ...touch, done: 'Marked as paid', onDone: onDecided })
  const mayDecide = e.status === 'pending' && me.can('expense.approve')
  const mayPay = e.status === 'approved' && me.can('bill.manage')
  const s = expenseState(e.status)
  const approve = () => !decide.busy && void decide.run({ expenseId: e.id, decision: 'approve' })
  useKeys({ y: mayDecide ? approve : undefined, n: mayDecide ? () => setRefuse(true) : undefined, ArrowDown: () => onNext(1), ArrowUp: () => onNext(-1) }, { inSheet: true, on: live && !refuse })
  return (
    <div className="space-y-6 pb-4">
      <div className="flex items-end justify-between gap-4">
        <p className="text-[2.75rem] t-figure t-num">{rupees(e.amountPaise)}</p>
        <Status tone={s.tone}>{s.words}</Status>
      </div>
      {e.billFileId ? (
        <Photo id={e.billFileId} alt={`Bill for ${e.title}`} className="aspect-[4/3] w-full" />
      ) : (
        <p className="flex items-center gap-2.5 rounded-card bg-slab/70 px-4 py-3.5 t-label text-ink-2"><ImageSquare size={22} weight="duotone" aria-hidden />No photo of the bill was added.</p>
      )}
      <Facts
        items={[
          ['Date', fmtDate(e.on, { weekday: true })],
          ['Vendor', e.vendor],
          ['Added by', `${e.by}, ${fmtWhen(e.createdAt)}`],
          [e.status === 'rejected' ? 'Refused by' : 'Approved by', e.decidedBy && e.decidedAt && `${e.decidedBy}, ${fmtDate(e.decidedAt)}`],
        ]}
      />
      {e.note && <p className="border-l-[3px] border-slab-2 pl-3.5 text-ink-2 [overflow-wrap:anywhere]">{e.note}</p>}
      {e.ownApproval && <p className="rounded-card bg-bay-soft p-4 t-label text-bay-text">{e.by} added this and approved it too. That is allowed, and it is on record.</p>}
      {mayDecide && (
        <div className="grid grid-cols-2 gap-3 border-t border-line pt-5">
          <Button tone="line" size="l" icon={X} disabled={decide.busy} onClick={() => setRefuse(true)}>Refuse<Kbd>N</Kbd></Button>
          <Button tone="go" size="l" icon={Check} busy={decide.busy} onClick={approve}>Approve<Kbd>Y</Kbd></Button>
        </div>
      )}
      {mayPay && (
        <form className="space-y-3 border-t border-line pt-5" onSubmit={(ev) => { ev.preventDefault(); if (!pay.busy) void pay.run({ expenseId: e.id, note }) }}>
          <Field label="Cheque number or bank reference" optional><Input value={note} onChange={(ev) => setNote(ev.target.value)} maxLength={120} autoComplete="off" /></Field>
          <Button type="submit" size="l" full busy={pay.busy}>Mark {rupees(e.amountPaise)} as paid</Button>
        </form>
      )}
      <AskReason
        open={refuse}
        onClose={() => setRefuse(false)}
        title={`Refuse ${rupees(e.amountPaise)}?`}
        body={`${e.mine ? 'You' : e.by} asked for this. They read your reason, and can add it again put right.`}
        yes="Refuse it"
        busy={decide.busy}
        usual={['The photo of the bill is missing', 'It costs more than the quote', 'It needs the committee first']}
        most={200}
        onYes={(reason) => void decide.run({ expenseId: e.id, decision: 'reject', reason })}
      />
    </div>
  )
}
