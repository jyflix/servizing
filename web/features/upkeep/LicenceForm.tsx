import { useState } from 'react'
import { addDays, daysBetween, istDay } from '@shared/time'
import { useKeptFields } from '@/features/people/fields'
import { useAct, useApi } from '@/lib/api'
import { Button } from '@/ui/Button'
import { Field, Input, Textarea } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { ScanPicker, type Scan } from './scans'
import { SheetFoot } from './SheetFoot'
import { useUpkeepWords, type Licence } from './words'

/** What societies are usually asked for, so that a new one is not forgotten because nobody thought of it. */
const USUAL = ['Fire safety certificate', 'Lift licence, all towers', 'Generator inspection', 'Consent to run the sewage plant', 'Borewell permission', 'Swimming pool water test', 'Building insurance', 'Society registration']

const inAYear = (day: string) => `${Number(day.slice(0, 4)) + 1}${day.slice(4)}`

/** `renew` is the new paper for an old licence: the scan first, because the rest is read off it. */
export function LicenceForm({ open, licence, renew, have = [], onClose, onSaved }: { open: boolean; licence?: Licence; renew?: boolean; /** Titles that are on the wall already. */ have?: string[]; onClose: () => void; onSaved?: (id: string) => void }) {
  const { t } = useUpkeepWords()
  const [round, setRound] = useState(0)
  const [was, setWas] = useState(open)
  if (open !== was) {
    setWas(open)
    if (open) setRound(round + 1)
  }
  return (
    <Sheet careful={Boolean(licence)} open={open} onClose={onClose} kind="side" width={500} title={!licence ? t('Add a licence', 'लाइसेंस जोड़ें') : renew ? t('Add the new one', 'नया वाला जोड़ें') : t('Change the details', 'जानकारी बदलें')} sub={licence && renew ? licence.title : undefined}>
      <Form key={round} licence={licence} renew={renew} have={have} onDone={(id) => { onClose(); onSaved?.(id) }} />
    </Sheet>
  )
}

function Form({ licence: x, renew, have, onDone }: { licence?: Licence; renew?: boolean; have: string[]; onDone: (id: string) => void }) {
  const api = useApi()
  const { t, due, dated } = useUpkeepWords()
  const today = istDay()
  // Most run a year from the day the old one ends, or from today when that day has passed.
  const next = x ? inAYear(x.expiresOn >= today ? x.expiresOn : today) : ''
  const f = useKeptFields(`licence-${x?.id ?? 'new'}`, { scan: (x?.fileId && !renew ? { id: x.fileId, name: '' } : null) as Scan | null, title: x?.title ?? '', authority: x?.authority ?? '', number: x?.number ?? '', issuedOn: renew ? today : (x?.issuedOn ?? ''), expiresOn: renew ? next : (x?.expiresOn ?? ''), note: x?.note ?? '' }, Boolean(x))
  const { v } = f
  const { scan } = v
  const save = useAct(api.assets.saveLicence.mutationOptions(), { touch: ['assets', 'society'], feel: 'yes', done: (r) => (renew ? t(`Renewed. It holds for ${r.daysLeft} days.`, `नया हो गया। ${r.daysLeft} दिन चलेगा।`) : x ? t('Saved', 'सेव हो गया') : t('On the wall. You are told 60, 30 and 7 days before it ends.', 'जोड़ दिया। खत्म होने से 60, 30 और 7 दिन पहले खबर मिलेगी।')), always: () => f.sent(), onDone: (r) => onDone(r.id) })
  const missing = !v.title.trim() ? t('Say what it is', 'क्या है, लिखें') : !v.expiresOn ? t('Write its last day', 'आखिरी तारीख लिखें') : v.issuedOn && v.expiresOn < v.issuedOn ? t('It ends before it was given', 'तारीखें उल्टी हैं') : renew && x && v.expiresOn <= x.expiresOn ? t('The new one has to end later', 'नया वाला बाद में खत्म होना चाहिए') : null
  const left = v.expiresOn ? daysBetween(today, v.expiresOn) : null
  const ideas = USUAL.filter((u) => !have.some((h) => h.toLowerCase().includes(u.toLowerCase().split(',')[0]!)))
  return (
    <form className="space-y-6 pb-2" onSubmit={(e) => { e.preventDefault(); if (!missing && !save.busy) void save.run({ id: x?.id, title: v.title.trim(), authority: v.authority, number: v.number, issuedOn: v.issuedOn || null, expiresOn: v.expiresOn, fileId: scan?.id ?? null, note: v.note }) }}>
      <ScanPicker value={scan} onChange={(s) => f.set('scan', s)} tall={renew || !x} prompt={renew ? t('Photo or PDF of the new paper', 'नए कागज़ की फ़ोटो या PDF') : undefined} />
      {!renew && (
        <Field label={t('What it is', 'क्या है')}><Input {...f.bind('title')} maxLength={80} autoComplete="off" /></Field>
      )}
      {!x && !v.title && ideas.length > 0 && (
        <div className="-mt-3 flex flex-wrap gap-2" role="group" aria-label={t('Usual ones', 'आम तौर पर')}>
          {ideas.map((u) => <button key={u} type="button" onClick={() => f.set('title', u)} className="min-h-10 rounded-full bg-card px-3.5 shadow-[inset_0_0_0_1.5px_var(--slab-2)] t-label hover:bg-slab">{u}</button>)}
        </div>
      )}
      <Field label={t('Its last day', 'आखिरी तारीख')} hint={left === null ? undefined : left < 0 ? t(`It ended ${dated(v.expiresOn)}`, `${dated(v.expiresOn)} को खत्म हो चुका`) : t(`That is ${due(left)}`, `यानी ${due(left)}`)}><Input type="date" {...f.bind('expiresOn')} min={renew && x ? addDays(x.expiresOn, 1) : undefined} /></Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t('Given on', 'कब मिला')}><Input type="date" {...f.bind('issuedOn')} max={today} /></Field>
        <Field label={t('Number', 'नंबर')}><Input {...f.bind('number')} maxLength={60} autoComplete="off" className="t-num" /></Field>
      </div>
      {!renew && <Field label={t('Who gives it', 'कौन देता है')}><Input {...f.bind('authority')} maxLength={80} autoComplete="off" placeholder="Municipal fire department" /></Field>}
      <Field label={t('Note', 'नोट')} hint={t('Who to go to, and what they ask for.', 'किसके पास जाना है और क्या मांगते हैं।')}><Textarea {...f.bind('note')} rows={2} maxLength={300} /></Field>
      <SheetFoot><Button type="submit" size="l" full tone={missing ? 'slab' : renew ? 'go' : 'enamel'} busy={save.busy} disabled={Boolean(missing)}>{missing ?? (renew ? t('Put up the new one', 'नया वाला लगाएं') : x ? t('Save', 'सेव करें') : t('Put it on the wall', 'जोड़ें'))}</Button></SheetFoot>
    </form>
  )
}
