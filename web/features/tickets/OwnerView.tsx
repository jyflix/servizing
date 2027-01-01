import { ArrowCounterClockwise, BellRinging, UsersThree } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { isOpen } from '@shared/tickets'
import { MINUTE } from '@shared/time'
import { useAct, useApi } from '@/lib/api'
import { now as clock } from '@/lib/clock'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { CodeWindows } from '@/ui/Keypad'
import { Section } from '@/ui/Surface'
import { useKeep } from './acts'
import { IsItFixed, NotFixed } from './Confirming'
import { Costs } from './Costs'
import { followWords, MeToo } from './Follow'
import { stopTimes, Track } from './Journey'
import { Later, useArrive } from './Later'
import { Outcome } from './Outcome'
import { Shown } from './Photos'
import { PromiseClock } from './PromiseClock'
import { Rated, Rating } from './Rating'
import { asWritten } from './jobWords'
import { Printed, Slip } from './Slip'
import { Composer, Story } from './Story'
import { crewWords, firstOf, inWords, onWhen, saysNow, type Detail } from './words'
import { categoryOf } from '@shared/catalog'

/**
 * A complaint as the person who raised it sees it: the slip they were given, where the work has got to, who to call, and what is
 * asked of them. Neighbours following a shared problem see the same page without the buttons that are not theirs.
 */
export function OwnerView({ ticket: x, here, early, fresh, onPrinted }: { ticket: Detail; here: string; early: boolean; fresh: boolean; onPrinted: () => void }) {
  const words = useWords()
  const { t } = words
  const wide = useWide()
  const [rate, setRate] = useParam('rate')
  const [notFixed, setNotFixed] = useParam('not-fixed')
  // Printing is decided once, when the page opens: the address forgets about it halfway through.
  const [printing] = useState(fresh)
  const [ready, setReady] = useState(!fresh)
  // The stamp lands when the complaint closes in front of you, whoever closed it. Coming back later it is simply there.
  const [was, setWas] = useState(x.status)
  const [landed, setLanded] = useState(false)
  // Closed a moment ago from another page: let this one arrive first, then bring the stamp down.
  const [wet, setWet] = useState(() => rate !== null && x.closedAt !== null && clock() - x.closedAt.getTime() < 2 * MINUTE)
  useEffect(() => {
    if (!wet) return
    const timer = setTimeout(() => { setWet(false); setLanded(true) }, 420)
    return () => clearTimeout(timer)
  }, [wet])
  if (was !== x.status) {
    setWas(x.status)
    setLanded(x.status === 'closed')
  }
  const [answer, setAnswer] = useState<'sent' | 'later' | null>(null)
  const asksStars = x.canRate && !answer && (rate !== null || landed)
  const open = isOpen(x.status)
  const crew = crewWords[categoryOf(x.category).skill]

  const slip = <Slip ticket={x} land={landed} unstamped={wet} to={ready ? here : undefined} />
  const main: ReactNode[] = [
    early && !open && <Later key="later" className="h-[26rem]" />,
    !early && x.status === 'resolved' && x.can.includes('close') && <IsItFixed key="fixed" ticket={x} onNotYet={() => setNotFixed('1')} />,
    asksStars && <Rating key="rate" ticket={x} onDone={(sent) => { setAnswer(sent ? 'sent' : 'later'); if (rate !== null) setRate(null) }} />,
    x.status === 'closed' && !early && x.rating !== null && <Rated key="rated" ticket={x} fresh={answer === 'sent'} />,
    x.status !== 'closed' && x.status !== 'cancelled' && (open || !early) && <Progress key="track" ticket={x} />,
    x.closeCode && x.assignee && <ClosingCode key="code" code={x.closeCode} who={firstOf(x.assignee.name)} />,
    x.status === 'closed' && !early && <Outcome key="outcome" ticket={x} />,
    x.canRate && !asksStars && answer !== 'sent' && x.status === 'closed' && (
      <Button key="ask" tone="line" full onClick={() => { setAnswer(null); setRate('1') }}>{x.assignee ? t(`Rate ${firstOf(x.assignee.name)}'s work`, `${firstOf(x.assignee.name)} के काम को रेट करें`) : t('Rate the work', 'काम को रेट करें')}</Button>
    ),
    (x.canFollow || x.following) && open && <Followers key="follow" ticket={x} />,
    x.status === 'closed' && x.can.includes('reopen') && x.reopenUntil && (
      <div key="again" className="text-center">
        <Button tone="slab" full icon={ArrowCounterClockwise} onClick={() => setNotFixed('1')}>{t('The problem is back', 'दिक्कत फिर आ गई')}</Button>
        <p className="mt-2 t-small text-ink-2">{t(`You can open it again until ${inWords(x.reopenUntil, words)}.`, `${inWords(x.reopenUntil, words)} तक दोबारा खोल सकते हैं।`)}</p>
      </div>
    ),
  ].filter(Boolean)

  const problem = (x.detail || x.photos.some((p) => p.stage !== 'after') || x.slotFrom) && (
    <Section title={x.you.owner ? t('What you told us', 'आपने क्या बताया') : t('The problem', 'दिक्कत')}>
      <div className="card space-y-3.5 p-4">
        {x.detail && <p className="whitespace-pre-line leading-snug [overflow-wrap:anywhere]">{asWritten(x.detail, t)}</p>}
        <Shown ticket={x} />
        {x.slotFrom && x.slotTo && <p className="t-label text-ink-2">{t(`Asked to come ${onWhen(x.slotFrom, words)} to ${words.time(x.slotTo)}`, `आने का समय: ${onWhen(x.slotFrom, words)} से ${words.time(x.slotTo)}`)}</p>}
      </div>
    </Section>
  )
  const side: ReactNode[] = early ? [<Later key="later" className="h-80" says />] : [
    problem && <div key="problem">{problem}</div>,
    <Costs key="costs" ticket={x} />,
    <Section key="story" title={t('What has happened', 'अब तक क्या हुआ')}>
      <div className="card p-4">
        <Story ticket={x} />
        <Composer ticket={x} />
      </div>
    </Section>,
  ].filter(Boolean)

  const head = printing ? <Printed say={t(`Complaint number ${x.number}. ${crew.en} will fix it by ${inWords(x.dueAt, words)}.`, `शिकायत नंबर ${x.number}। ${crew.hi} ${inWords(x.dueAt, words)} तक ठीक करेंगे।`)} onDone={() => { setReady(true); onPrinted() }}>{slip}</Printed> : slip
  const enter = useArrive({ printing, early })
  return (
    <div className={cx('grid gap-6', wide && 'grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] items-start')}>
      <div className="min-w-0 space-y-4">
        {head}
        {/* Things come and go here as the complaint moves on: what stays slides to its new place. */}
        <AnimatePresence initial={printing} mode="popLayout">
          {ready && main.map((node, i) => <motion.div key={(node as { key: string }).key} layout="position" exit={{ opacity: 0, transition: { duration: 0.1 } }} {...enter(i)}>{node}</motion.div>)}
        </AnimatePresence>
      </div>
      {ready && <div className="min-w-0 space-y-6">{side.map((node, i) => <motion.div key={(node as { key: string }).key} {...enter(i + 2)}>{node}</motion.div>)}</div>}
      <NotFixed ticket={x} open={notFixed !== null && x.can.includes('reopen')} onClose={() => setNotFixed(null)} />
    </div>
  )
}

/** Where it has got to, who has it, and how long they have left. */
function Progress({ ticket: x }: { ticket: Detail }) {
  const api = useApi()
  const words = useWords()
  const { t, time } = words
  const keep = useKeep()
  const remind = useAct(api.tickets.remind.mutationOptions(), { touch: ['tickets'], feel: 'yes', done: t('We have asked them', 'हमने उनसे पूछ लिया है'), always: keep })
  const now = useNow(60_000)
  // Nobody asks "when" a minute after raising it.
  const asks = isOpen(x.status) && x.you.owner && x.status !== 'in_progress' && now - x.clockFrom.getTime() > 15 * MINUTE
  const asked = x.status === 'resolved' && x.can.includes('close')
  return (
    <section className="card p-5" aria-label={t('Progress', 'काम कहां तक पहुंचा')}>
      {/* The question above already says that the work is done. */}
      <AnimatePresence initial={false}>
        <motion.h2 key={x.status + (x.assignee?.id ?? '')} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={asked ? 'sr-only' : 'mb-5 t-title [overflow-wrap:anywhere]'} aria-live="polite">
          {saysNow(x, t)}
        </motion.h2>
      </AnimatePresence>
      <div>
        <Track ticket={x} times={stopTimes(x)} />
      </div>
      <div className="mt-5 border-t border-line pt-4">
        <PromiseClock ticket={x} />
      </div>
      {(x.owner || asks) && isOpen(x.status) && (
        <div className={cx('mt-4 grid gap-2.5', x.owner && /^\d{10}$/.test(x.owner.phone) && asks ? 'grid-cols-2' : 'grid-cols-1')}>
          {x.owner && <CallButton full phone={x.owner.phone} name={x.owner.name} className="!min-h-12 !rounded-control" />}
          {asks && <Button tone="slab" icon={BellRinging} busy={remind.busy} disabled={!x.canRemind} onClick={() => void remind.run({ ticketId: x.id })}>{x.canRemind ? t('Ask when', 'कब आएंगे?') : t('Asked', 'पूछ लिया')}</Button>}
        </div>
      )}
      {asks && x.remindAgainAt && <p className="mt-2 text-center t-small text-ink-2">{t(`You can ask again after ${time(x.remindAgainAt)}`, `${time(x.remindAgainAt)} के बाद फिर पूछ सकते हैं`)}</p>}
    </section>
  )
}

/** The resident's signature, in four digits. */
function ClosingCode({ code, who }: { code: string; who: string }) {
  const { t } = useWords()
  return (
    <section className="card flex items-center gap-4 p-5" aria-label={t('Closing code', 'बंद करने का कोड')}>
      <div className="min-w-0 flex-1">
        <h2 className="t-heading">{t('Closing code', 'बंद करने का कोड')}</h2>
        <p className="mt-1 t-label text-ink-2">{t(`Read it out to ${who} only when the work is done.`, `काम पूरा होने पर ही ${who} को बताएं।`)}</p>
      </div>
      <span className="sr-only">{[...code].join(' ')}</span>
      <span aria-hidden><CodeWindows value={code} length={4} className="!gap-1.5 [&>span]:!h-12 [&>span]:!w-9 [&>span]:!text-[1.6rem]" /></span>
    </section>
  )
}

function Followers({ ticket: x }: { ticket: Detail }) {
  const { t } = useWords()
  return (
    <section className="card flex items-center gap-3.5 p-4">
      <UsersThree size={28} weight="duotone" className="shrink-0 text-ink-2" aria-hidden />
      <p className="min-w-0 flex-1 font-[600] leading-snug">{followWords(x.followers, t)}</p>
      {(x.canFollow || x.following) && <MeToo ticketId={x.id} following={x.following} followers={0} />}
    </section>
  )
}
