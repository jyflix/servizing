import { Check, ImageSquare, X } from '@phosphor-icons/react'
import { useState } from 'react'
import { rupees } from '@shared/money'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Empty } from '@/ui/Feedback'
import { Field, Input } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Sheet } from '@/ui/Sheet'
import { Facts } from '@/ui/Surface'
import { AskReason } from './AskReason'
import { expenseState } from './expenseWords'
import { useKept, useKeys, useTurn } from './hooks'
import { Kbd } from './Kbd'
import { Picture } from './Picture'
import { categoryHi, useDates, type Expense } from './words'

/**
 * One bill the society has to pay: the paper itself, what it is, and the decision, which stays in view however long the paper is.
 * Once decided, the next one takes its place.
 */
export function ExpenseSheet({ expense, missing, onClose, onNext, onDecided }: { expense: Expense | null; missing: boolean; onClose: () => void; onNext: (step: 1 | -1) => void; onDecided: () => void }) {
  const api = useApi()
  const me = useMe()
  const { t } = useWords()
  const e = useKept(expense)
  const open = expense !== null
  const [refuse, setRefuse] = useState(false)
  const [note, setNote] = useState({ of: '', text: '' })
  const reference = note.of === e?.id ? note.text : ''
  const touch = { touch: ['expenses' as const], feel: 'yes' as const }
  const decide = useAct(api.expenses.decide.mutationOptions(), { ...touch, done: (r) => (r.status === 'approved' ? `Approved. Accounts can pay ${rupees(e!.amountPaise)}.` : 'Not approved. They have been told why.'), onDone: () => { setRefuse(false); onDecided() } })
  const pay = useAct(api.expenses.markPaid.mutationOptions(), { ...touch, done: 'Marked as paid', onDone: onDecided })
  const mayDecide = open && e?.status === 'pending' && me.can('expense.approve')
  const mayPay = open && e?.status === 'approved' && me.can('bill.manage')
  const turn = useTurn(e?.id)
  const approve = (byKey: boolean) => mayDecide && void turn(() => decide.run({ expenseId: e.id, decision: 'approve' }), byKey)
  useKeys({ y: mayDecide ? () => approve(true) : undefined, n: mayDecide ? () => setRefuse(true) : undefined, ArrowDown: () => onNext(1), ArrowUp: () => onNext(-1) }, { inSheet: true, on: open && !refuse })
  return (
    <>
      <Sheet
        open={open || missing}
        onClose={onClose}
        kind="side"
        width={540}
        title={missing ? t('Not here', 'यहां नहीं है') : (e?.title ?? '')}
        sub={!missing && e ? t(e.categoryLabel, categoryHi[e.category]) : undefined}
        footer={
          mayDecide ? (
            <div className="grid grid-cols-2 gap-3">
              <Button tone="line" size="l" icon={X} disabled={decide.busy} onClick={() => setRefuse(true)}>Refuse<Kbd>N</Kbd></Button>
              <Button tone="go" size="l" icon={Check} busy={decide.busy} onClick={() => approve(false)}>Approve<Kbd>Y</Kbd></Button>
            </div>
          ) : mayPay ? (
            <form className="space-y-3" onSubmit={(ev) => { ev.preventDefault(); void turn(() => pay.run({ expenseId: e.id, note: reference }), true) }}>
              <Field label="Cheque number or bank reference" optional><Input value={reference} onChange={(ev) => setNote({ of: e.id, text: ev.target.value })} maxLength={120} autoComplete="off" /></Field>
              <Button type="submit" size="l" full busy={pay.busy}>Mark {rupees(e.amountPaise)} as paid</Button>
            </form>
          ) : undefined
        }
      >
        {missing ? (
          <Empty icon={ImageSquare} title={t('We could not find that bill', 'वह बिल नहीं मिला')}>{t('It may have been removed, or it belongs to another society.', 'शायद हटा दिया गया है, या किसी और सोसाइटी का है।')}</Empty>
        ) : (
          e && <Body e={e} />
        )}
      </Sheet>
      {e && (
        <AskReason
          open={refuse}
          onClose={() => setRefuse(false)}
          title={`Refuse ${rupees(e.amountPaise)}?`}
          body={`${e.mine ? 'You' : e.by} asked for this. They read your reason, and can add it again put right.`}
          yes="Refuse it"
          busy={decide.busy}
          usual={['The photo of the bill is missing', 'It costs more than the quote', 'It needs the committee first']}
          most={200}
          onYes={(reason) => void turn(() => decide.run({ expenseId: e.id, decision: 'reject', reason }))}
        />
      )}
    </>
  )
}

function Body({ e }: { e: Expense }) {
  const me = useMe()
  const { t, day, time } = useWords()
  const { date, text } = useDates()
  const s = expenseState(e.status, t)
  return (
    <div className="space-y-6 pb-4">
      <div className="flex items-end justify-between gap-4">
        <p className="text-[2.75rem] t-figure t-num">{rupees(e.amountPaise)}</p>
        <Status tone={s.tone}>{s.words}</Status>
      </div>
      <Facts
        items={[
          [t('Date', 'तारीख'), date(e.on, { weekday: true })],
          [t('Vendor', 'दुकान या कंपनी'), e.vendor],
          [t('Added by', 'किसने जोड़ा'), `${e.by}, ${text(day(e.createdAt)).replace(/^[TY](?=oday|esterday)/, (c) => c.toLowerCase())}, ${time(e.createdAt)}`],
          [e.status === 'rejected' ? t('Refused by', 'किसने मना किया') : t('Approved by', 'किसने मंज़ूर किया'), e.decidedBy && e.decidedAt && `${e.decidedBy}, ${date(e.decidedAt)}`],
        ]}
      />
      {e.note && <p className="border-l-[3px] border-slab-2 pl-3.5 text-ink-2 [overflow-wrap:anywhere]">{e.note}</p>}
      {e.ownApproval && me.can('expense.view') && <p className="rounded-card bg-bay-soft p-4 t-label text-bay-text">{e.by} added this and approved it too. That is allowed, and it is on record.</p>}
      {e.billFileId ? (
        <Picture key={e.billFileId} id={e.billFileId} alt={t(`Bill for ${e.title}`, `${e.title} का बिल`)} most={34} className="mx-auto" />
      ) : (
        <p className="flex items-center gap-2.5 rounded-card bg-slab/70 px-4 py-3.5 t-label text-ink-2"><ImageSquare size={22} weight="duotone" aria-hidden />{t('No photo of the bill was added.', 'बिल की फ़ोटो नहीं लगाई गई।')}</p>
      )}
    </div>
  )
}
