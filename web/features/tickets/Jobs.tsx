import { CaretDown, CaretRight, CheckCircle, ClipboardText, UserCheck } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { SHIFTS } from '@shared/duty'
import { fmtClock, minutesOf } from '@shared/time'
import { useBase } from '@/app/base'
import { TopActions } from '@/app/Shell'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { goto } from '@/lib/nav'
import { sound } from '@/lib/sound'
import { spring } from '@/motion/tokens'
import { ButtonLink } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Row, Rows, Section } from '@/ui/Surface'
import { Arrived, Door, InHand, JobRow } from './JobCard'
import { jobTitle } from './jobWords'
import { type Job } from './words'

type JobList = Out['tickets']['jobs']

/** The crew's first page: what is in hand, then what comes next. Nothing here needs reading twice. */
export function Jobs() {
  const api = useApi()
  const { t } = useWords()
  const q = useQuery(api.tickets.jobs.queryOptions(undefined, { staleTime: 0, refetchInterval: 60_000 }))
  return (
    <Page className="min-[900px]:!max-w-[64rem]" title={t('Jobs', 'काम')} actions={<TopActions />}>
      <DutyFirst />
      <Await query={q} skeleton={<div className="space-y-3"><Skeleton className="h-72" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>}>
        {(d) => <List jobs={d} />}
      </Await>
    </Page>
  )
}

function List({ jobs }: { jobs: JobList }) {
  const { t } = useWords()
  const base = useBase()
  const wide = useWide()
  const [arrived, seen] = useArrivals(jobs.open)
  const fresh = jobs.open.filter((x) => arrived.includes(x.id) && x.status === 'assigned')
  const rest = jobs.open.filter((x) => !fresh.includes(x))
  // Work somebody has started comes before work that is only waiting, however late the other one is.
  const hand = rest.find((x) => x.status === 'in_progress') ?? rest.find((x) => x.status === 'on_the_way') ?? rest.find((x) => x.status !== 'on_hold') ?? null
  const later = rest.filter((x) => x !== hand)
  const item = (x: Job, node: ReactNode) => (
    <motion.li key={x.id} layout="position" initial={{ opacity: 0, y: -48, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 80, transition: { duration: 0.16 } }} transition={spring.calm}>
      {node}
    </motion.li>
  )
  if (!jobs.open.length)
    return (
      <div className="space-y-5">
        <div className="card">
          <Empty icon={ClipboardText} title={t('No jobs right now', 'अभी कोई काम नहीं')} action={<ButtonLink to={`${base}/upkeep`} tone="slab">{t('See upkeep checks', 'देखरेख की जांच देखें')}</ButtonLink>}>
            {t('The next one shows up here by itself, with a sound.', 'अगला काम यहां अपने आप आएगा, आवाज़ के साथ।')}
          </Empty>
        </div>
        <FinishedToday done={jobs.done} />
      </div>
    )
  return (
    <div className={wide ? 'grid grid-cols-2 items-start gap-6' : 'relative -mx-4 space-y-5 overflow-x-clip px-4'}>
      <ul className="space-y-3" aria-live="polite" aria-relevant="additions">
        <AnimatePresence initial={false} mode="popLayout">
          {fresh.map((x) => item(x, <Arrived job={x} onSeen={() => seen(x.id)} />))}
          {hand && item(hand, <InHand job={hand} />)}
        </AnimatePresence>
      </ul>
      <motion.div layout="position" transition={spring.calm} className="space-y-5">
        {later.length > 0 && (
          <Section title={hand || fresh.length ? t('After this', 'इसके बाद') : undefined} count={hand ? later.length : undefined}>
            <ul className="space-y-2">
              <AnimatePresence initial={false} mode="popLayout">{later.map((x) => item(x, <JobRow job={x} />))}</AnimatePresence>
            </ul>
          </Section>
        )}
        <FinishedToday done={jobs.done} />
      </motion.div>
    </div>
  )
}

/** Jobs that came while this page was open. Each one rings once. */
function useArrivals(open: Job[]): [string[], (id: string) => void] {
  const known = useRef<Set<string> | null>(null)
  const [arrived, setArrived] = useState<string[]>([])
  useEffect(() => {
    if (known.current) {
      const fresh = open.filter((x) => x.status === 'assigned' && !known.current!.has(x.id))
      if (fresh.length) {
        const urgent = fresh.some((x) => x.priority === 'emergency')
        if (urgent) sound.siren()
        else sound.bell()
        haptic(urgent ? 'no' : 'yes')
        setArrived((a) => [...fresh.map((x) => x.id), ...a])
      }
    }
    // A job that left and came back is new again, so only the ones here now are remembered.
    known.current = new Set(open.map((x) => x.id))
  }, [open])
  return [arrived, (id) => setArrived((a) => a.filter((x) => x !== id))]
}

/** Pay follows the punch, so a forgotten one is worth the top of the page. */
function DutyFirst() {
  const api = useApi()
  const base = useBase()
  const { t } = useWords()
  const { data } = useQuery(api.team.myDay.queryOptions())
  if (!data?.canPunchIn || (data.today.state !== 'expected' && data.today.state !== 'missing')) return null
  const late = data.today.state === 'missing'
  const from = data.today.shift === 'OFF' ? null : fmtClock(minutesOf(SHIFTS[data.today.shift].from))
  return (
    <Link to={`${base}/duty`} viewTransition onClick={() => goto('push')} className={cx('flex min-h-20 items-center gap-4 rounded-card p-4 active:scale-[0.985]', late ? 'bg-bay text-bay-ink' : 'bg-bay-soft text-bay-text')}>
      <UserCheck size={34} weight="fill" className="shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-[740] leading-tight">{t('Start your duty first', 'पहले ड्यूटी शुरू करें')}</span>
        {from && <span className="mt-0.5 block t-label">{late ? t(`Your shift began at ${from}`, `शिफ्ट ${from} पर शुरू हो चुकी है`) : t(`Your shift begins at ${from}`, `शिफ्ट ${from} पर शुरू होगी`)}</span>}
      </span>
      <CaretRight size={22} weight="bold" className="shrink-0" aria-hidden />
    </Link>
  )
}

/** One quiet line, for the end of the day. */
function FinishedToday({ done }: { done: Job[] }) {
  const { t, time } = useWords()
  const base = useBase()
  const [open, setOpen] = useState(false)
  if (!done.length) return null
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-12 w-full items-center gap-2.5 rounded-xl px-1 text-left font-[620] text-ink-2">
        <CheckCircle size={22} weight="fill" className="text-go-text" aria-hidden />
        <span className="flex-1">{done.length === 1 ? t('One job finished today', 'आज एक काम पूरा') : t(`${done.length} jobs finished today`, `आज ${done.length} काम पूरे`)}</span>
        <CaretDown size={18} weight="bold" className={cx('transition-transform duration-150', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <Rows className="mt-1">
          {done.map((x) => <Row key={x.id} to={`${base}/complaints/${x.id}`} chevron={false} title={<span className="flex items-center gap-2.5"><Door job={x} size="m" /></span>} sub={jobTitle(x, t).main} end={<span className="t-small text-ink-2">{x.status === 'closed' ? t('Closed', 'बंद') : t('To be confirmed', 'पुष्टि बाकी')}{x.resolvedAt && <span className="block text-ink-3 t-num">{time(x.resolvedAt)}</span>}</span>} />)}
        </Rows>
      )}
    </div>
  )
}
