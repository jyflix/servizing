import { CheckCircle, Hourglass, Nut, Pause, ThumbsUp, X } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import type { HoldReason } from '@shared/catalog'
import { placeHi } from '@shared/placeWords'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Slide } from '@/ui/Moments'
import { useStep } from './acts'
import { Finish } from './Finish'
import { DeclineSheet, HoldSheet } from './HoldSheet'
import { holdWords, onWhen, type Detail } from './words'

type Words = ReturnType<typeof useWords>
interface Next {
  say: string
  slide: string
  action: 'travel' | 'start' | 'resume'
  tone: 'enamel' | 'go'
}
/** The one thing to do now, in the words of the person doing it. Going and starting take a slide, so a pocket cannot do them. */
export function nextFor(x: Pick<Detail, 'status' | 'unit' | 'place'>, { t }: Pick<Words, 't'>): Next | null {
  const where = x.unit ?? t(x.place, placeHi(x.place))
  if (x.status === 'assigned' || x.status === 'accepted') return { say: t(`Go to ${where}`, `${where} जाएं`), slide: t('Slide when you set off', 'निकलते समय खिसकाएं'), action: 'travel', tone: 'enamel' }
  if (x.status === 'on_the_way') return { say: t(`Reached ${where}?`, `${where} पहुंच गए?`), slide: t('Slide to start work', 'खिसकाकर काम शुरू करें'), action: 'start', tone: 'go' }
  if (x.status === 'on_hold') return { say: t('Ready to carry on?', 'फिर शुरू करें?'), slide: t('Slide to start again', 'खिसकाकर फिर शुरू करें'), action: 'resume', tone: 'go' }
  return null
}

/**
 * The biggest thing on the crew's screen, under the thumb: one next step, and the few ways out of it. Everything else on the
 * page can wait until this has been read.
 */
export function NextStep({ ticket: x, onParts, onLeave, docked = true }: { ticket: Detail; onParts: () => void; onLeave: () => void; docked?: boolean }) {
  const words = useWords()
  const { t, time } = words
  const step = useStep(x.id)
  const [hold, setHold] = useState<{ first?: HoldReason } | null>(null)
  const [decline, setDecline] = useState(false)
  // In the address, so that the button on the list of jobs can open it here.
  const [finish, setFinish] = useParam('finish')
  const next = nextFor(x, words)
  const can = (a: (typeof x.can)[number]) => x.can.includes(a)

  const ways: ReactNode[] = [
    x.status === 'assigned' && can('accept') && <Way key="accept" icon={ThumbsUp} busy={step.busy} onClick={() => void step.run('accept')}>{t('I will do it', 'कर लेंगे')}</Way>,
    x.status === 'on_the_way' && can('hold') && <Way key="nobody" icon={Hourglass} onClick={() => setHold({ first: 'resident' })}>{t('Nobody at home', 'घर पर कोई नहीं')}</Way>,
    x.canAddParts && <Way key="parts" icon={Nut} onClick={onParts}>{t('Add a part', 'पुर्ज़ा जोड़ें')}</Way>,
    (x.status === 'accepted' || x.status === 'in_progress') && can('hold') && <Way key="hold" icon={Pause} onClick={() => setHold({})}>{t('Put on hold', 'रोकें')}</Way>,
    can('decline') && <Way key="decline" icon={X} onClick={() => setDecline(true)}>{t('I cannot', 'नहीं कर सकते')}</Way>,
  ].filter(Boolean)

  const since = x.events.findLast((e) => e.kind === 'started' || e.kind === 'resumed')?.createdAt ?? x.startedAt
  const say = x.status === 'in_progress' ? (since ? t(`Working since ${time(since)}`, `${time(since)} से काम चालू`) : x.events.length ? t('Work is going on', 'काम चल रहा है') : '\u00a0') : next?.say
  const body = (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={x.status} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={spring.base}>
        {x.status === 'on_hold' && <p className="mb-1 flex items-center gap-2 t-label text-bay-text"><Pause size={16} weight="fill" aria-hidden />{t(holdWords(x.holdReason).en, holdWords(x.holdReason).hi)}{x.holdUntil && `, ${onWhen(x.holdUntil, words)}`}</p>}
        <p className="mb-3 text-[1.625rem] font-[780] leading-[1.1] [font-stretch:108%] [overflow-wrap:anywhere]">{say}</p>
        {next && can(next.action) ? (
          <Slide tone={next.tone} onDone={() => step.run(next.action)} done={t('Done', 'हो गया')}>{next.slide}</Slide>
        ) : x.status === 'in_progress' && can('resolve') ? (
          <Button tone="go" size="xl" full icon={CheckCircle} onClick={() => setFinish('1')}>{t('Work is done', 'काम पूरा हुआ')}</Button>
        ) : null}
        {ways.length > 0 && <div className={cx('mt-2.5 grid gap-2', ways.length === 1 ? 'grid-cols-1' : ways.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>{ways}</div>}
      </motion.div>
    </AnimatePresence>
  )
  const waiting = x.status === 'resolved' && (
    <p className="flex items-start gap-3 font-[620] leading-snug">
      <CheckCircle size={26} weight="fill" className="shrink-0 text-go-text" aria-hidden />
      {x.unitId ? t('Done. The resident will confirm it in their app.', 'पूरा हुआ। निवासी अपने ऐप में पुष्टि करेंगे।') : t('Done. The office will check it.', 'पूरा हुआ। ऑफिस जांच करेगा।')}
      {x.closesItselfAt && ` ${t(`It closes by itself ${onWhen(x.closesItselfAt, words)}.`, `${onWhen(x.closesItselfAt, words)} को अपने आप बंद होगा।`)}`}
    </p>
  )
  const shows = next || x.status === 'in_progress' || waiting
  return (
    <>
      {shows && (
        <section data-action-bar={docked ? 'tall' : undefined} aria-label={t('Next step', 'अगला कदम')} className={cx(docked ? 'sticky bottom-[var(--tabbar)] z-10 -mx-4 rounded-t-[1.75rem] bg-card px-5 pb-4 pt-5 shadow-[0_-10px_30px_-12px_rgb(0_0_0/0.28),inset_0_1px_0_var(--line)] min-[900px]:static min-[900px]:mx-0 min-[900px]:rounded-card min-[900px]:shadow-[inset_0_0_0_1px_var(--line)]' : 'card p-5')}>
          {waiting || body}
        </section>
      )}
      <HoldSheet ticket={x} open={hold !== null} first={hold?.first} onClose={() => setHold(null)} />
      <DeclineSheet ticket={x} open={decline} onClose={() => setDecline(false)} onGone={onLeave} />
      <Finish ticket={x} open={finish !== null} onClose={() => setFinish(null)} onNext={onLeave} />
    </>
  )
}

function Way({ icon: I, children, onClick, busy }: { icon: typeof Pause; children: ReactNode; onClick: () => void; busy?: boolean }) {
  return (
    <button type="button" disabled={busy} onClick={onClick} className="flex min-h-14 flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-2xl bg-slab px-2 py-1.5 text-center font-[640] leading-tight transition-transform duration-100 active:scale-95 disabled:opacity-50">
      <I size={20} weight="bold" className="shrink-0" aria-hidden />
      <span>{children}</span>
    </button>
  )
}
