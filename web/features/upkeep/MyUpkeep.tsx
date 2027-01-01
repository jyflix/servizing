import { ArrowRight, CaretRight, CellSignalSlash, CloudArrowUp, Gauge as Dial, QrCode } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { addDays, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useNow, useWide } from '@/lib/hooks'
import { goto, useGo, useMorph } from '@/lib/nav'
import { sound } from '@/lib/sound'
import { spring } from '@/motion/tokens'
import { Button, ButtonLink } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Sheet } from '@/ui/Sheet'
import { Section } from '@/ui/Surface'
import { useAnswers, useOutbox, type Waiting } from './answers'
import { EnterReadings, inUse } from './EnterReadings'
import { PilotLamp } from './fittings'
import { BackLine } from './HandedBack'
import { MachinePicture } from './machineArt'
import { Room } from './Room'
import { first, isAsked, lampOf, nameOf, useUpkeepWords, whereOf, type Work } from './words'
import { walkOf } from './walk'

type Job = Out['assets']['myWork']['items'][number]
type Returned = Omit<Work, 'back'> & { back: Omit<NonNullable<Work['back']>, 'at'> & { /** Null while the news of it waits on this phone. */ at: Date | null } }
/** What is asked of nobody for now: handed back, or on its way back with the next signal. */
const returnedOf = (items: Work[], sent: ReadonlyMap<string, Waiting>): Returned[] =>
  items.flatMap((x): Returned[] => {
    const waiting = sent.get(x.id)
    if (waiting) return waiting.back ? [{ ...x, back: { by: null, byId: null, at: null, reason: waiting.back, mine: true } }] : []
    return x.back ? [{ ...x, back: x.back }] : []
  })

/** What is mine to look at today, in the order of one walk around the place. */
export function MyUpkeep() {
  const api = useApi()
  const { t } = useUpkeepWords()
  const wide = useWide()
  const today = istDay(useNow(60_000))
  const q = useQuery(api.assets.myWork.queryOptions(undefined, { staleTime: 0, refetchInterval: 120_000 }))
  const past = useQuery(api.assets.work.queryOptions({ from: addDays(today, -21), to: today, status: 'closed' }))
  const ahead = useQuery(api.assets.work.queryOptions({ from: addDays(today, 1), to: addDays(today, 7), status: 'open' }))
  const waiting = useOutbox()
  // One that is handed back says so in its own place below, beside its reason.
  const kept = waiting.filter((w) => !w.back)
  const early = ahead.data?.items ?? []
  const done = (past.data?.items ?? []).filter((w) => w.mine && w.status === 'done' && w.doneAt && istDay(w.doneAt) === today)
  const more = (
    <div className="space-y-6">
      {done.length > 0 && <DoneToday list={done} />}
      <Ahead list={early.filter((x) => !x.back && !waiting.some((w) => w.id === x.id))} />
    </div>
  )
  return (
    <Page className="min-[900px]:!max-w-[66rem]" title={t('Upkeep', 'देखरेख')} actions={<TopActions />}>
      {kept.length > 0 && (
        <p role="status" className="flex items-center gap-3 rounded-card bg-bay-soft p-4 font-[620] text-bay-text">
          <CloudArrowUp size={28} weight="duotone" className="shrink-0" aria-hidden />
          {kept.length === 1 ? t(`${kept[0]!.name} is kept on this phone and goes in when there is a signal.`, `${kept[0]!.name} की जांच फ़ोन में है, नेटवर्क आते ही जाएगी।`) : t(`${kept.length} checks are kept on this phone and go in when there is a signal.`, `${kept.length} जांच फ़ोन में हैं, नेटवर्क आते ही जाएंगी।`)}
        </p>
      )}
      <Await query={q} skeleton={q.fetchStatus === 'paused' ? <NoSignal /> : <div className="space-y-5"><Skeleton className="h-9 w-56" /><Skeleton className="h-80 rounded-card" /><Skeleton className="h-20 rounded-card" /></div>}>
        {(d) => {
          const sent = new Map(waiting.map((w) => [w.id, w]))
          const todo = d.items.filter((x) => !sent.has(x.id) && isAsked(x))
          // Begun by a colleague, and perhaps left there at the end of the shift.
          const others = d.items.filter((x) => !sent.has(x.id) && !x.back && !isAsked(x))
          const back = returnedOf([...d.items, ...early.filter((x) => sent.has(x.id) && !d.items.some((y) => y.id === x.id))], sent)
          const stops = walkOf(todo)
          const [next] = stops[0]?.list ?? []
          return (
            <div className={cx(wide ? 'grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-start gap-8' : 'space-y-6')}>
              <div className="space-y-6">
                <Headline items={todo} done={d.doneToday} back={back.length} />
                {next && <NextStop job={next} more={stops[0]!.list.length - 1} />}
                {stops.length > 0 && (stops.length > 1 || stops[0]!.list.length > 1) && (
                  <Section title={t('Then', 'इसके बाद')}>
                    <ol className="relative">
                      <AnimatePresence initial={false} mode="popLayout">
                        {stops.map((s, i) => {
                          const list = i === 0 ? s.list.slice(1) : s.list
                          return list.length > 0 && <StopOnWay key={s.place ?? '-'} place={i === 0 ? null : whereOf(s, { t, place: (p) => p })} jobs={list} last={i === stops.length - 1} />
                        })}
                      </AnimatePresence>
                    </ol>
                  </Section>
                )}
                <Meters />
                {back.length > 0 && <WithSupervisor list={back} />}
                {others.length > 0 && (
                  <Section title={t('Somebody is on it', 'कोई कर रहा है')} count={others.length}>
                    <ul className="space-y-2">{others.map((x) => <li key={x.id}><JobRow work={x} end={<span className="max-w-[38%] shrink-0 text-right font-[600] text-ink-2 t-label">{first(x.assignee ?? '')}</span>} /></li>)}</ul>
                  </Section>
                )}
                {!wide && more}
                <ScanRow />
              </div>
              {wide && more}
            </div>
          )
        }}
      </Await>
    </Page>
  )
}

/** Opened in the cellar: nothing to show yet, and no use in pretending that it is on its way. */
const NoSignal = () => {
  const { t } = useUpkeepWords()
  return <Empty icon={CellSignalSlash} title={t('No signal here', 'यहां नेटवर्क नहीं है')}>{t('Your list comes by itself as soon as there is one.', 'नेटवर्क आते ही आपकी सूची अपने आप दिखेगी।')}</Empty>
}

/** How the day stands, in one line. */
function Headline({ items, done, back }: { items: Job[]; done: number; /** Handed back, so nobody is waiting for them here. */ back: number }) {
  const { t } = useUpkeepWords()
  const besides = [done > 0 && (done === 1 ? t('You did one check', 'आपने एक जांच की') : t(`You did ${done} checks`, `आपने ${done} जांच कीं`)), back > 0 && (back === 1 ? t('One is with the supervisor', 'एक सुपरवाइज़र के पास है') : t(`${back} are with the supervisor`, `${back} सुपरवाइज़र के पास हैं`))].filter(Boolean)
  const late = items.filter((x) => x.late).length
  if (!items.length)
    return (
      <div className="flex items-center gap-5 pl-2 pt-1">
        <PilotLamp tone={done ? 'go' : 'off'} size={58} />
        <div className="min-w-0">
          <h2 className="t-display text-[1.875rem]">{back ? t('Nothing left for you today', 'आज आपके लिए कुछ बाकी नहीं') : done ? t('All done for today', 'आज की सब जांच हो गई') : t('Nothing to check today', 'आज कोई जांच नहीं है')}</h2>
          {besides.length > 0 && <p className="mt-1 text-ink-2">{besides.join(t('. ', '। '))}</p>}
        </div>
      </div>
    )
  return (
    <div>
      <h2 className="t-display text-[1.875rem]">{items.length === 1 ? t('One check to do', 'एक जांच करनी है') : t(`${items.length} checks to do`, `${items.length} जांच करनी हैं`)}</h2>
      {(late > 0 || done > 0) && (
        <p className="mt-1.5 text-lg">
          {late > 0 && <span className="font-[660] text-stop-text">{late === 1 ? t('One is late', 'एक में देर हो गई') : t(`${late} are late`, `${late} में देर हो गई`)}</span>}
          {late > 0 && done > 0 && ', '}
          {done > 0 && <span className="text-ink-2">{t(`${done} done already`, `${done} हो चुकीं`)}</span>}
        </p>
      )}
    </div>
  )
}

/** Where to go now. It can be started from here, without opening anything first. */
function NextStop({ job: x, more }: { job: Job; more: number }) {
  const words = useUpkeepWords()
  const { t, say, due } = words
  const base = useBase()
  const go = useGo()
  const to = `${base}/upkeep/${x.id}`
  const morph = useMorph(to)
  const begun = x.status === 'in_progress' && x.mine
  const { answers, set } = useAnswers(x.id)
  const start = () => {
    haptic('light')
    sound.unlock()
    // It is back on the list since this person handed it back, and they begin it again by hand.
    if (answers.returned) set({ returned: undefined })
    go(`${to}?start=1`)
  }
  return (
    <motion.article layout="position" transition={spring.calm} style={morph} className={cx('overflow-clip rounded-card bg-card', x.late ? 'shadow-[inset_0_0_0_3px_var(--stop)]' : 'shadow-[inset_0_0_0_3px_var(--ink)]')}>
      <Link to={to} viewTransition onClick={() => goto('push')} className="block active:brightness-95">
        <span className="block p-[3px] pb-0">
          <Room kind={x.kind} height={168} className="rounded-t-[1.0625rem]" lamp={{ tone: lampOf(x.assetStatus) }} code={x.assetCode} />
        </span>
        <span className="block px-5 pb-3 pt-4">
          <span className="flex items-start justify-between gap-3">
            <span className="min-w-0 text-[1.625rem] font-[780] leading-[1.1] [font-stretch:104%] [overflow-wrap:anywhere]">{whereOf(x, words)}</span>
            {x.late && <span className="shrink-0 pt-1 font-[700] text-stop-text">{due(x.daysLeft)}</span>}
          </span>
          <span className="mt-1.5 block text-[1.1875rem] font-[640] leading-snug">{nameOf(x, words)}</span>
          <span className="mt-0.5 block text-ink-2">{x.asset ? `${say(x.title)}, ` : ''}{t(`${x.checkCount} ${x.checkCount === 1 ? 'thing' : 'things'} to look at`, `${x.checkCount} चीज़ें देखनी हैं`)}</span>
          {more > 0 && <span className="mt-0.5 block text-ink-2">{t(`${more} more at the same place`, `यहीं ${more} और`)}</span>}
        </span>
      </Link>
      <div className="p-4 pt-1">
        <Button size="xl" tone="go" full after={ArrowRight} onClick={start}>{begun ? t('Carry on', 'जारी रखें') : t('Start', 'शुरू करें')}</Button>
      </div>
    </motion.article>
  )
}

/** One place on the way, and what has to be looked at there. The line on the left is the walk. */
function StopOnWay({ place, jobs, last }: { place: string | null; jobs: Job[]; last: boolean }) {
  const words = useUpkeepWords()
  return (
    <motion.li layout="position" exit={{ opacity: 0, x: 60, transition: { duration: 0.16 } }} transition={spring.calm} className="relative pb-5 pl-9 last:pb-0">
      {!last && <span className="absolute bottom-0 left-[0.6875rem] top-3 w-[3px] rounded-full bg-slab-2" aria-hidden />}
      <span className="absolute left-1 top-1 size-[1.0625rem] rounded-full border-[3.5px] border-ink-2 bg-paper" aria-hidden />
      {place && <p className="mb-2 t-heading">{words.place(place)}</p>}
      <ul className="space-y-2">
        {jobs.map((x) => <li key={x.id}><JobRow work={x} /></li>)}
      </ul>
    </motion.li>
  )
}

function JobRow({ work: x, end }: { work: Work; end?: ReactNode }) {
  const words = useUpkeepWords()
  const { say, due } = words
  const base = useBase()
  const to = `${base}/upkeep/${x.id}`
  const morph = useMorph(to)
  return (
    <Link to={to} viewTransition onClick={() => goto('push')} style={morph} className="flex min-h-[4.75rem] items-center gap-3 rounded-card bg-card py-2.5 pl-3 pr-4 shadow-[inset_0_0_0_1px_var(--line)] active:bg-slab">
      {x.kind ? <MachinePicture kind={x.kind} height={42} className="shrink-0" /> : <span className="grid h-[42px] w-[65px] shrink-0 place-items-center text-ink-3"><Footsteps /></span>}
      <span className="min-w-0 flex-1">
        <span className="block text-[1.0625rem] font-[660] leading-snug [overflow-wrap:anywhere]">{nameOf(x, words)}</span>
        <span className="block text-ink-2 t-label">{x.asset ? say(x.title) : whereOf(x, words)}</span>
      </span>
      {end ?? (x.late ? <span className="shrink-0 text-right font-[680] text-stop-text t-label">{due(x.daysLeft)}</span> : <CaretRight size={18} weight="bold" className="shrink-0 text-ink-3" aria-hidden />)}
    </Link>
  )
}
/** A round has no machine to show, only a way to walk. */
const Footsteps = () => (
  <svg viewBox="0 0 65 42" width={65} height={42} aria-hidden>
    <path d="M6 34C16 34 14 12 28 12s10 18 22 18 9-16 9-20" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeDasharray="0.1 7.5" />
    <circle cx={6} cy={34} r={4.5} fill="currentColor" />
    <path d="M59 3a7 7 0 0 1 7 7c0 5-7 11-7 11s-7-6-7-11a7 7 0 0 1 7-7z" fill="var(--enamel-text)" transform="translate(-3 -1) scale(.98)" />
  </svg>
)

/** What could not be done is not asked of anybody until the supervisor has decided. It stands at the end, with its reason, and can still be done. */
function WithSupervisor({ list }: { list: Returned[] }) {
  const words = useUpkeepWords()
  const { t, on, time } = words
  const base = useBase()
  return (
    <Section title={t('With the supervisor', 'सुपरवाइज़र के पास')} count={list.length}>
      <ul className="card ruled overflow-clip">
        {list.map(({ back, ...x }) => (
          <li key={x.id}>
            <Link to={`${base}/upkeep/${x.id}`} viewTransition onClick={() => goto('push')} className="flex min-h-[4.75rem] items-center gap-3 py-3 pl-3 pr-4 active:bg-slab">
              {x.kind ? <MachinePicture kind={x.kind} height={42} className="shrink-0 opacity-70" /> : <span className="grid h-[42px] w-[65px] shrink-0 place-items-center text-ink-3"><Footsteps /></span>}
              <span className="min-w-0 flex-1">
                <span className="block text-[1.0625rem] font-[660] leading-snug [overflow-wrap:anywhere]">{nameOf(x, words)}</span>
                <BackLine reason={back.reason} className="mt-0.5" />
                <span className="mt-0.5 block text-ink-2 t-small">{!back.at ? t('Goes to your supervisor with the next signal', 'नेटवर्क आते ही सुपरवाइज़र को जाएगी') : back.mine ? t(`You handed it back ${on(back.at)}, ${time(back.at)}`, `आपने वापस की, ${on(back.at)} ${time(back.at)}`) : t(`${first(back.by ?? 'Somebody')} handed it back ${on(back.at)}, ${time(back.at)}`, `${first(back.by ?? 'किसी')} ने वापस की, ${on(back.at)} ${time(back.at)}`)}</span>
              </span>
              <CaretRight size={18} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  )
}

/** Lit lamps for what is behind you. */
function DoneToday({ list }: { list: Work[] }) {
  const words = useUpkeepWords()
  const { t, time } = words
  const base = useBase()
  return (
    <Section title={t('Done today', 'आज हो गईं')} count={list.length}>
      <ul className="card ruled">
        {list.map((x) => (
          <li key={x.id}>
            <Link to={`${base}/upkeep/${x.id}`} viewTransition onClick={() => goto('push')} className="flex min-h-16 items-center gap-3.5 px-4 py-2.5 active:bg-slab">
              <PilotLamp tone={x.problems.length ? 'stop' : 'go'} size={30} />
              <span className="min-w-0 flex-1">
                <span className="block font-[640] leading-snug">{nameOf(x, words)}</span>
                <span className="block text-ink-2 t-label">{x.problems.length ? words.problem(x.problems[0]!) : t('All was well', 'सब ठीक था')}</span>
              </span>
              <span className="shrink-0 text-ink-2 t-label t-num">{time(x.doneAt!)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  )
}

/** The next few days, for somebody who wants to be ahead of them. */
function Ahead({ list }: { list: Work[] }) {
  const { t, date, due } = useUpkeepWords()
  if (!list.length) return null
  const days = [...new Set(list.map((x) => x.dueOn))].slice(0, 3)
  return (
    <Section title={t('Coming up', 'आने वाले दिन')}>
      <div className="space-y-4">
        {days.map((d) => {
          const there = list.filter((x) => x.dueOn === d)
          const left = there[0]!.daysLeft
          return (
            <div key={d}>
              <p className="mb-2 px-1 font-[620] text-ink-2">{left === 1 ? t('Tomorrow', 'कल') : date(d)}{left > 1 && <span className="ml-2 font-[450] text-ink-3">{due(left)}</span>}</p>
              <ul className="space-y-2">{there.map((x) => <li key={x.id}><JobRow work={x} end={<CaretRight size={18} weight="bold" className="shrink-0 text-ink-3" aria-hidden />} /></li>)}</ul>
            </div>
          )
        })}
      </div>
    </Section>
  )
}

/** The plant operator reads the meters every morning. The book is the office's; the figures are his. */
function Meters() {
  const api = useApi()
  const me = useMe()
  const { t, date } = useUpkeepWords()
  const [open, setOpen] = useState(false)
  const mine = me.active.skills.includes('plant')
  const { data } = useQuery(api.assets.readings.queryOptions(undefined, { enabled: mine }))
  if (!mine || !data) return null
  const kinds = inUse(data)
  const left = kinds.filter((k) => !k.loggedToday).length
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cx('flex min-h-[4.75rem] w-full items-center gap-4 rounded-card px-4 py-3 text-left transition-transform duration-100 active:scale-[0.985]', left ? 'bg-bay-soft text-bay-text' : 'card')}>
        <Dial size={36} weight="duotone" className={cx('shrink-0', !left && 'text-ink-2')} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[1.0625rem] font-[700] leading-snug">{t('Today’s meters', 'आज के मीटर')}</span>
          <span className={cx('block t-label', !left && 'text-ink-2')}>{left ? t(`${left} ${left === 1 ? 'figure' : 'figures'} still to write`, `${left} आंकड़े लिखने हैं`) : t('All written down', 'सब लिख दिए')}</span>
        </span>
        <CaretRight size={18} weight="bold" className="shrink-0" aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('Today’s meters', 'आज के मीटर')} sub={date(data.days.at(-1)!)}>
        <div className="pb-2"><EnterReadings book={data} day={data.days.at(-1)!} tall /></div>
      </Sheet>
    </>
  )
}

/** For the machine that is not on the list. */
function ScanRow() {
  const { t } = useUpkeepWords()
  const base = useBase()
  return <ButtonLink to={`${base}/scan`} tone="line" size="l" full icon={QrCode}>{t('Scan a machine', 'मशीन स्कैन करें')}</ButtonLink>
}
