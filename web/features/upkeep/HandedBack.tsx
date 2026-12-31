import { ArrowUUpLeft, HandPalm, SkipForward, UserSwitch } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Skill } from '@shared/catalog'
import { BACK_REASONS } from '@shared/upkeep'
import { useMe, useSociety } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Choice, Input } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { useHandIn } from './answers'
import { SkipSheet } from './SkipSheet'
import { WhoPicker } from './WhoPicker'
import { first, nameOf, useUpkeepWords, whereOf, type Order, type Work } from './words'

/** For somebody who stands before a locked door. The check stays open, and whoever runs the place hears why and decides. */
export function HandBackSheet({ work, onClose, onDone }: { work: Order | null; onClose: () => void; onDone: () => void }) {
  const words = useUpkeepWords()
  const { t } = words
  const [kept, setKept] = useState(work)
  if (work && work !== kept) setKept(work)
  return (
    <Sheet open={Boolean(work)} onClose={onClose} title={t('Why can it not be done?', 'क्यों नहीं हो पाएगी?')} sub={kept ? t(`${nameOf(kept, words)}. Your supervisor hears of it at once and decides what happens.`, `${nameOf(kept, words)}। सुपरवाइज़र को तुरंत खबर मिलेगी, आगे वे तय करेंगे।`) : undefined}>
      {kept && <Why key={kept.id} order={kept} onClose={onClose} onDone={onDone} />}
    </Sheet>
  )
}

function Why({ order: w, onClose, onDone }: { order: Order; onClose: () => void; onDone: () => void }) {
  const words = useUpkeepWords()
  const { t, lang } = words
  const handIn = useHandIn()
  const { helpdesk } = useSociety()
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const known = BACK_REASONS.some(([en]) => en === why)
  const ready = why.trim().length > 2
  const send = async () => {
    if (busy || !ready) return
    setBusy(true)
    const out = await handIn(w.id, { name: nameOf(w, words), place: whereOf(w, words), back: why.trim() })
    setBusy(false)
    onClose()
    // Without a signal the page itself says that it is kept, and what happens next.
    if (out === 'kept') return
    if (out !== 'in') return toast(out.no, { tone: 'bad' })
    haptic('light')
    toast(t('Handed back. Your supervisor has been told.', 'वापस कर दी। सुपरवाइज़र को खबर मिल गई।'), { tone: 'good' })
    onDone()
  }
  return (
    <form className="space-y-4 pb-2" onSubmit={(e) => { e.preventDefault(); void send() }}>
      <Choice label={t('Reason', 'कारण')} value={known ? why : null} onChange={setWhy} options={BACK_REASONS.map(([en, hi]) => ({ value: en, label: t(en, hi) }))} />
      <Input value={known ? '' : why} onChange={(e) => setWhy(e.target.value)} maxLength={200} lang={lang} autoComplete="off" placeholder={t('Or write why', 'या कारण लिखें')} aria-label={t('Reason', 'कारण')} />
      <Button type="submit" size="xl" full tone="bay" icon={HandPalm} busy={busy} disabled={!ready}>{t('Hand it back', 'वापस करें')}</Button>
      <CallButton phone={helpdesk.phone} name={t('the office', 'ऑफिस')} full className="!min-h-14" />
    </form>
  )
}

/** It is wanted after all: from the crew as before, or from one person. */
export function usePutBack(onDone?: () => void) {
  const api = useApi()
  const { t } = useUpkeepWords()
  return useAct(api.assets.putBack.mutationOptions(), {
    touch: ['assets', 'society'],
    feel: 'yes',
    done: (now, asked) => (asked.assigneeId && now.assignee ? t(`Given to ${first(now.assignee)}`, `${first(now.assignee)} को दे दी`) : t('Back on the list for today', 'आज की सूची में वापस रख दी')),
    onDone,
  })
}

/** Somebody else for this once. Who does the ones after it is for the plan to say. */
export function GiveOnceSheet({ work, onClose }: { work: Work | Order | null; onClose: () => void }) {
  const words = useUpkeepWords()
  const { t } = words
  const [kept, setKept] = useState(work)
  if (work && work !== kept) setKept(work)
  return (
    <Sheet open={Boolean(work)} onClose={onClose} title={t('Who does it?', 'कौन करेगा?')} sub={kept ? t(`${nameOf(kept, words)}, only this time. The plan stays as it is.`, `${nameOf(kept, words)}, सिर्फ़ इस बार। प्लान वैसा ही रहेगा।`) : undefined}>
      {kept && <GiveOnce key={kept.id} work={kept} onDone={onClose} />}
    </Sheet>
  )
}
function GiveOnce({ work: w, onDone }: { work: Work | Order; onDone: () => void }) {
  const { t } = useUpkeepWords()
  const [who, setWho] = useState<string | null>(w.assigneeId)
  const put = usePutBack(onDone)
  return (
    <div className="space-y-4 pb-2">
      <WhoPicker skill={(w.skill ?? 'multi_skill') as Skill} value={who} onChange={setWho} />
      <Button size="l" full busy={put.busy} onClick={() => void put.run({ workId: w.id, assigneeId: who })}>{t('Give it', 'दें')}</Button>
    </div>
  )
}

/**
 * Somebody could not do this check. The reason is the first thing on its page, and whoever runs the place answers it right there:
 * somebody else, the same people again, or not this time.
 */
export function HandedBack({ order: w, className }: { order: Order; className?: string }) {
  const { t, say, on, time } = useUpkeepWords()
  const me = useMe()
  const [give, setGive] = useState(false)
  const [skip, setSkip] = useState(false)
  const put = usePutBack()
  const { back } = w
  if (!back) return null
  const runs = me.can('asset.manage')
  const when = `${on(back.at)}, ${time(back.at)}`
  return (
    <section className={cx('rounded-card bg-bay-soft p-4 text-bay-text', className)}>
      <div className="flex items-start gap-3.5">
        <HandPalm size={34} weight="fill" className="mt-0.5 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="text-[1.375rem] font-[760] leading-[1.18] [overflow-wrap:anywhere]">{say(back.reason)}</h3>
          <p className="mt-1 font-[560]">{back.mine ? t(`You handed this back ${when}.`, `आपने इसे वापस किया: ${when}।`) : t(`${back.by ? first(back.by) : 'Somebody'} could not do it, ${when}.`, `${back.by ? first(back.by) : 'कोई'} यह नहीं कर पाए, ${when}।`)} {!runs && t('The supervisor decides what happens now.', 'अब सुपरवाइज़र तय करेंगे।')}</p>
        </div>
      </div>
      {runs && (
        <div className="mt-4 grid gap-2.5 min-[520px]:grid-cols-3">
          <Button icon={UserSwitch} onClick={() => setGive(true)}>{t('Give it to someone', 'किसी और को दें')}</Button>
          <Button tone="line" icon={ArrowUUpLeft} busy={put.busy} onClick={() => void put.run({ workId: w.id })}>{t('Back for today', 'आज ही रखें')}</Button>
          <Button tone="line" icon={SkipForward} onClick={() => setSkip(true)}>{t('Leave it out', 'इस बार छोड़ें')}</Button>
        </div>
      )}
      {runs && <GiveOnceSheet work={give ? w : null} onClose={() => setGive(false)} />}
      {runs && <SkipSheet work={skip ? w : null} onClose={() => setSkip(false)} />}
    </section>
  )
}

/** The same in one line, for lists. */
export function BackLine({ reason, className }: { reason: string; className?: string }) {
  const { say } = useUpkeepWords()
  return (
    <span className={cx('flex items-start gap-1.5 font-[660] leading-snug text-bay-text', className)}>
      <HandPalm size={18} weight="fill" className="mt-[0.1em] shrink-0" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">{say(reason)}</span>
    </span>
  )
}
