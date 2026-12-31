import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'
import { shiftSpan } from '@shared/duty'
import { MINUTE } from '@shared/time'
import { useMe, useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { placeHi } from '@/features/gate/placeWords'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { spring } from '@/motion/tokens'
import { Await, Skeleton } from '@/ui/Feedback'
import { Section } from '@/ui/Surface'
import { MyLeave, reasonIn } from './AskLeave'
import { MonthBook, WeekStrip } from './Days'
import { DutyControl, shiftMissed } from './DutyControl'
import { DutySky, type Phase } from './DutySky'
import { startsAt, useDays } from './words'

type MyDay = Out['team']['myDay']

/** Opened twice a day by somebody in a hurry: where am I meant to be, and one tap to start or to stop. */
export function MyDuty() {
  const api = useApi()
  const wide = useWide()
  const q = useQuery(api.team.myDay.queryOptions(undefined, { staleTime: 0, refetchInterval: 5 * MINUTE }))
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Await query={q} skeleton={<Waiting wide={wide} />}>{(d) => <Day day={d} wide={wide} />}</Await>
    </div>
  )
}

function Day({ day: d, wide }: { day: MyDay; wide: boolean }) {
  const now = useNow(15_000)
  const { t } = useDays()
  const next = <NextShift day={d} />
  const week = (
    <Section title={t('This week', 'यह हफ़्ता')}>
      <WeekStrip week={d.week} today={d.today.day}>{next}</WeekStrip>
    </Section>
  )
  const month = <Section title={t('This month', 'यह महीना')}><MonthBook month={d.month} /></Section>
  if (wide)
    return (
      <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-start gap-6 px-6 pt-5">
        <div className="space-y-6">
          <div className="space-y-4"><Hero day={d} now={now} wide /><DutyControl day={d} now={now} /></div>
          {week}
        </div>
        <div className="space-y-6">{month}<MyLeave leaves={d.leaves} /></div>
      </div>
    )
  return (
    <>
      <Hero day={d} now={now} />
      <div className="space-y-7 px-4 pb-8 pt-4 md:px-6"><DutyControl day={d} now={now} />{week}{month}<MyLeave leaves={d.leaves} /></div>
    </>
  )
}

/** The sky, with what matters written inside its arc. */
function Hero({ day: d, now, wide }: { day: MyDay; now: number; wide?: boolean }) {
  const me = useMe()
  const society = useSociety()
  const { t, lang, date, day, time, shiftLong, length } = useDays()
  const { today } = d
  const { from, to } = d.hours ?? shiftSpan(today.day, me.active.shift)
  const [start, stop] = [from.getTime(), to.getTime()]
  // A duty nobody ended is still running, however long ago the shift was over.
  const on = !today.outAt && (Boolean(today.inAt) || today.state === 'on_duty')
  const free = today.state === 'week_off' || today.state === 'leave'
  const missed = shiftMissed(d, now)
  const phase: Phase = on ? 'on' : today.outAt || today.state === 'finished' || missed ? 'after' : free ? 'none' : 'before'
  const working = today.shift !== 'OFF' && !free
  const next = nextShift(d)
  const leave = d.leaves.find((l) => l.status === 'approved' && l.fromDay <= today.day && today.day <= l.toDay)

  const say = (): { key: string; label?: ReactNode; big: ReactNode; sub?: ReactNode } => {
    if (on && today.inAt) {
      const since = t(`On duty since ${time(today.inAt)}`, `${time(today.inAt)} से ड्यूटी पर`)
      if (now < start) return { key: 'early', label: since, big: length(start - now), sub: t('until your shift begins', 'में शिफ्ट शुरू होगी') }
      if (now < stop) return { key: 'left', label: since, big: length(Math.max(MINUTE, stop - now)), sub: t('to go', 'बाकी') }
      return { key: 'over', label: since, big: length(now - today.inAt.getTime()), sub: t('Your shift is over', 'आपकी शिफ्ट पूरी हुई') }
    }
    if (on) return { key: 'marked', big: t('On duty', 'ड्यूटी पर'), sub: today.markedBy ? t(`${today.markedBy} has marked you present`, `${today.markedBy} ने हाज़िरी लगा दी है`) : undefined }
    if (missed && today.state !== 'absent') return { key: 'missed', label: t('Your shift ended at', 'शिफ्ट खत्म हुई'), big: time(stop), sub: t('Today is not written down yet', 'आज का दिन अभी दर्ज नहीं है') }
    if (phase === 'after' && !missed) return { key: 'done', label: t('Done for today', 'आज की ड्यूटी पूरी'), big: today.minutes ? length(today.minutes * MINUTE) : t('Well done', 'शाबाश'), sub: today.inAt && today.outAt ? t(`${time(today.inAt)} to ${time(today.outAt)}`, `${time(today.inAt)} से ${time(today.outAt)}`) : undefined }
    if (today.state === 'leave') return { key: 'leave', label: t('Until', 'इस दिन तक'), big: !leave || leave.toDay === today.day ? t('Tonight', 'आज रात') : date(leave.toDay), sub: leave && reasonIn(leave.reason, lang) }
    if (today.state === 'week_off') return next ? { key: 'off', label: t('You are back', 'अगली ड्यूटी'), big: day(next.day), sub: `${startsAt(next.shift === 'OFF' ? me.active.shift : next.shift)}${next.post && `, ${t(next.post, placeHi(next.post))}`}` } : { key: 'off', big: t('Rest well', 'आराम करें') }
    if (today.state === 'absent') return { key: 'absent', label: today.markedBy ? t(`Marked by ${today.markedBy}`, `${today.markedBy} ने लिखा`) : undefined, big: t('Absent today', 'आज गैरहाज़िर'), sub: missed ? undefined : t('If you are here, start your duty', 'आप यहां हैं तो ड्यूटी शुरू करें') }
    const soon = start - now
    return { key: 'wait', label: soon <= 0 ? t('Your shift began at', 'शिफ्ट शुरू हुई') : soon < 4 * 60 * MINUTE ? t(`Your shift begins in ${length(soon)}`, `${length(soon)} में शिफ्ट`) : t('Your shift begins at', 'शिफ्ट शुरू होगी'), big: time(start) }
  }
  const s = say()
  const title = today.state === 'leave' ? t('On leave', 'छुट्टी पर') : today.state === 'week_off' ? t('Day off', 'छुट्टी का दिन') : shiftLong(today.shift)
  return (
    <DutySky
      phase={phase}
      from={start}
      to={stop}
      now={now}
      seed={society.name}
      place={working ? t(today.post, placeHi(today.post)) : ''}
      ends={working ? [time(from), time(to)] : ['', '']}
      className={wide ? 'h-[21rem] rounded-card' : 'h-[calc(19.5rem+var(--safe-top))]'}
      top={
        <div className={cx('absolute inset-x-0 top-0 flex items-start justify-between gap-3', wide ? 'p-5' : 'p-4 pt-[calc(0.875rem+var(--safe-top))] [&_button]:text-current')}>
          <div className="min-w-0 pl-1">
            <p className="t-label opacity-80">{date(today.day)}</p>
            <h1 className="t-title">{title}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-1.5"><TopActions /></div>
        </div>
      }
    >
      <div aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={s.key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={spring.calm}>
            {s.label && <p className="t-label opacity-85 [text-wrap:balance]">{s.label}</p>}
            <p className="mt-1 text-[clamp(1.9rem,9.4vw,2.6rem)] t-figure">{s.big}</p>
            {s.sub && <p className="mt-1.5 t-label opacity-85 [text-wrap:balance]">{s.sub}</p>}
          </motion.div>
        </AnimatePresence>
      </div>
    </DutySky>
  )
}

const nextShift = (d: MyDay) => d.week.find((x) => x.day > d.today.day && x.shift !== 'OFF' && x.status !== 'leave')

/** When to come back. Said under the week, unless a day of it is being read. */
function NextShift({ day: d }: { day: MyDay }) {
  const { t, day, shiftLong, hours } = useDays()
  const next = nextShift(d)
  if (!next) return <>{t('Nothing more this week.', 'इस हफ़्ते और कुछ नहीं।')}</>
  return (
    <>
      <span className="font-[680] text-ink">{t(`Next: ${day(next.day).toLowerCase() === 'tomorrow' ? 'tomorrow' : day(next.day)}.`, `अगली: ${day(next.day)}।`)}</span> {shiftLong(next.shift)}, {hours(next.shift)}{next.post && `, ${t(next.post, placeHi(next.post))}`}{t('.', '।')}
    </>
  )
}

const Waiting = ({ wide }: { wide: boolean }) =>
  wide ? (
    <div className="grid grid-cols-2 gap-6 px-6 pt-5"><div className="space-y-4"><Skeleton className="h-[21rem] rounded-card" /><Skeleton className="h-[4.5rem] rounded-[1.25rem]" /></div><Skeleton className="h-[28rem] rounded-card" /></div>
  ) : (
    <div><Skeleton className="h-[19.5rem] rounded-none" /><div className="space-y-6 p-4"><Skeleton className="h-[4.5rem] rounded-[1.25rem]" /><Skeleton className="h-40 rounded-card" /></div></div>
  )
