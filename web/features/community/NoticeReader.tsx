import { Archive, Check, CheckCircle, Megaphone, X } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { fade, spring } from '@/motion/tokens'
import { Button, ButtonLink, Spinner } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Stepper } from '@/ui/Form'
import { ActionBar } from '@/ui/Page'
import { NoticePaper } from './NoticePaper'
import { useNotice } from './useNotice'
import { onDay, onDayHi, useHere } from './words'

type Full = Out['community']['notice']

export const PaperSkeleton = () => (
  <div className="card space-y-4 p-6">
    <div className="flex items-center gap-3 border-b border-line pb-4"><Skeleton className="size-9" /><Skeleton className="h-4 w-40" /></div>
    <Skeleton className="h-3.5 w-28" />
    <Skeleton className="h-8 w-4/5" />
    {[100, 96, 88, 60].map((w) => <span key={w} className="block" style={{ width: `${w}%` }}><Skeleton className="h-4" /></span>)}
  </div>
)

/** One notice, read. Opening it is what marks it as read; confirming and answering happen right under the words. */
export function NoticeReader({ id, bar = true }: { id: string; bar?: boolean }) {
  const api = useApi()
  const { t } = useWords()
  const here = useHere()
  const q = useNotice(id)
  const read = useAct(api.community.readNotice.mutationOptions(), { touch: ['community'], quiet: true, feel: 'none' })
  const told = useRef('')
  const fresh = q.data?.id === id && !q.isPlaceholderData && q.data.mine && !q.data.readAt
  useEffect(() => {
    if (!fresh || told.current === id) return
    told.current = id
    void read.run({ noticeId: id })
  }, [fresh, id]) // eslint-disable-line react/exhaustive-deps

  if (q.isError && (q.error.data as { code?: string } | null)?.code === 'NOT_FOUND')
    return (
      <Empty icon={Megaphone} title={t('This notice has been taken down', 'यह सूचना हटा दी गई है')} action={<ButtonLink tone="slab" to={`${here}/notices`}>{t('See the notice board', 'सूचना पट्ट देखें')}</ButtonLink>}>
        {t('It may have been corrected and put up again.', 'हो सकता है इसे सुधार कर फिर लगाया गया हो।')}
      </Empty>
    )
  return <Await query={q} skeleton={<PaperSkeleton />}>{(n) => <Body key={n.id} notice={n} bar={bar} />}</Await>
}

function Body({ notice: n, bar }: { notice: Full; bar: boolean }) {
  const api = useApi()
  const { t, day } = useWords()
  const ack = useAct(api.community.ackNotice.mutationOptions(), { touch: ['community'], feel: 'yes' })
  const confirm = n.mine && n.needsAck && !n.ackAt
  const button = (
    <Button size="l" full icon={Check} busy={ack.busy} onClick={() => void ack.run({ noticeId: n.id })}>
      {t('I have read this', 'मैंने पढ़ लिया')}
    </Button>
  )
  return (
    <div className="space-y-3">
      {n.expired && (
        <p className="flex items-center gap-2.5 rounded-2xl bg-slab px-4 py-3 text-ink-2 t-label"><Archive size={19} weight="duotone" className="shrink-0" aria-hidden />{t(`This one is over. It came off the board ${onDay(day(n.expiresAt!))}.`, `यह पुरानी सूचना है। ${onDayHi(day(n.expiresAt!))} बोर्ड से हटी।`)}</p>
      )}
      <NoticePaper notice={n}>{n.asksRsvp && n.mine && <Rsvp notice={n} />}</NoticePaper>
      {/* One leaves before the other comes, so the line about it does not start under the button and jump up. */}
      <AnimatePresence initial={false} mode="wait">
        {confirm ? (
          bar ? (
            <ActionBar key="bar"><motion.div exit={{ opacity: 0, y: 20 }} transition={fade}>{button}</motion.div></ActionBar>
          ) : (
            <motion.div key="button" exit={{ opacity: 0 }} transition={fade}>{button}</motion.div>
          )
        ) : (
          n.needsAck && n.ackAt && (
            <motion.p key="said" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade} className="px-1 text-center text-ink-3 t-small" role="status">
              {t(`You confirmed this ${onDay(day(n.ackAt))}. The office can see it.`, `आपने ${onDayHi(day(n.ackAt))} पुष्टि की। ऑफिस को दिख रहा है।`)}
            </motion.p>
          )
        )}
      </AnimatePresence>
    </div>
  )
}

/** Coming or not, and how many of you. Saved as you tap, and open to change until it starts. */
function Rsvp({ notice: n }: { notice: Full }) {
  const api = useApi()
  const { t } = useWords()
  const save = useAct(api.community.rsvp.mutationOptions(), { touch: ['community'], feel: 'light' })
  const theirs = { said: n.myAnswer, people: n.myPeople ?? 1 }
  /** What the office has, and what is on the screen: the same but for the moment between a tap and its answer. */
  const [kept, setKept] = useState(theirs)
  const [{ said, people }, show] = useState(theirs)
  const saved = said === kept.said && (said !== 'yes' || people === kept.people)
  const box = useRef<HTMLElement>(null)
  const tapped = useRef(false)
  /** A head count that is waiting for the taps to stop before it is sent. */
  const due = useRef<{ timer: ReturnType<typeof setTimeout>; send: () => void } | null>(null)
  // Whoever leaves within that moment still gets counted right.
  useEffect(() => () => {
    if (!due.current) return
    clearTimeout(due.current.timer)
    due.current.send()
  }, [])
  // Another phone of the same person may have answered.
  useEffect(() => {
    setKept(theirs)
    if (!save.busy && !due.current) show(theirs)
  }, [n.myAnswer, n.myPeople]) // eslint-disable-line react/exhaustive-deps

  const answer = async (a: 'yes' | 'no', count = people) => {
    tapped.current = true
    show({ said: a, people: count })
    const ok = await save.run({ noticeId: n.id, answer: a, people: a === 'yes' ? count : undefined })
    if (ok) setKept({ said: a, people: count })
    else show(kept)
  }
  const count = (k: number) => {
    show({ said, people: k })
    if (due.current) clearTimeout(due.current.timer)
    const send = () => {
      due.current = null
      void answer('yes', k)
    }
    due.current = { timer: setTimeout(send, 650), send }
  }
  if (!n.canAnswer)
    return (
      <p className="mt-6 border-t border-line pt-5 text-ink-2 t-label">
        {n.myAnswer === 'yes' ? t(`You said yes for ${n.myPeople}. Answers are closed now.`, `आपने ${n.myPeople} लोगों के लिए हां कहा था। अब जवाब बंद हैं।`) : t('Answers are closed now.', 'अब जवाब बंद हैं।')}
      </p>
    )
  const choice = (a: 'yes' | 'no', words: ReactNode) => {
    const on = said === a
    const yes = a === 'yes'
    return (
      <button type="button" role="radio" aria-checked={on} disabled={save.busy && !on} onClick={() => void answer(a)} className={cx('flex min-h-14 items-center justify-center gap-2 rounded-2xl px-3 font-[660] transition-[transform,background-color,color] duration-100 active:scale-[0.98]', on ? (yes ? 'bg-go text-white enamelled' : 'bg-ink text-paper') : 'bg-slab hover:bg-slab-2')}>
        {on && (yes ? <Check size={20} weight="bold" aria-hidden /> : <X size={20} weight="bold" aria-hidden />)}
        <span className="pt-[0.08em]">{words}</span>
      </button>
    )
  }
  return (
    <section ref={box} className="mt-6 scroll-mb-[calc(var(--tabbar)+1rem)] border-t border-line pt-5" aria-label={t('Are you coming?', 'क्या आप आ रहे हैं?')}>
      <h3 className="t-heading">{t('Are you coming?', 'क्या आप आ रहे हैं?')}</h3>
      <div role="radiogroup" aria-label={t('Your answer', 'आपका जवाब')} className="mt-3 grid grid-cols-2 gap-2.5">
        {choice('yes', t('Coming', 'आ रहे हैं'))}
        {choice('no', t('Not coming', 'नहीं आ पाएंगे'))}
      </div>
      <AnimatePresence initial={false}>
        {said === 'yes' && (
          // This opens at the foot of the page, where the tabs would cover it.
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.calm} onAnimationComplete={() => tapped.current && box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-4">
              <span className="whitespace-nowrap font-[600]">{t('How many of you?', 'कितने लोग?')}</span>
              <Stepper value={people} onChange={count} min={1} max={20} label={t('People coming', 'आने वाले लोग')} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <p className="mt-3 flex min-h-5 items-center gap-1.5 text-ink-3 t-small" role="status">
        {said && !saved ? <><Spinner size={14} />{t('Saving', 'सेव हो रहा है')}</> : said ? <><CheckCircle size={16} weight="fill" className="text-go-text" aria-hidden />{t('Saved. You can change it until it starts.', 'सेव हो गया। शुरू होने तक बदल सकते हैं।')}</> : t('Your answer helps the office plan seats and food.', 'आपके जवाब से ऑफिस को इंतज़ाम करने में मदद मिलती है।')}
      </p>
    </section>
  )
}
