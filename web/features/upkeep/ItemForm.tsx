import { useState } from 'react'
import { rupees } from '@shared/money'
import { useKeptFields } from '@/features/people/fields'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { Button } from '@/ui/Button'
import { Chips, Field, Input, MoneyInput } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { Level } from './Level'
import { SheetFoot } from './SheetFoot'
import { SHELVES, UNITS_COUNTED, type Item } from './store'
import { useUpkeepWords } from './words'

/** A new thing for the shelves, or a change to one: what it is, how it is counted, when to buy more, and what it costs. */
export function ItemForm({ open, item, onClose, onSaved }: { open: boolean; item?: Item; onClose: () => void; onSaved?: (id: string) => void }) {
  const { t } = useUpkeepWords()
  const [round, setRound] = useState(0)
  const [was, setWas] = useState(open)
  if (open !== was) {
    setWas(open)
    if (open) setRound(round + 1)
  }
  return (
    <Sheet careful={Boolean(item)} open={open} onClose={onClose} kind="side" width={500} title={item ? t('Change this item', 'सामान बदलें') : t('Add an item', 'सामान जोड़ें')}>
      <Form key={round} item={item} onDone={(id) => { onClose(); onSaved?.(id) }} />
    </Sheet>
  )
}

const whole = (s: string) => Number(s.replace(/\D/g, '').slice(0, 6)) || 0

function Form({ item: x, onDone }: { item?: Item; onDone: (id: string) => void }) {
  const api = useApi()
  const { t, counted } = useUpkeepWords()
  const f = useKeptFields(`item-${x?.id ?? 'new'}`, { name: x?.name ?? '', category: x?.category ?? 'general', unit: x?.unit ?? 'pc', reorderAt: x?.reorderAt ?? 5, price: (x?.pricePaise ?? null) as number | null, opening: 0 }, Boolean(x))
  const { name, category, unit, reorderAt, price, opening } = f.v
  const save = useAct(api.stock.save.mutationOptions(), { touch: ['stock'], feel: 'yes', done: x ? t('Saved', 'सेव हो गया') : t('Added to the store', 'स्टोर में जोड़ दिया'), always: () => f.sent(), onDone: (r) => onDone(r.id) })
  const qty = x?.qty ?? opening
  const missing = !name.trim() ? t('Give it a name', 'नाम लिखें') : !unit.trim() ? t('Say how it is counted', 'कैसे गिनते हैं, लिखें') : null
  const chip = (on: boolean) => cx('min-h-10 rounded-full px-3.5 t-label', on ? 'bg-ink text-paper' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab')
  return (
    <form className="space-y-6 pb-2" onSubmit={(e) => { e.preventDefault(); if (!missing && !save.busy) void save.run({ id: x?.id, name: name.trim(), category, unit: unit.trim(), reorderAt, pricePaise: price ?? 0, ...(x ? {} : { openingQty: opening }) }) }}>
      <Field label={t('What it is', 'क्या है')} hint={t('With its size, so that nobody has to ask which one.', 'साइज़ के साथ, ताकि पूछना न पड़े।')}><Input value={name} onChange={(e) => f.set('name', e.target.value)} maxLength={80} autoComplete="off" autoFocus placeholder="Angle valve, half inch" /></Field>
      <Field label={t('Shelf', 'कौन सी शेल्फ़')}><Chips label={t('Shelf', 'कौन सी शेल्फ़')} value={category} onChange={(c) => f.set('category', c)} options={[...Object.entries(SHELVES), ...(x && !SHELVES[x.category] ? [[x.category, { en: x.category, hi: x.category, icon: undefined }] as const] : [])].map(([id, s]) => ({ value: id, label: t(s.en, s.hi), icon: s.icon }))} /></Field>
      <div>
        <p className="mb-1.5 t-label">{t('Counted in', 'कैसे गिनते हैं')}</p>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Counted in', 'कैसे गिनते हैं')}>
          {UNITS_COUNTED.map((u) => <button key={u} type="button" aria-pressed={unit === u} onClick={() => f.set('unit', u)} className={chip(unit === u)}>{counted(u)}</button>)}
          <input value={UNITS_COUNTED.some((u) => u === unit) ? '' : unit} onChange={(e) => f.set('unit', e.target.value)} maxLength={20} aria-label={t('Another way', 'और कोई')} placeholder={t('other', 'और')} className="min-h-10 w-24 rounded-full bg-card px-3.5 shadow-[inset_0_0_0_1.5px_var(--slab-2)] outline-none t-label placeholder:text-ink-3 focus:shadow-[inset_0_0_0_2.5px_var(--enamel-text)]" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        {!x && <Field label={t('On the shelf now', 'अभी कितने हैं')}><Input inputMode="numeric" value={opening ? String(opening) : ''} onChange={(e) => f.set('opening', whole(e.target.value))} placeholder="0" className="t-num" /></Field>}
        <Field label={t('Buy more at', 'इतने पर और मंगाएं')}><Input inputMode="numeric" value={reorderAt ? String(reorderAt) : ''} onChange={(e) => f.set('reorderAt', whole(e.target.value))} placeholder="0" className="t-num" /></Field>
        <Field label={t(`Price of one ${unit || 'piece'}`, `एक ${counted(unit || 'pc')} का दाम`)} className={cx(!x && 'col-span-2')}><MoneyInput value={price} onChange={(paise) => f.set('price', paise)} /></Field>
      </div>
      <div>
        <Level item={{ qty, reorderAt, unit, low: qty <= reorderAt }} tall />
        <p className="mt-1.5 text-ink-2 t-label">{reorderAt ? t(`It shows as running out at ${reorderAt} ${unit}, and as full at ${Math.max(reorderAt * 3, qty)}.`, `${reorderAt} ${counted(unit)} पर कम दिखेगा, और ${Math.max(reorderAt * 3, qty)} पर पूरा।`) : t('Without a level it never shows as running out.', 'लेवल न हो तो कभी कम नहीं दिखेगा।')}{price ? ` ${t(`What is there is worth ${rupees(price * qty)}.`, `अभी के सामान की कीमत ${rupees(price * qty)} है।`)}` : ''}</p>
      </div>
      <SheetFoot><Button type="submit" size="l" full tone={missing ? 'slab' : 'enamel'} busy={save.busy} disabled={Boolean(missing)}>{missing ?? (x ? t('Save', 'सेव करें') : t('Add it', 'जोड़ें'))}</Button></SheetFoot>
    </form>
  )
}
