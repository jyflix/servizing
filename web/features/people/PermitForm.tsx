import { CaretDown } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { PERMIT_KINDS, type PermitKind } from '@shared/security'
import { addDays, istDay } from '@shared/time'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useLeft } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { FlatChoice } from '@/ui/FlatChoice'
import { Field, Input, PhoneInput, Stepper, Switch, Textarea } from '@/ui/Form'
import { useKeptFields } from './fields'
import { sameLift } from './PermitPanel'
import type { Permit } from './words'

/** What the office has to know before it can say yes. */
export function permitNeeds(kind: PermitKind, t: (en: string, hi: string) => string): string {
  const { noticeDays, maxDays } = PERMIT_KINDS[kind]
  const ahead = noticeDays ? t('Ask at least a day ahead', 'कम से कम एक दिन पहले बताएं') : t('The same day is fine', 'उसी दिन भी चलेगा')
  const long = maxDays > 60 ? t('up to three months', 'तीन महीने तक') : t(`up to ${maxDays} days`, `${maxDays} दिन तक`)
  return t(`${ahead}, ${long}.`, `${ahead}, ${long}।`)
}

export interface Draft {
  /** The earlier permit, when somebody asks again. */
  id?: string
  kind: PermitKind
  /** The flat it was for, when somebody asks again. */
  unitId?: string
  detail?: string
  contractor?: string
  contractorPhone?: string
  vehicleNo?: string
  workers?: number
}

/** One form for all four kinds. Each asks only for what it needs, and keeps what is merely useful folded away. `office` holds the open permits, to look for clashes. */
export function PermitForm({ kind, flats, onDone, from, office }: { kind: PermitKind; flats: { id: string; label: string }[]; onDone: (permitId: string) => void; from?: Draft; office?: Permit[] }) {
  const api = useApi()
  const { t } = useWords()
  const rule = PERMIT_KINDS[kind]
  const soonest = addDays(istDay(), rule.noticeDays)
  const f = useKeptFields(`permit-${kind}-${office ? flats[0]?.id : (from?.id ?? 'new')}`, {
    unitId: flats.find((x) => x.id === from?.unitId)?.id ?? flats[0]?.id ?? '', fromDay: soonest, toDay: soonest,
    detail: from?.detail ?? '', contractor: from?.contractor ?? '', contractorPhone: from?.contractorPhone ?? '', vehicleNo: from?.vehicleNo ?? '', workers: from?.workers ?? 0,
  })
  const { unitId, workers } = f.v
  const [atOnce, setAtOnce] = useState(true)
  const [more, setMore] = useState(Boolean(f.v.contractorPhone || f.v.vehicleNo || f.v.workers || (kind !== 'goods_out' && f.v.detail)))
  const ask = useAct(api.security.askPermit.mutationOptions(), { touch: ['security'], feel: 'yes', quiet: true })
  const approve = useAct(api.security.decidePermit.mutationOptions(), { touch: ['security'], done: (p) => `Approved. ${p.unit} has the code.` })
  const work = kind === 'renovation'
  const goods = kind === 'goods_out'
  const moving = !work && !goods
  const unit = flats.find((x) => x.id === unitId)?.label ?? ''
  const clash = office ? sameLift({ kind, unit, fromDay: f.v.fromDay, toDay: f.v.toDay }, office) : null
  const missing = work ? (!f.v.detail.trim() ? t('Say what work will be done', 'बताएं क्या काम होगा') : !f.v.contractor.trim() ? t('Say who will do the work', 'बताएं काम कौन करेगा') : null) : goods && !f.v.detail.trim() ? t('List what leaves', 'क्या जा रहा है, लिखें') : null
  const first = (day: string) => {
    if (!day) return
    const end = addDays(day, rule.maxDays - 1)
    f.set('fromDay', day)
    if (f.v.toDay < day) f.set('toDay', day)
    else if (f.v.toDay > end) f.set('toDay', end)
    ask.reset()
  }
  const since = useLeft()
  const send = async () => {
    const left = since()
    const out = await ask.run({ ...f.v, kind })
    if (!out) return
    f.sent()
    if (office && atOnce) await approve.run({ permitId: out.id, approve: true })
    if (!left()) onDone(out.id)
  }
  const phone = <Field label={t('Their mobile', 'उनका मोबाइल')} optional><PhoneInput {...f.bind('contractorPhone')} autoComplete="off" /></Field>
  const people = <div className="flex items-center justify-between gap-4"><span className="t-label">{t('Workers coming', 'कितने लोग आएंगे')}</span><Stepper value={workers} onChange={(n) => f.set('workers', n)} min={0} max={100} label={t('Workers coming', 'कितने लोग आएंगे')} /></div>
  return (
    <form className="space-y-5 pb-2" onSubmit={(e) => { e.preventDefault(); if (!missing) void send() }}>
      {flats.length > 1 && <Field label={t('Which flat', 'कौन सा फ्लैट')}><FlatChoice label={t('Which flat', 'कौन सा फ्लैट')} value={unitId} onChange={(id) => f.set('unitId', id)} flats={flats.map((x) => ({ unitId: x.id, unit: x.label }))} /></Field>}
      <div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3">
          <Field label={t('First day', 'पहला दिन')}><Input type="date" min={soonest} max={addDays(istDay(), 180)} value={f.v.fromDay} onChange={(e) => first(e.target.value)} required className="px-3" /></Field>
          <Field label={t('Last day', 'आखिरी दिन')}><Input type="date" min={f.v.fromDay} max={addDays(f.v.fromDay, rule.maxDays - 1)} value={f.v.toDay} onChange={(e) => { if (e.target.value) f.set('toDay', e.target.value); ask.reset() }} required className="px-3" /></Field>
        </div>
        <p className="mt-1.5 t-small text-ink-3">{permitNeeds(kind, t)}</p>
      </div>
      {clash && <p className="rounded-control bg-bay-soft p-3.5 t-label text-bay-text" role="status">{clash}</p>}
      {work && <Field label={t('What work', 'क्या काम')} hint={t('The guard sees this when workers come.', 'मज़दूर आने पर गार्ड को यही दिखेगा।')}><Textarea {...f.bind('detail')} rows={2} maxLength={300} placeholder={t('New kitchen cabinets, some drilling', 'नई रसोई की अलमारी, थोड़ी ड्रिलिंग')} /></Field>}
      {goods && <Field label={t('What is leaving', 'क्या बाहर जा रहा है')}><Textarea {...f.bind('detail')} rows={2} maxLength={300} placeholder={t('One sofa, two chairs, a fridge', 'एक सोफ़ा, दो कुर्सियां, फ्रिज')} /></Field>}
      <Field label={work ? t('Who does the work', 'काम कौन करेगा') : moving ? t('Packers and movers', 'पैकर्स और मूवर्स') : t('Who takes it', 'कौन ले जाएगा')} optional={!work}><Input {...f.bind('contractor')} autoComplete="off" autoCapitalize="words" maxLength={80} /></Field>
      {work ? (
        <>
          {phone}
          {people}
        </>
      ) : (
        <div>
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="-my-1 flex min-h-11 w-full items-center justify-between rounded-xl text-left t-label text-ink-2">
            {moving ? t('Truck number, their phone, how many people', 'ट्रक नंबर, फ़ोन, कितने लोग') : t('Van number, their phone', 'गाड़ी का नंबर, फ़ोन')}
            <CaretDown size={18} weight="bold" className={cx('shrink-0 transition-transform duration-150', more && 'rotate-180')} aria-hidden />
          </button>
          <AnimatePresence initial={false}>
            {more && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.calm} className="-mx-1 overflow-hidden px-1">
                <div className="space-y-5 pb-1 pt-3">
                  <Field label={t('Truck or van number', 'ट्रक या वैन का नंबर')} optional><Input {...f.bind('vehicleNo')} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={15} /></Field>
                  {phone}
                  {moving && people}
                  {moving && <Field label={t('Anything to know', 'कुछ बताना है')} optional><Textarea {...f.bind('detail')} rows={2} maxLength={300} /></Field>}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
      {office && <div className="card px-4 py-1"><Switch checked={atOnce} onChange={setAtOnce} label="Approve it right away" sub={atOnce ? 'The family gets the code at once' : 'It waits here for an answer'} /></div>}
      {ask.error && <p role="alert" className="rounded-control bg-stop-soft p-3.5 t-label text-stop-text">{ask.error}</p>}
      <Button type="submit" size="l" full busy={ask.busy || approve.busy} disabled={Boolean(missing) || !unitId}>{missing ?? (office ? (atOnce ? 'Write and approve' : 'Write the permit') : t('Ask the office', 'ऑफिस से पूछें'))}</Button>
      {kind === 'move_out' && !office && <p className="t-small text-ink-3">{t('Anything unpaid stays on your bill. It never stops you from moving.', 'जो बाकी है वह बिल में रहेगा। इससे आपका जाना नहीं रुकता।')}</p>}
    </form>
  )
}
