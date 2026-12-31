import { CaretRight, PaperPlaneRight, UserSwitch } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState, type Dispatch, type SetStateAction } from 'react'
import { rupees } from '@shared/money'
import { cx } from '@/lib/cx'
import { useMedia, useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { DayStrip } from '@/ui/Calendar'
import { Chips, Field, Input, PhoneInput, Textarea } from '@/ui/Form'
import { ActionBar } from '@/ui/Page'
import { PhotoPicker } from '@/ui/Photo'
import type { Spot } from './DraftSlip'
import { promiseFor, sayPromise, slotOf, useRules, visitDays, windowHours, windowOpen, WINDOWS, type Slot, type WindowId } from './promise'
import type { Problem } from './raise'

export interface Visit {
  day: string
  window: WindowId
}
export interface Draft {
  photos: string[]
  words: string
  visit: Visit | null
  name: string
  phone: string
}
export const blankDraft: Draft = { photos: [], words: '', visit: null, name: '', phone: '' }
/** Whatever cannot wait is not asked when it would suit. */
export const canPickTime = (spot: Spot, p: Problem): boolean => Boolean(spot.unit) && (p.sub.priority === 'normal' || p.sub.priority === 'low')
export const slotFor = (d: Draft, now: number): Slot | null => (d.visit ? slotOf(d.visit.day, d.visit.window, now) : null)

/** Any time, or a day and a part of it. */
export function VisitTime({ value, onChange }: { value: Visit | null; onChange: (v: Visit | null) => void }) {
  const { t } = useWords()
  const now = useNow(60_000)
  const days = visitDays(now)
  const day = value?.day ?? days[0]!
  const openAt = (d: string) => WINDOWS.filter((w) => windowOpen(d, w, now))
  const pickDay = (d: string) => onChange({ day: d, window: openAt(d).some((w) => w.id === value?.window) ? value!.window : openAt(d)[0]!.id })
  return (
    <Field label={t('When should they come?', 'कब आएं?')}>
      <Chips label={t('When should they come?', 'कब आएं?')} value={value ? 'pick' : 'any'} onChange={(v) => (v === 'any' ? onChange(null) : pickDay(day))} options={[{ value: 'any', label: t('Any time', 'कभी भी') }, { value: 'pick', label: t('Choose a time', 'समय चुनें') }]} />
      <AnimatePresence initial={false}>
        {value && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.calm} className="-mx-4 overflow-hidden px-4">
            <div className="space-y-2.5 pt-3">
              <DayStrip days={days} value={day} onChange={pickDay} label={t('Day', 'दिन')} />
              <div role="radiogroup" aria-label={t('Time', 'समय')} className="grid grid-cols-3 gap-2">
                {WINDOWS.map((w) => {
                  const on = value.window === w.id
                  return (
                    <button key={w.id} type="button" role="radio" aria-checked={on} disabled={!windowOpen(day, w, now)} onClick={() => onChange({ day, window: w.id })} className={cx('min-h-14 rounded-control px-2 text-center leading-tight disabled:opacity-35', on ? 'bg-enamel-soft text-enamel-text shadow-[inset_0_0_0_2.5px_var(--enamel-text)]' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}>
                      <span className="block font-[640]">{t(w.en, w.hi)}</span>
                      <span className="block t-small text-ink-2">{t(windowHours(w), windowHours(w).replace(' to ', ' से '))}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Field>
  )
}

/** The promise, in words, before anything is sent: who comes, by when, and what it is likely to cost. */
export function PromiseWords({ spot, problem, draft }: { spot: Spot; problem: Problem; draft: Draft }) {
  const words = useWords()
  const { t } = words
  const now = useNow(60_000)
  const rules = useRules()
  const slot = canPickTime(spot, problem) ? slotFor(draft, now) : null
  const p = promiseFor(problem.category.id, problem.sub.priority, new Date(now), rules, slot)
  const labour = spot.unit ? problem.sub.labourPaise : undefined
  return (
    <p className="leading-snug" aria-live="polite">
      <span className="font-[680]">{sayPromise(p, slot, words)}</span>{' '}
      <span className="text-ink-2">{labour ? t(`Labour is usually ${rupees(labour)}, plus parts.`, `मज़दूरी आमतौर पर ${rupees(labour)}, पुर्ज़े अलग से।`) : spot.unit ? null : t('Your neighbours can follow it too.', 'पड़ोसी भी इसे फ़ॉलो कर सकते हैं।')}</span>
    </p>
  )
}

/** The last step. A photo saves a trip, and everything here but "anything else" can be left empty. */
export function Details({ spot, problem, draft, onDraft, busy, onSend, resident }: { spot: Spot; problem: Problem; draft: Draft; onDraft: Dispatch<SetStateAction<Draft>>; busy: boolean; onSend: () => void; resident: boolean }) {
  const { t } = useWords()
  const [other, setOther] = useState(Boolean(draft.name || draft.phone))
  // Always on top of the newest draft: a photo may finish uploading while somebody is typing.
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => onDraft((d) => ({ ...d, [k]: v }))
  const mustSay = problem.sub.id === 'other'
  const ready = !mustSay || draft.words.trim().length > 3
  // The promise stays in sight with the button, but on a short phone the two of them would cover half the form.
  const short = useMedia('(max-height: 780px)')
  const promise = <div className="mb-3 rounded-card bg-card p-4 shadow-[inset_0_0_0_1px_var(--line)]"><PromiseWords spot={spot} problem={problem} draft={draft} /></div>
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (ready) onSend() }}>
      <PhotoPicker ids={draft.photos} onChange={(photos) => set('photos', photos)} kind="ticket" max={4} prompt={t('Add a photo', 'फ़ोटो जोड़ें')} />
      <Field label={mustSay ? t('What is the problem?', 'क्या दिक्कत है?') : t('A few words', 'कुछ शब्द')} optional={!mustSay}>
        <Textarea value={draft.words} onChange={(e) => set('words', e.target.value)} maxLength={1000} autoFocus={mustSay} placeholder={spot.unit ? t('It is the tap in the guest bathroom', 'गेस्ट बाथरूम वाला नल है') : t('Near the ramp, on the left', 'रैंप के पास, बाईं ओर')} />
      </Field>
      {canPickTime(spot, problem) && <VisitTime value={draft.visit} onChange={(v) => set('visit', v)} />}
      {resident && spot.unit && (other ? (
        <div className="grid gap-3 min-[480px]:grid-cols-2">
          <Field label={t('Who will be at home?', 'घर पर कौन होगा?')}><Input value={draft.name} onChange={(e) => set('name', e.target.value)} maxLength={80} autoComplete="off" autoFocus /></Field>
          <Field label={t('Their mobile', 'उनका मोबाइल')}><PhoneInput value={draft.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="off" /></Field>
        </div>
      ) : (
        <button type="button" onClick={() => setOther(true)} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-1 text-left font-[600] text-ink-2">
          <UserSwitch size={22} weight="duotone" className="shrink-0" aria-hidden />
          <span className="flex-1">{t('Someone else will be at home', 'घर पर कोई और होगा')}</span>
          <CaretRight size={16} weight="bold" aria-hidden />
        </button>
      ))}
      {short && promise}
      <ActionBar className={short ? '!mt-0' : '!mt-4'}>
        {!short && promise}
        <Button type="submit" size="xl" full icon={PaperPlaneRight} busy={busy} disabled={!ready}>{ready ? t('Send', 'भेजें') : t('Say what it is first', 'पहले बताएं क्या है')}</Button>
      </ActionBar>
    </form>
  )
}
