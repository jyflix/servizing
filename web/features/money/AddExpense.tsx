import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { expenseLabels, type ExpenseCategory } from '@shared/billing'
import { rupees, rupeesInWords, type Paise } from '@shared/money'
import { addDays, istDay } from '@shared/time'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useDraft } from '@/lib/draft'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Chips, Field, Input, MoneyInput, Select, Textarea } from '@/ui/Form'
import { PhotoPicker } from '@/ui/Photo'
import { Sheet } from '@/ui/Sheet'
import { categoryIcon } from './expenseWords'
import { hindiInWords } from './hindiNumbers'
import { useRound } from './hooks'
import { categoryHi } from './words'

interface Draft {
  photo: string[]
  amount: Paise | null
  title: string
  category: ExpenseCategory | null
  vendorId: string
  on: string
  note: string
}
interface AddProps {
  open: boolean
  onClose: () => void
  onAdded: (id: string) => void
}

/** The paper bill first, because it is in their hand; the rest is read off it. What is typed stays until it is sent, even if the panel is closed. */
export const AddExpense = (props: AddProps) => <Add key={useRound(props.open)} {...props} />

function Add({ open, onClose, onAdded }: AddProps) {
  const api = useApi()
  const me = useMe()
  const { t, lang } = useWords()
  const today = istDay()
  const id = useId()
  const [d, set, clear] = useDraft<Draft>('expense', { photo: [], amount: null, title: '', category: null, vendorId: '', on: today, note: '' })
  const { photo, amount, title, category, vendorId, on, note } = d
  const vendors = useQuery(api.expenses.vendors.queryOptions(undefined, { enabled: open }))
  const add = useAct(api.expenses.add.mutationOptions(), { touch: ['expenses'], feel: 'yes', done: me.can('expense.approve') ? 'Added. It is waiting for approval.' : t('Added. The admin has been asked to approve it.', 'जोड़ दिया। एडमिन से मंज़ूरी मांगी गई है।'), always: () => clear(d), onDone: (r) => onAdded(r.id) })
  const [going, setGoing] = useState(false)
  const ready = Boolean(amount) && title.trim().length > 0 && category !== null && !going
  return (
    <Sheet
      open={open}
      onClose={onClose}
      kind="side"
      width={520}
      title={t('Add a bill to pay', 'भुगतान के लिए बिल जोड़ें')}
      sub={t('The admin approves it, then it can be paid.', 'एडमिन की मंज़ूरी के बाद इसका भुगतान होगा।')}
      footer={<Button type="submit" form={id} size="l" full busy={add.busy} disabled={!ready}>{amount ? t(`Ask to approve ${rupees(amount)}`, `${rupees(amount)} की मंज़ूरी मांगें`) : t('Ask for approval', 'मंज़ूरी मांगें')}</Button>}
    >
      <form
        id={id}
        className="space-y-5 pb-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready && !add.busy) void add.run({ category, title: title.trim(), vendorId: vendorId || undefined, amountPaise: amount!, on, billFileId: photo[0], note: note.trim() })
        }}
      >
        <PhotoPicker ids={photo} onChange={(photo) => set({ photo })} onBusy={setGoing} kind="bill" max={1} prompt={t('Photo of the bill', 'बिल की फ़ोटो')} />
        <Field label={t('Amount', 'रकम')} hint={amount ? (lang === 'hi' ? hindiInWords(amount) : rupeesInWords(amount)) : ' '}><MoneyInput value={amount} onChange={(amount) => set({ amount })} /></Field>
        <Field label={t('What it was for', 'किस लिए')}><Input value={title} onChange={(e) => set({ title: e.target.value })} maxLength={120} placeholder={t('Pump repair, tower C', 'पंप की मरम्मत, टावर C')} autoComplete="off" /></Field>
        <Field label={t('Kind of spending', 'किस तरह का खर्च')}>
          <Chips<ExpenseCategory> label={t('Kind of spending', 'किस तरह का खर्च')} value={category} onChange={(category) => set({ category })} options={(Object.keys(expenseLabels) as ExpenseCategory[]).map((c) => ({ value: c, label: t(expenseLabels[c], categoryHi[c]), icon: categoryIcon[c] }))} />
        </Field>
        <div className="grid gap-4 min-[520px]:grid-cols-2">
          <Field label={t('Vendor', 'दुकान या कंपनी')} optional>
            <Select value={vendorId} onChange={(e) => set({ vendorId: e.target.value })}>
              <option value="">{t('None', 'कोई नहीं')}</option>
              {vendors.data?.map((v) => <option key={v.id} value={v.id}>{v.name}, {v.service.toLowerCase()}</option>)}
            </Select>
          </Field>
          <Field label={t('Date on the bill', 'बिल की तारीख')}><Input type="date" value={on} max={today} min={addDays(today, -365)} onChange={(e) => e.target.value && set({ on: e.target.value })} /></Field>
        </div>
        <Field label={t('Note', 'नोट')} optional><Textarea rows={2} value={note} onChange={(e) => set({ note: e.target.value })} maxLength={300} /></Field>
      </form>
    </Sheet>
  )
}
