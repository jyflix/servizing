import { CheckCircle, Pause, ThumbsUp } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { placeHi } from '@shared/placeWords'
import { useBase } from '@/app/base'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { goto, useGo } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Tag } from '@/ui/Lamp'
import { Slide } from '@/ui/Moments'
import { Plate } from '@/ui/Plate'
import { useStep } from './acts'
import { priorityWords } from './face'
import { nextFor } from './NextStep'
import { TimeLeft } from './TimeLeft'
import { asWritten, jobTitle } from './jobWords'
import { holdWords, onWhen, type Job } from './words'

/** The door, as large as it can be read from: a flat's plate, or the name of a shared place. */
export function Door({ job: x, size = 'xl' }: { job: Pick<Job, 'unit' | 'place'>; size?: 'm' | 'l' | 'xl' }) {
  const { t } = useWords()
  if (x.unit) return <Plate label={x.unit} size={size} />
  return <span className={cx('block font-[780] leading-[1.1] [font-stretch:104%] [overflow-wrap:anywhere]', size === 'xl' ? 'text-[1.625rem]' : size === 'l' ? 'text-xl' : 'text-[1.0625rem]')}>{t(x.place, placeHi(x.place))}</span>
}

/** The job in hand. Everything needed for the next ten minutes is on it, and the next step can be taken without opening it. */
export function InHand({ job: x }: { job: Job }) {
  const words = useWords()
  const { t } = words
  const base = useBase()
  const go = useGo()
  const to = `${base}/complaints/${x.id}`
  const step = useStep(x.id)
  const next = nextFor(x, words)
  const urgent = x.priority === 'emergency'
  const pressing = urgent || x.priority === 'high'
  const { main, more } = jobTitle(x, t)
  return (
    <article className={cx('overflow-hidden rounded-card bg-card', urgent ? 'shadow-[inset_0_0_0_3px_var(--stop)]' : 'shadow-[inset_0_0_0_3px_var(--ink)]')}>
      <Link to={to} viewTransition onClick={() => goto('push')} className="block px-5 pb-3.5 pt-5 active:bg-slab/60">
        <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-3.5">
          <Door job={x} />
          <TimeLeft ticket={x} big className="pt-1" />
        </span>
        <span className="mt-4 block text-[1.5rem] font-[760] leading-[1.18] [overflow-wrap:anywhere]">{main}</span>
        {(more || pressing) && (
          <span className="mt-1 block text-[1.0625rem] font-[600] leading-snug [overflow-wrap:anywhere]">
            {pressing && <span className={cx('font-[720]', urgent ? 'text-stop-text' : 'text-bay-text')}>{t(priorityWords[x.priority].en, priorityWords[x.priority].hi)}</span>}
            {pressing && more && ', '}
            {more}
          </span>
        )}
        {x.detail && <span className="mt-1.5 line-clamp-2 text-[1.0625rem] leading-snug text-ink-2">{asWritten(x.detail, t)}</span>}
      </Link>
      {x.contact && (
        <div className="mx-5 flex items-center gap-3 border-t border-line pt-3">
          <p className="line-clamp-2 min-w-0 flex-1 text-[1.0625rem] font-[640] leading-snug [overflow-wrap:anywhere]">{x.contact.name || t('Someone at the flat', 'फ्लैट में कोई')}</p>
          <CallButton phone={x.contact.phone} name={x.contact.name || t('the flat', 'फ्लैट')} className="!size-14" />
        </div>
      )}
      <motion.div key={x.status} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring.base} className={cx('px-3.5 pb-3.5', x.contact ? 'pt-4' : 'pt-0.5')}>
        {x.status === 'on_hold' && <Held job={x} className="mb-3 px-1.5" />}
        {next ? (
          <Slide tone={next.tone} onDone={() => step.run(next.action)} done={t('Done', 'हो गया')}>{next.slide}</Slide>
        ) : (
          <Button size="xl" tone="go" full icon={CheckCircle} onClick={() => go(`${to}?finish=1`)}>{t('Work is done', 'काम पूरा हुआ')}</Button>
        )}
      </motion.div>
    </article>
  )
}

export function Held({ job: x, className }: { job: Pick<Job, 'holdReason' | 'holdUntil'>; className?: string }) {
  const words = useWords()
  const h = holdWords(x.holdReason)
  return (
    <span className={cx('flex items-center gap-1.5 t-label text-bay-text', className)}>
      <Pause size={15} weight="fill" className="shrink-0" aria-hidden />
      <span className="min-w-0">{words.t(h.en, h.hi)}{x.holdUntil && `, ${onWhen(x.holdUntil, words)}`}</span>
    </span>
  )
}

/** Just given to you. It stays at the top until you have said yes or opened it. */
export function Arrived({ job: x, onSeen }: { job: Job; onSeen: () => void }) {
  const { t } = useWords()
  const base = useBase()
  const go = useGo()
  const step = useStep(x.id, { always: onSeen })
  const urgent = x.priority === 'emergency'
  const { main, more } = jobTitle(x, t)
  return (
    <article className={cx('on-fill rounded-card p-4', urgent ? 'bg-stop text-white' : 'bg-enamel text-white')}>
      <button type="button" onClick={() => { onSeen(); go(`${base}/complaints/${x.id}`) }} className="block w-full text-left">
        <span className="flex items-center justify-between gap-3">
          <span className="font-[720]">{urgent ? t('Emergency, now', 'इमरजेंसी, अभी') : t('New job', 'नया काम')}</span>
          {x.unit && <span className="rounded-lg bg-white p-1"><Plate label={x.unit} size="m" className="block" /></span>}
        </span>
        <span className="mt-1.5 block text-[1.375rem] font-[760] leading-[1.2] [overflow-wrap:anywhere]">{main}</span>
        {more && <span className="mt-0.5 block font-[600] leading-snug opacity-90 [overflow-wrap:anywhere]">{more}</span>}
        {!x.unit && <span className="mt-1 block font-[600] opacity-90">{t(x.place, placeHi(x.place))}</span>}
      </button>
      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <button type="button" onClick={() => { onSeen(); go(`${base}/complaints/${x.id}`) }} className="min-h-14 rounded-2xl bg-white/18 font-[680] active:scale-[0.97]">{t('Look', 'देखें')}</button>
        <button type="button" disabled={step.busy} onClick={() => void step.run('accept')} className={cx('flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-white font-[720] active:scale-[0.97] disabled:opacity-70', urgent ? 'text-[#a92414]' : 'text-[#1d3ba8]')}><ThumbsUp size={22} weight="fill" aria-hidden />{t('I will do it', 'कर लेंगे')}</button>
      </div>
    </article>
  )
}

/** The jobs after this one. Large enough to find a flat at arm's length. */
export function JobRow({ job: x }: { job: Job }) {
  const { t } = useWords()
  const base = useBase()
  const held = x.status === 'on_hold'
  const { main, more } = jobTitle(x, t)
  return (
    <Link to={`${base}/complaints/${x.id}`} viewTransition onClick={() => goto('push')} className="flex min-h-[5rem] items-center gap-3.5 rounded-card bg-card px-4 py-3 shadow-[inset_0_0_0_1px_var(--line)] active:bg-slab">
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2.5"><Door job={x} size={x.unit ? 'm' : 'l'} />{x.status === 'assigned' && <NewTag />}</span>
        <span className="mt-1.5 block text-[1.0625rem] font-[660] leading-snug [overflow-wrap:anywhere]">{main}</span>
        {more && <span className="block t-label leading-snug text-ink-2 [overflow-wrap:anywhere]">{more}</span>}
        {held && <Held job={x} className="mt-1" />}
      </span>
      {!held && <TimeLeft ticket={x} />}
    </Link>
  )
}
const NewTag = (): ReactNode => {
  const { t } = useWords()
  return <Tag tone="enamel">{t('New', 'नया')}</Tag>
}
