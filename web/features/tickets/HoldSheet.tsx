import { HandCoins, House, Nut, Storefront, type Icon } from '@phosphor-icons/react'
import { useState } from 'react'
import { HOLD_REASONS, type HoldReason } from '@shared/catalog'
import { addDays, atTime, HOUR, istDay, istMinutes } from '@shared/time'
import { now as clock } from '@/lib/clock'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Chips, Choice, Field, Input } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { useStep } from './acts'
import type { Detail } from './words'

const icons: Record<HoldReason, Icon> = { part: Nut, resident: House, vendor: Storefront, approval: HandCoins }
type Until = 'soon' | 'evening' | 'tomorrow' | 'later' | 'unknown'

/** Stops the clock, and says out loud why. The resident sees the reason and when somebody means to be back. */
export function HoldSheet({ ticket: x, open, onClose, first }: { ticket: Detail; open: boolean; onClose: () => void; first?: HoldReason }) {
  const { t } = useWords()
  return (
    <Sheet open={open} onClose={onClose} title={t('What is it waiting for?', 'किसका इंतज़ार है?')} sub={t('The clock stops, and the resident sees why.', 'समय रुकेगा, और निवासी को कारण दिखेगा।')}>
      <HoldForm ticket={x} first={first ?? null} onClose={onClose} />
    </Sheet>
  )
}

function HoldForm({ ticket: x, first, onClose }: { ticket: Detail; first: HoldReason | null; onClose: () => void }) {
  const { t, time } = useWords()
  const [now] = useState(clock)
  const today = istDay(now)
  const [reason, setReason] = useState<HoldReason | null>(first)
  const [until, setUntil] = useState<Until>('unknown')
  const [note, setNote] = useState('')
  const step = useStep(x.id, { done: t('On hold. The resident has been told.', 'रोक दिया। निवासी को बता दिया।'), onDone: onClose })
  const times: Record<Exclude<Until, 'unknown'>, Date> = { soon: new Date(now + 2 * HOUR), evening: atTime(today, '18:00'), tomorrow: atTime(addDays(today, 1), '10:00'), later: atTime(addDays(today, 3), '10:00') }
  const options: { value: Until; label: string }[] = [
    { value: 'soon', label: t('In 2 hours', '2 घंटे में') },
    ...(istMinutes(now) < 16 * 60 ? [{ value: 'evening' as const, label: t('This evening', 'आज शाम') }] : []),
    { value: 'tomorrow', label: t('Tomorrow', 'कल') },
    { value: 'later', label: t('In 3 days', '3 दिन में') },
    { value: 'unknown', label: t('Not sure', 'पता नहीं') },
  ]
  return (
    <div className="space-y-5 pb-2">
      <Choice label={t('Reason', 'कारण')} size="l" value={reason} onChange={setReason} options={HOLD_REASONS.map((r) => ({ value: r.id, label: t(r.en, r.hi), icon: icons[r.id] }))} />
      <Field label={t('Back on it', 'फिर कब')} hint={until === 'unknown' ? undefined : t(`We will say ${time(times[until])}.`, `हम ${time(times[until])} बताएंगे।`)}>
        <Chips label={t('Back on it', 'फिर कब')} value={until} onChange={setUntil} options={options} />
      </Field>
      <Field label={t('Anything to add', 'कुछ और बताना है')} optional>
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} autoComplete="off" />
      </Field>
      <Button size="xl" tone="bay" full disabled={!reason} busy={step.busy} onClick={() => reason && void step.run('hold', { holdReason: reason, until: until === 'unknown' ? undefined : times[until], note })}>
        {t('Put on hold', 'रोक दें')}
      </Button>
    </div>
  )
}

const cannot: [string, string][] = [
  ['Busy with another job', 'दूसरे काम में व्यस्त'],
  ['Not my trade', 'यह मेरा काम नहीं'],
  ['My shift is over', 'मेरी शिफ्ट खत्म'],
  ['I do not have the tools', 'औज़ार नहीं हैं'],
]
/** Handing a job back early is better than finding out late. The supervisor hears at once. */
export function DeclineSheet({ ticket: x, open, onClose, onGone }: { ticket: Detail; open: boolean; onClose: () => void; onGone: () => void }) {
  const { t } = useWords()
  const [why, setWhy] = useState('')
  const step = useStep(x.id, { done: t('Handed back. The supervisor will find someone.', 'वापस कर दिया। सुपरवाइज़र किसी और को भेजेंगे।'), onDone: () => { onClose(); onGone() } })
  const known = cannot.find(([en]) => why === en)
  return (
    <Sheet open={open} onClose={onClose} title={t('Why not this one?', 'यह काम क्यों नहीं?')} sub={t('The supervisor gives it to someone else.', 'सुपरवाइज़र किसी और को देंगे।')}>
      <div className="space-y-4 pb-2">
        <Choice label={t('Reason', 'कारण')} value={known ? why : null} onChange={setWhy} options={cannot.map(([en, hi]) => ({ value: en, label: t(en, hi) }))} />
        <Input value={known ? '' : why} onChange={(e) => setWhy(e.target.value)} placeholder={t('Or write why', 'या कारण लिखें')} aria-label={t('Reason', 'कारण')} maxLength={200} autoComplete="off" />
        <Button size="xl" tone="stop" full disabled={why.trim().length < 3} busy={step.busy} onClick={() => void step.run('decline', { note: known ? `${known[0]}. ${known[1]}.` : why })}>
          {t('Hand it back', 'वापस करें')}
        </Button>
      </div>
    </Sheet>
  )
}
