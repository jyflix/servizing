import { CheckCircle, Plus, Wrench } from '@phosphor-icons/react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo } from 'react'
import { Link } from 'react-router'
import { DAY } from '@shared/time'
import { isOpen } from '@shared/tickets'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi, useApiClient, type Out } from '@/lib/api'
import { now as clock } from '@/lib/clock'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { goto, useGo, useMorph, useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button, ButtonLink } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Segmented } from '@/ui/Segmented'
import { Row, Rows, Section, Tile } from '@/ui/Surface'
import { useStep } from './acts'
import { categoryIcon } from './face'
import { MeToo } from './Follow'
import { Track } from './Journey'
import { placeHi } from './places'
import { Stars } from './Rating'
import { TimeLeft } from './TimeLeft'
import { firstOf, saysNow, titleOf } from './words'

type Mine = Out['tickets']['mine']['items'][number]
type Common = Out['tickets']['common']['items'][number]

/** What I have asked for and where each thing has got to, then what is wrong in the areas we all share. */
export function MyComplaints() {
  const base = useBase()
  const { t } = useWords()
  const wide = useWide()
  const [tab, setTab] = useParam('tab')
  const api = useApi()
  const common = useQuery(api.tickets.common.queryOptions({}))
  const shared = tab === 'society'
  return (
    <Page className="!max-w-[72rem]" title={t('Complaints', 'शिकायतें')} actions={<TopActions />}>
      <div className={wide ? 'grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-start gap-6' : 'space-y-5'}>
        <div className="min-w-0 space-y-5">
          <ButtonLink to={`${base}/complaints/new`} size="l" full icon={Plus}>{t('Report a problem', 'दिक्कत बताएं')}</ButtonLink>
          {!wide && <Segmented label={t('Show', 'दिखाएं')} value={shared ? 'society' : 'mine'} onChange={(v) => setTab(v === 'mine' ? null : v)} options={[{ value: 'mine', label: t('Mine', 'मेरी') }, { value: 'society', label: t('Shared areas', 'साझा जगह'), count: common.data?.items.length }]} />}
          {(wide || !shared) && <MineList />}
        </div>
        {(wide || shared) && (
          <div className="min-w-0">
            {wide ? <Section title={t('In the shared areas', 'साझा जगहों में')} count={common.data?.items.length}><CommonList query={common} /></Section> : <CommonList query={common} />}
          </div>
        )}
      </div>
    </Page>
  )
}

function MineList() {
  const client = useApiClient()
  const base = useBase()
  const { t } = useWords()
  const says = useSays()
  const q = useInfiniteQuery({
    queryKey: [['tickets', 'mine'], { type: 'pages' }],
    queryFn: ({ pageParam }) => client.tickets.mine.query({ page: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.more ? all.length : undefined),
  })
  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data])
  const many = new Set(items.map((x) => x.unit)).size > 1
  const asks = items.filter((x) => x.status === 'resolved' && says(x))
  const open = items.filter((x) => isOpen(x.status) || (x.status === 'resolved' && !says(x)))
  const over = items.filter((x) => x.status === 'closed' || x.status === 'cancelled')
  return (
    <Await query={q} isEmpty={() => !items.length} empty={<Empty icon={Wrench} title={t('Nothing to fix', 'कुछ ठीक नहीं करना')}>{t('When something breaks at home or outside, report it here and watch it get fixed.', 'घर में या बाहर कुछ खराब हो तो यहां बताएं और देखें कि कब ठीक होता है।')}</Empty>}>
      {() => (
        <div className="relative -mx-4 space-y-5 overflow-x-clip px-4">
          <AnimatePresence initial={false}>
            {asks.map((x) => (
              <motion.div key={x.id} exit={{ opacity: 0, x: 60, transition: { duration: 0.16 } }} transition={spring.calm}>
                <Asking ticket={x} />
              </motion.div>
            ))}
          </AnimatePresence>
          {open.length > 0 && <Rows>{open.map((x) => <Going key={x.id} ticket={x} to={`${base}/complaints/${x.id}`} flat={many} />)}</Rows>}
          {!open.length && !asks.length && (
            <div className="card flex items-center gap-4 p-5">
              <CheckCircle size={36} weight="duotone" className="shrink-0 text-go-text" aria-hidden />
              <p className="font-[620] leading-snug">{t('Everything you reported is fixed.', 'आपकी बताई हर दिक्कत ठीक हो गई है।')}</p>
            </div>
          )}
          {over.length > 0 && (
            <Section title={<span className="text-ink-2">{t('Earlier', 'पहले की')}</span>}>
              <Rows>
                {over.map((x) => <Over key={x.id} ticket={x} to={`${base}/complaints/${x.id}`} />)}
              </Rows>
              {q.hasNextPage && <Button tone="slab" full className="mt-3" busy={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{t('Show older', 'और पुरानी')}</Button>}
            </Section>
          )}
        </div>
      )}
    </Await>
  )
}

/** Whoever lives in a flat says whether it is fixed and how it went. An owner who has let it only looks on. */
function useSays() {
  const { homes } = useMe()
  return (x: Mine): boolean => !x.unitId || homes.some((h) => h.unitId === x.unitId && h.livesHere)
}

/** Finished with, one way or another. */
function Over({ ticket: x, to }: { ticket: Mine; to: string }) {
  const { t, day } = useWords()
  const morph = useMorph(to)
  const says = useSays()
  const asks = says(x) && unrated(x)
  return (
    <Row
      to={asks ? `${to}?rate=1` : to}
      style={morph}
      chevron={false}
      lead={<Tile icon={categoryIcon(x.category)} />}
      title={titleOf(x, t)}
      sub={x.status === 'cancelled' ? t('Cancelled', 'रद्द') : `${day(x.closedAt ?? x.createdAt)}${x.assignee ? `, ${firstOf(x.assignee.name)}` : ''}`}
      end={x.rating ? <Stars value={x.rating} size={15} label={t(`${x.rating} of 5 stars`, `5 में से ${x.rating} स्टार`)} /> : asks ? <span className="font-[660] text-enamel-text t-label">{t('Rate it', 'रेट करें')}</span> : <span className="text-ink-3 t-small t-num">#{x.number}</span>}
    />
  )
}

/** Closed this week and nobody has said how it went. Later than that, the moment has passed. */
const unrated = (x: Mine): boolean => x.status === 'closed' && x.rating === null && x.assignee !== null && x.closedAt !== null && clock() - x.closedAt.getTime() < 7 * DAY

/** Fixed, says the crew. The answer is one tap, right here in the list. */
function Asking({ ticket: x }: { ticket: Mine }) {
  const base = useBase()
  const go = useGo()
  const { t } = useWords()
  const to = `${base}/complaints/${x.id}`
  const step = useStep(x.id, { onDone: () => go(`${to}?rate=1`) })
  const morph = useMorph(to)
  return (
    <section style={morph} className="rounded-card bg-card p-4 shadow-[inset_0_0_0_2.5px_var(--go)]">
      <button type="button" onClick={() => go(to)} className="flex w-full items-center gap-3.5 text-left">
        <Tile icon={categoryIcon(x.category)} tone="go" size={46} />
        <span className="min-w-0 flex-1">
          <span className="block t-heading">{t('Is this fixed?', 'क्या यह ठीक हो गया?')}</span>
          <span className="mt-0.5 block t-label text-ink-2 [overflow-wrap:anywhere]">{titleOf(x, t)}{x.assignee && `, ${firstOf(x.assignee.name)}`}</span>
        </span>
      </button>
      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <Button tone="slab" size="l" onClick={() => go(`${to}?not-fixed=1`)}>{t('Not yet', 'अभी नहीं')}</Button>
        <Button tone="go" size="l" busy={step.busy} onClick={() => void step.run('close')}>{t('Yes, fixed', 'हां, ठीक है')}</Button>
      </div>
    </section>
  )
}

/** One complaint on its way, with the same five stops as its page. */
function Going({ ticket: x, to, flat }: { ticket: Mine; to: string; flat: boolean }) {
  const { t } = useWords()
  const morph = useMorph(to)
  return (
    <li style={morph}>
      <Link to={to} viewTransition onClick={() => goto('push')} className="block px-4 py-4 transition-colors duration-100 hover:bg-slab/50 active:bg-slab">
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="flex items-center gap-2 font-[660] leading-snug">{flat && x.unit && <Plate label={x.unit} size="s" />}<span className="min-w-0 [overflow-wrap:anywhere]">{titleOf(x, t)}</span></span>
            <span className="mt-0.5 block t-label text-ink-2">{saysNow(x, t)}</span>
          </span>
          <TimeLeft ticket={x} className="pt-0.5" />
        </span>
        <span className="mt-3.5 block"><Track ticket={x} small /></span>
      </Link>
    </li>
  )
}

function CommonList({ query }: { query: ReturnType<typeof useCommon> }) {
  const { t } = useWords()
  return (
    <Await query={query} isEmpty={(d) => !d.items.length} empty={<div className="card"><Empty compact icon={CheckCircle} title={t('All well in the shared areas', 'साझा जगहों में सब ठीक है')}>{t('If you see something broken, report it and your neighbours can join in.', 'कुछ खराब दिखे तो बताएं, पड़ोसी भी जुड़ सकते हैं।')}</Empty></div>}>
      {(d) => (
        <>
          <Rows>{d.items.map((x) => <CommonRow key={x.id} ticket={x} />)}</Rows>
          {d.more && <p className="mt-3 text-center text-ink-2 t-small">{t(`The newest ${d.items.length} are shown`, `सबसे नई ${d.items.length} दिखाई गई हैं`)}</p>}
        </>
      )}
    </Await>
  )
}
const useCommon = () => useQuery(useApi().tickets.common.queryOptions({}))

function CommonRow({ ticket: x }: { ticket: Common }) {
  const base = useBase()
  const { t } = useWords()
  const to = `${base}/complaints/${x.id}`
  const wide = useWide()
  const morph = useMorph(to)
  return (
    // Side by side with my own list, one of mine is on the page twice, and only one of the two can travel.
    <li style={wide && x.raisedByMe ? undefined : morph} className="flex items-center gap-2 pr-3.5">
      <Link to={to} viewTransition onClick={() => goto('push')} className="flex min-h-[4.5rem] min-w-0 flex-1 items-center gap-3 py-3 pl-4 transition-colors duration-100 hover:bg-slab/50 active:bg-slab">
        <Tile icon={categoryIcon(x.category)} tone={x.priority === 'emergency' ? 'stop' : 'off'} />
        <span className="min-w-0 flex-1">
          <span className="block font-[640] leading-snug [overflow-wrap:anywhere]">{titleOf(x, t)}</span>
          <span className="mt-0.5 block t-small text-ink-2 [overflow-wrap:anywhere]">{t(x.place, placeHi(x.place))}. {saysNow(x, t)}</span>
        </span>
      </Link>
      {x.raisedByMe ? <span className="shrink-0 t-small text-ink-3">{t('Yours', 'आपकी')}</span> : <MeToo ticketId={x.id} following={x.following} followers={x.followers} />}
    </li>
  )
}
