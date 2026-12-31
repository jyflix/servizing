import { useState } from 'react'
import { PRIORITIES, type Priority } from '@shared/tickets'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Chips, Choice, Field, Input, Textarea } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { useKeep, useStep } from './acts'
import { useDraft } from './draft'
import { priorityWords } from './face'
import { promiseFor, useRules } from './promise'
import { inWords, type Detail } from './words'

interface SheetFor {
  ticket: Detail
  open: boolean
  onClose: () => void
}

/** A new priority is a new promise, so each choice says what it would mean before it is made. */
export function PrioritySheet({ ticket, open, onClose }: SheetFor) {
  const { t } = useWords()
  return (
    <Sheet open={open} onClose={onClose} title={t('How urgent is it?', 'कितना ज़रूरी है?')} sub={t('The time to fix it is counted from when it was raised.', 'समय शिकायत दर्ज होने से गिना जाता है।')}>
      <PriorityForm ticket={ticket} onClose={onClose} />
    </Sheet>
  )
}
function PriorityForm({ ticket: x, onClose }: { ticket: Detail; onClose: () => void }) {
  const api = useApi()
  const words = useWords()
  const { t } = words
  const rules = useRules()
  const keep = useKeep()
  const [to, setTo] = useState<Priority>(x.priority)
  const [note, setNote] = useState('')
  const save = useAct(api.tickets.setPriority.mutationOptions(), { touch: ['tickets'], feel: 'yes', done: t('Changed. There is a new time to fix it by.', 'बदल दिया। नया समय तय हो गया।'), onDone: (now) => { keep(now); onClose() } })
  const slot = x.slotFrom && x.slotTo ? { from: x.slotFrom, to: x.slotTo } : null
  return (
    <div className="space-y-5 pb-2">
      <Choice label={t('Priority', 'प्राथमिकता')} columns={1} value={to} onChange={setTo} options={PRIORITIES.toReversed().map((p) => ({ value: p, label: t(priorityWords[p].en, priorityWords[p].hi), sub: t(`Fix it by ${inWords(promiseFor(x.category, p, x.clockFrom, rules, slot).by, words)}`, `${inWords(promiseFor(x.category, p, x.clockFrom, rules, slot).by, words)} तक ठीक करना है`) }))} />
      {to === 'emergency' && x.priority !== 'emergency' && <p className="rounded-control bg-stop-soft p-3.5 text-stop-text t-label">{t('Everyone on duty who could help is called at once, with the admin.', 'ड्यूटी पर जो भी मदद कर सकते हैं, सबको और एडमिन को तुरंत बुलाया जाएगा।')}</p>}
      <Field label={t('Why', 'क्यों')} optional><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} autoComplete="off" /></Field>
      <Button size="l" full tone={to === 'emergency' ? 'stop' : 'enamel'} disabled={to === x.priority} busy={save.busy} onClick={() => void save.run({ ticketId: x.id, priority: to, note })}>{t('Change it', 'बदलें')}</Button>
    </div>
  )
}

const howKnown: [string, string][] = [
  ['They said so on the phone.', 'फ़ोन पर बताया'],
  ['We went and checked.', 'जाकर देखा'],
  ['They came to the desk and said so.', 'डेस्क पर आकर बताया'],
]
/** Closing for somebody else is allowed, but it is written down with how the office knows. */
export function CloseSheet({ ticket, open, onClose }: SheetFor) {
  const { t } = useWords()
  return (
    <Sheet open={open} onClose={onClose} title={ticket.unitId ? t('Close it for the resident?', 'निवासी की ओर से बंद करें?') : t('Checked and fixed?', 'जांच लिया, ठीक है?')} sub={ticket.unitId ? t('They have not confirmed it yet. Say how you know it is fixed.', 'उन्होंने अभी पुष्टि नहीं की है। बताएं कि आपको कैसे पता।') : undefined}>
      <CloseForm ticket={ticket} onClose={onClose} />
    </Sheet>
  )
}
function CloseForm({ ticket: x, onClose }: { ticket: Detail; onClose: () => void }) {
  const { t } = useWords()
  const [note, setNote, sent] = useDraft(`${x.id}/close`, '')
  const must = Boolean(x.unitId) && !x.you.owner
  const step = useStep(x.id, { done: t('Closed', 'बंद हो गई'), onDone: () => { sent(); onClose() } })
  return (
    <div className="space-y-4 pb-2">
      {must && <Chips label={t('How you know', 'कैसे पता')} value={note} onChange={setNote} options={howKnown.map(([en, hi]) => ({ value: en, label: t(en.replace(/\.$/, ''), hi) }))} />}
      <Field label={must ? t('Or write it', 'या लिखें') : t('Note', 'नोट')} optional={!must}>
        <Textarea value={howKnown.some(([en]) => en === note) ? '' : note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={300} />
      </Field>
      <Button size="l" tone="go" full disabled={must && note.trim().length < 3} busy={step.busy} onClick={() => void step.run('close', { note })}>{t('Close it', 'बंद करें')}</Button>
    </div>
  )
}
