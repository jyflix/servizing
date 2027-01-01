import { ArrowCounterClockwise } from '@phosphor-icons/react'
import { useState } from 'react'
import { useMe } from '@/app/me'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Field, Textarea } from '@/ui/Form'
import { PhotoPicker } from '@/ui/Photo'
import { Confirm, Sheet } from '@/ui/Sheet'
import { useStep } from './acts'
import { useDraft } from './draft'
import { Proof } from './Photos'
import { firstOf, onWhen, type Detail } from './words'

/** The crew say it is done. Only the person it was done for can agree. */
export function IsItFixed({ ticket: x, onNotYet }: { ticket: Detail; onNotYet: () => void }) {
  const words = useWords()
  const { t } = words
  const step = useStep(x.id)
  const who = x.assignee ? firstOf(x.assignee.name) : null
  return (
    <section className="card p-5 shadow-[inset_0_0_0_2.5px_var(--go)]">
      <h2 className="t-title">{t('Is it fixed?', 'क्या यह ठीक हो गया?')}</h2>
      {x.fixNote && (
        <p className="mt-2 leading-snug [overflow-wrap:anywhere]">
          {who && <span className="font-[660]">{who}: </span>}
          {x.fixNote}
        </p>
      )}
      <Proof ticket={x} className="mt-4" />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button tone="slab" size="xl" disabled={step.busy} onClick={onNotYet} className="!px-3">
          {t('Not yet', 'अभी नहीं')}
        </Button>
        <Button tone="go" size="xl" busy={step.busy} onClick={() => void step.run('close')} className="!px-3">
          {t('Yes, fixed', 'हां, ठीक है')}
        </Button>
      </div>
      {x.closesItselfAt && <p className="mt-3 text-center t-small text-ink-2">{t(`If nobody answers, it closes by itself ${onWhen(x.closesItselfAt, words)}.`, `जवाब न मिलने पर ${onWhen(x.closesItselfAt, words)} को अपने आप बंद होगी।`)}</p>}
    </section>
  )
}

/** One tap and a line of text: the same complaint goes back, with its number and its whole story. */
export function NotFixed({ ticket: x, open, onClose }: { ticket: Detail; open: boolean; onClose: () => void }) {
  const { t } = useWords()
  return (
    <Sheet open={open} onClose={onClose} title={x.status === 'closed' ? t('What is wrong now?', 'अब क्या दिक्कत है?') : t('What is still wrong?', 'क्या ठीक नहीं हुआ?')} sub={t('It goes back with the same number, and somebody comes again.', 'उसी नंबर पर वापस जाएगी, और कोई फिर आएगा।')}>
      <NotFixedForm ticket={x} onClose={onClose} />
    </Sheet>
  )
}
function NotFixedForm({ ticket: x, onClose }: { ticket: Detail; onClose: () => void }) {
  const { t } = useWords()
  const [note, setNote, noted] = useDraft(`${x.id}/again`, '')
  const [photos, setPhotos, shown] = useDraft<string[]>(`${x.id}/again-photos`, [])
  const step = useStep(x.id, { done: t('Opened again. The office has been told.', 'दोबारा खुल गई। ऑफिस को बता दिया।'), always: () => { noted(); shown() }, onDone: onClose })
  return (
    <div className="space-y-5 pb-2">
      <Field label={t('Tell us in a line', 'एक लाइन में बताएं')}>
        <Textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder={t('It still drips at night', 'रात में अब भी टपकता है')} />
      </Field>
      <PhotoPicker ids={photos} onChange={setPhotos} kind="ticket" max={4} prompt={t('Show it in a photo', 'फ़ोटो में दिखाएं')} />
      <Button size="l" full tone="stop" icon={ArrowCounterClockwise} busy={step.busy} disabled={note.trim().length < 2} onClick={() => void step.run('reopen', { note, photoIds: photos })}>
        {t('Send it back', 'वापस भेजें')}
      </Button>
    </div>
  )
}

/** Taking a complaint back, while nobody has set off for it. The office has to say why. */
export function CancelIt({ ticket: x, open, onClose }: { ticket: Detail; open: boolean; onClose: () => void }) {
  const { t } = useWords()
  const me = useMe()
  const [note, setNote] = useState('')
  const forced = !x.you.owner
  const step = useStep(x.id, { done: t('Cancelled', 'रद्द हो गई'), onDone: onClose })
  return (
    <Confirm
      open={open}
      onClose={onClose}
      title={t('Cancel this complaint?', 'शिकायत रद्द करें?')}
      body={forced ? t('The person who raised it will see your reason.', 'जिसने दर्ज की उसे आपका कारण दिखेगा।') : x.assignee ? t(`${firstOf(x.assignee.name)} will be told not to come.`, `${firstOf(x.assignee.name)} को न आने के लिए बता दिया जाएगा।`) : t('Nobody will come for it.', 'इसके लिए कोई नहीं आएगा।')}
      yes={t('Cancel it', 'रद्द करें')}
      busy={step.busy}
      onYes={() => void step.run('cancel', { note })}
    >
      <Field label={t('Reason', 'कारण')} optional={!forced} className="mt-4">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder={me.active.role === 'resident' ? t('It works again', 'अपने आप ठीक हो गया') : ''} />
      </Field>
    </Confirm>
  )
}
