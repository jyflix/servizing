import { useState } from 'react'
import { rupeesInWords } from '@shared/money'
import { addDays, istDay } from '@shared/time'
import { useKeptFields } from '@/features/people/fields'
import { useAct, useApi } from '@/lib/api'
import { Button } from '@/ui/Button'
import { Field, Input, MoneyInput, Textarea } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { SheetFoot } from './SheetFoot'
import { useUpkeepWords, type Vendor } from './words'

/** The same day a year on, less one: a contract from 5 May runs to 4 May. */
const yearFrom = (day: string) => addDays(`${Number(day.slice(0, 4)) + 1}${day.slice(4)}`, -1)

/** A company that looks after something: who to ring, and what was agreed. `renew` starts the next year where this one ends. */
export function VendorForm({ open, vendor, renew, onClose, onSaved }: { open: boolean; vendor?: Vendor; renew?: boolean; onClose: () => void; onSaved?: (id: string) => void }) {
  const { t } = useUpkeepWords()
  const [round, setRound] = useState(0)
  const [was, setWas] = useState(open)
  if (open !== was) {
    setWas(open)
    if (open) setRound(round + 1)
  }
  return (
    <Sheet careful={Boolean(vendor)} open={open} onClose={onClose} kind="side" width={520} title={!vendor ? t('Add a vendor', 'कंपनी जोड़ें') : renew ? t(`Renew with ${vendor.name}`, `${vendor.name} का कॉन्ट्रैक्ट आगे बढ़ाएं`) : t('Change the details', 'जानकारी बदलें')}>
      <Form key={round} vendor={vendor} renew={renew} onDone={(id) => { onClose(); onSaved?.(id) }} />
    </Sheet>
  )
}

function Form({ vendor: x, renew, onDone }: { vendor?: Vendor; renew?: boolean; onDone: (id: string) => void }) {
  const api = useApi()
  const { t } = useUpkeepWords()
  const from = renew ? (x?.contractTo && x.contractTo >= addDays(istDay(), -30) ? addDays(x.contractTo, 1) : istDay()) : (x?.contractFrom ?? '')
  const f = useKeptFields(`vendor-${x?.id ?? 'new'}`, { yearly: x?.yearlyPaise || null, name: x?.name ?? '', service: x?.service ?? '', contact: x?.contact ?? '', phone: x?.phone ?? '', contractFrom: from, contractTo: renew ? yearFrom(from) : (x?.contractTo ?? ''), note: x?.note ?? '' }, Boolean(x))
  const { yearly, ...v } = f.v
  const save = useAct(api.assets.saveVendor.mutationOptions(), { touch: ['assets', 'society', 'expenses'], feel: 'yes', done: renew ? t('Renewed. You are told again before the new date.', 'बढ़ा दिया। नई तारीख से पहले फिर खबर मिलेगी।') : x ? t('Saved', 'सेव हो गया') : t('Added', 'जोड़ दी'), always: () => f.sent(), onDone: (r) => onDone(r.id) })
  const missing = !v.name.trim() ? t('Write the name of the company', 'कंपनी का नाम लिखें') : !v.service.trim() ? t('Say what they do', 'क्या काम करते हैं, लिखें') : v.contractFrom && v.contractTo && v.contractTo < v.contractFrom ? t('The contract ends before it starts', 'तारीखें उल्टी हैं') : null
  const contract = (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Field label={t('Contract from', 'कॉन्ट्रैक्ट कब से')}><Input type="date" {...f.bind('contractFrom')} onChange={(e) => { f.set('contractFrom', e.target.value); if (e.target.value && !v.contractTo) f.set('contractTo', yearFrom(e.target.value)) }} /></Field>
        <Field label={t('Contract till', 'कब तक')}><Input type="date" {...f.bind('contractTo')} min={v.contractFrom || undefined} /></Field>
      </div>
      <Field label={t('Agreed for a year', 'साल का तय')} hint={yearly ? rupeesInWords(yearly) : renew ? undefined : t('Leave the dates and this empty for somebody you only call when needed.', 'जिन्हें सिर्फ़ ज़रूरत पर बुलाते हैं, उनके लिए तारीखें और यह खाली छोड़ें।')}><MoneyInput value={yearly} onChange={(paise) => f.set('yearly', paise)} /></Field>
    </div>
  )
  return (
    <form className="space-y-6 pb-2" onSubmit={(e) => { e.preventDefault(); if (!missing && !save.busy) void save.run({ ...v, id: x?.id, contractFrom: v.contractFrom || null, contractTo: v.contractTo || null, yearlyPaise: yearly ?? 0 }) }}>
      {renew && contract}
      {!renew && (
        <>
          <Field label={t('Company', 'कंपनी')}><Input {...f.bind('name')} maxLength={80} autoComplete="off" autoFocus={!x} /></Field>
          <Field label={t('What they do', 'क्या काम करते हैं')}><Input {...f.bind('service')} maxLength={80} autoComplete="off" placeholder="Lift service and repair" /></Field>
        </>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Field label={t('Who to ask for', 'किससे बात करें')}><Input {...f.bind('contact')} maxLength={80} autoComplete="off" /></Field>
        <Field label={t('Phone', 'फ़ोन')}><Input type="tel" inputMode="tel" {...f.bind('phone')} maxLength={16} autoComplete="off" className="t-num" /></Field>
      </div>
      {!renew && contract}
      <Field label={t('Note', 'नोट')} hint={t('What is included, and what is not.', 'क्या शामिल है और क्या नहीं।')}><Textarea {...f.bind('note')} rows={2} maxLength={300} /></Field>
      <SheetFoot><Button type="submit" size="l" full tone={missing ? 'slab' : 'enamel'} busy={save.busy} disabled={Boolean(missing)}>{missing ?? (renew ? t('Renew the contract', 'कॉन्ट्रैक्ट आगे बढ़ाएं') : x ? t('Save', 'सेव करें') : t('Add it', 'जोड़ें'))}</Button></SheetFoot>
    </form>
  )
}
