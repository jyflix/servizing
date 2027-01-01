import { CalendarPlus, ChatCircleText } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { rupees } from '@shared/money'
import { present } from '@shared/time'
import { placeHi } from '@shared/placeWords'
import { useSociety } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useLeft } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { Button, ButtonLink } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Empty } from '@/ui/Feedback'
import { CheckRow } from '@/ui/Form'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Facts } from '@/ui/Surface'
import { saveToCalendar } from './calendarFile'
import { Ticket } from './Ticket'
import { useHere, useSpan, type T, type Visit } from './words'

/** The office's words are kept under the family's own note. This takes them apart again. */
export function noteParts(note: string, t: T): { own: string; office: string | null } {
  const lines = note.split('\n').filter(Boolean)
  const theirs = lines.filter((l) => /^(Declined: |Cancelled by the office: |The office did not answer)/.test(l))
  const office = theirs.map((l) => (l.startsWith('The office did not') ? t(l, 'ऑफिस समय पर जवाब नहीं दे पाया।') : l.replace(/^(Declined|Cancelled by the office): /, ''))).join(' ')
  return { own: lines.filter((l) => !theirs.includes(l)).join('\n'), office: office || null }
}

/** One booking opened from its ticket or from a message, with the way to cancel it. */
export function VisitSheet({ visit, missing, onClose }: { visit: Visit | null; missing: boolean; onClose: () => void }) {
  const { t } = useWords()
  const [kept, setKept] = useState(visit)
  if (visit && visit !== kept) setKept(visit)
  return (
    <Sheet open={Boolean(visit) || missing} onClose={onClose} title={missing ? t('Not in your bookings', 'आपकी बुकिंग में नहीं है') : t('Your booking', 'आपकी बुकिंग')}>
      {missing ? <Empty compact title={t('This booking is not here any more', 'यह बुकिंग अब यहां नहीं है')}>{t('It may be an old one, or it belongs to another flat.', 'शायद पुरानी है, या किसी और फ्लैट की है।')}</Empty> : kept && <Body key={kept.key} visit={kept} onClose={onClose} />}
    </Sheet>
  )
}

function Body({ visit: v, onClose }: { visit: Visit; onClose: () => void }) {
  const { t, day, time } = useWords()
  const here = useHere()
  const { helpdesk } = useSociety()
  const [ask, setAsk] = useState(false)
  const b = v.first
  const can = v.parts.filter((p) => p.canCancel)
  const note = noteParts(b.note, t)
  const ahead = v.startsAt.getTime() > present() && (b.status === 'confirmed' || b.status === 'pending')
  return (
    <div className="space-y-5 pb-2">
      <Ticket visit={v} big dead={!ahead && b.status !== 'confirmed'} />
      {note.office && (
        <p className="flex items-start gap-3 rounded-2xl bg-bay-soft px-4 py-3.5 text-bay-text"><ChatCircleText size={22} weight="duotone" className="shrink-0" aria-hidden /><span><span className="block t-label">{t('From the office', 'ऑफिस से')}</span>{note.office}</span></p>
      )}
      <Facts
        items={[
          [t('Cost', 'खर्च'), v.amountPaise ? t(`${rupees(v.amountPaise)}${b.status === 'pending' ? ', if the office says yes' : ''}`, `${rupees(v.amountPaise)}${b.status === 'pending' ? ', मंज़ूरी मिलने पर' : ''}`) : t('Free', 'मुफ़्त')],
          [t('Booked by', 'किसने बुक की'), b.byOffice ? t('The office, for you', 'ऑफिस ने, आपके लिए') : b.bookedBy],
          [t('Booked', 'कब बुक की'), `${day(b.createdAt)}, ${time(b.createdAt)}`],
          [t('For', 'किस काम से'), note.own],
        ]}
      />
      {ahead ? (
        <div className="grid grid-cols-2 gap-2.5">
          <Button tone="slab" icon={CalendarPlus} onClick={() => saveToCalendar({ id: b.id, title: b.amenity, startsAt: v.startsAt, endsAt: v.endsAt, place: b.place })}>{t('My calendar', 'मेरा कैलेंडर')}</Button>
          {can.length > 0 && <Button tone="slab" className="!text-stop-text" onClick={() => setAsk(true)}>{t('Cancel it', 'रद्द करें')}</Button>}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <ButtonLink tone="slab" to={`${here}/bookings/${b.amenityId}`}>{t('Book again', 'फिर बुक करें')}</ButtonLink>
          {note.office && <CallButton phone={helpdesk.phone} name={t('the office', 'ऑफिस')} full />}
        </div>
      )}
      <CancelVisit visit={v} open={ask} onClose={() => setAsk(false)} onDone={() => { setAsk(false); onClose() }} />
    </div>
  )
}

function CancelVisit({ visit: v, open, onClose, onDone }: { visit: Visit; open: boolean; onClose: () => void; onDone: () => void }) {
  const api = useApi()
  const { t, day, time } = useWords()
  const span = useSpan()
  const can = v.parts.filter((p) => p.canCancel)
  const [off, setOff] = useState<string[]>([])
  const chosen = can.filter((p) => !off.includes(p.id))
  const paid = chosen.filter((p) => p.status === 'confirmed' && p.amountPaise > 0)
  const paise = paid.reduce((n, p) => n + p.amountPaise, 0)
  const bills = useQuery(api.billing.myBills.queryOptions({ unitId: v.first.unitId }, { enabled: open && paise > 0 })).data
  const waiting = bills && paid.every((p) => bills.nextBill.some((c) => c.sourceId === p.id))
  const cancel = useAct(api.amenities.cancel.mutationOptions(), { touch: ['amenities', 'billing'], feel: 'none' })
  const [busy, setBusy] = useState(false)

  const money = v.first.status === 'pending'
    ? t('Nothing has been charged yet.', 'अभी कोई पैसा नहीं लगा है।')
    : !paise ? t('It costs nothing to cancel.', 'रद्द करने का कोई पैसा नहीं लगता।')
      : waiting === false ? t(`The ${rupees(paise)} is already on a bill, so it does not come off by itself. Please ask the office about it.`, `${rupees(paise)} बिल में जुड़ चुके हैं, इसलिए अपने आप नहीं हटेंगे। ऑफिस से बात करें।`)
        : t(`The ${rupees(paise)} comes off your next bill.`, `${rupees(paise)} अगले बिल से हट जाएंगे।`)
  const since = useLeft(open)
  const run = async () => {
    const left = since()
    setBusy(true)
    let done = 0
    let onBill = ''
    for (const p of chosen) {
      const out = await cancel.run({ bookingId: p.id })
      if (!out) break
      done++
      onBill = out.onBill ?? onBill
    }
    setBusy(false)
    if (!done) return
    if (onBill) toast(t(`Cancelled. The charge is on bill ${onBill}. Please ask the office to take it off.`, `रद्द हो गई। पैसा बिल ${onBill} में है। ऑफिस से हटाने को कहें।`), { ms: 9000 })
    else toast(t('Cancelled. The place is free for someone else.', 'रद्द हो गई। जगह किसी और के लिए खाली है।'), { tone: 'good' })
    if (!left()) onDone()
  }
  return (
    <Confirm open={open} onClose={onClose} title={t(`Cancel ${v.first.amenity}?`, `${placeHi(v.first.amenity)} की बुकिंग रद्द करें?`)} yes={t('Cancel it', 'रद्द करें')} busy={busy} onYes={() => void run()} body={t(`${day(v.startsAt)}, ${time(v.startsAt)}. ${money}`, `${day(v.startsAt)}, ${time(v.startsAt)}। ${money}`)}>
      {can.length > 1 && (
        <ul className="ruled card mt-4 overflow-clip">
          {can.map((p) => <li key={p.id}><CheckRow checked={!off.includes(p.id)} onChange={(on) => (on ? setOff(off.filter((x) => x !== p.id)) : chosen.length > 1 && setOff([...off, p.id]))}>{span(p)}</CheckRow></li>)}
        </ul>
      )}
    </Confirm>
  )
}
