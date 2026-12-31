import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { expenseLabels, type ExpenseCategory } from '@shared/billing'
import { rupees, rupeesInWords, type Paise } from '@shared/money'
import { addDays, istDay } from '@shared/time'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { Button } from '@/ui/Button'
import { Chips, Field, Input, MoneyInput, Select, Textarea } from '@/ui/Form'
import { PhotoPicker } from '@/ui/Photo'
import { Sheet } from '@/ui/Sheet'
import { categoryIcon } from './expenseWords'
import { useRound } from './hooks'

/** The paper bill first, because it is in their hand; the rest is read off it. */
export function AddExpense({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (id: string) => void }) {
  const round = useRound(open)
  return (
    <Sheet open={open} onClose={onClose} kind="side" width={520} title="Add a bill to pay" sub="The admin approves it, then it can be paid.">
      <Form key={round} onAdded={onAdded} />
    </Sheet>
  )
}

function Form({ onAdded }: { onAdded: (id: string) => void }) {
  const api = useApi()
  const me = useMe()
  const today = istDay()
  const [photo, setPhoto] = useState<string[]>([])
  const [amount, setAmount] = useState<Paise | null>(null)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<ExpenseCategory | null>(null)
  const [vendorId, setVendor] = useState('')
  const [on, setOn] = useState(today)
  const [note, setNote] = useState('')
  const vendors = useQuery(api.expenses.vendors.queryOptions())
  const add = useAct(api.expenses.add.mutationOptions(), { touch: ['expenses'], feel: 'yes', done: me.can('expense.approve') ? 'Added. It is waiting for approval.' : 'Added. The admin has been asked to approve it.', onDone: (r) => onAdded(r.id) })
  const ready = Boolean(amount) && title.trim().length > 0 && category !== null
  return (
    <form
      className="space-y-5 pb-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready && !add.busy) void add.run({ category, title: title.trim(), vendorId: vendorId || undefined, amountPaise: amount!, on, billFileId: photo[0], note: note.trim() })
      }}
    >
      <PhotoPicker ids={photo} onChange={setPhoto} kind="bill" max={1} prompt="Photo of the bill" />
      <Field label="Amount" hint={amount ? rupeesInWords(amount) : ' '}><MoneyInput value={amount} onChange={setAmount} /></Field>
      <Field label="What it was for"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Pump repair, tower C" autoComplete="off" /></Field>
      <Field label="Kind of spending">
        <Chips<ExpenseCategory> label="Kind of spending" value={category} onChange={setCategory} options={(Object.keys(expenseLabels) as ExpenseCategory[]).map((c) => ({ value: c, label: expenseLabels[c] as string, icon: categoryIcon[c] }))} />
      </Field>
      <div className="grid gap-4 min-[520px]:grid-cols-2">
        <Field label="Vendor" optional>
          <Select value={vendorId} onChange={(e) => setVendor(e.target.value)}>
            <option value="">None</option>
            {vendors.data?.map((v) => <option key={v.id} value={v.id}>{v.name}, {v.service.toLowerCase()}</option>)}
          </Select>
        </Field>
        <Field label="Date on the bill"><Input type="date" value={on} max={today} min={addDays(today, -365)} onChange={(e) => e.target.value && setOn(e.target.value)} /></Field>
      </div>
      <Field label="Note" optional><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
      <div className="sticky bottom-0 -mx-5 bg-paper px-5 pb-1 pt-2">
        <Button type="submit" size="l" full busy={add.busy} disabled={!ready}>{amount ? `Ask to approve ${rupees(amount)}` : 'Ask for approval'}</Button>
      </div>
    </form>
  )
}
