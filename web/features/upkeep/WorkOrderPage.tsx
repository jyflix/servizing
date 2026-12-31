import { ArrowBendUpRight, HandPalm, ListChecks, SkipForward } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useGo, useMorph, useParam } from '@/lib/nav'
import { Await, Skeleton } from '@/ui/Feedback'
import { Menu } from '@/ui/Menu'
import { Page } from '@/ui/Page'
import { forgetOutcome, markOf, useAnswers, useOutbox, useOutcome, useSending } from './answers'
import { Checking } from './Checking'
import { Cover } from './Cover'
import { HandBackSheet } from './HandedBack'
import { useListedWork } from './known'
import { Record, RecordHead, type Passed } from './Record'
import { Kept, Result } from './Result'
import { Room } from './Room'
import { SkipSheet } from './SkipSheet'
import { lampOf, nameOf, useUpkeepWords, whereOf, withUnit, type Order, type Work } from './words'

/** One check of one machine, from the first question to the lamp turning green. Somebody who only looks sees what will be asked, or what was found. */
export function WorkOrderPage() {
  const { id = '' } = useParams()
  return <OneCheck key={id} id={id} />
}

function OneCheck({ id }: { id: string }) {
  const api = useApi()
  const base = useBase()
  const words = useUpkeepWords()
  const queryClient = useQueryClient()
  // The list this was opened from already carries the questions, so a cellar without a signal is no reason to see nothing.
  const inMyList = () => queryClient.getQueryState(api.assets.myWork.queryKey())
  const q = useQuery(api.assets.workOrder.queryOptions({ workId: id }, { initialData: () => inMyList()?.data?.items.find((x) => x.id === id), initialDataUpdatedAt: () => inMyList()?.dataUpdatedAt }))
  const { answers, begun, loose, clear, set } = useAnswers(id)
  const outcome = useOutcome(id)
  const sending = useSending(id)
  useOutbox()
  const w = q.data
  const here = `${base}/upkeep/${id}`
  const listed = useListedWork(id)
  // Somebody else has ended it while this person was still answering. What they had found is said once more before it goes.
  const [passed, setPassed] = useState<Passed | null>(null)
  if (w && !w.open && !w.mine && begun && !outcome && !sending && !answers.waiting && !passed) setPassed({ found: w.checks.filter((c) => markOf(c, answers.given[c.id]) === 'wrong').map((c) => [words.say(c.label), c.kind === 'number' ? withUnit(answers.given[c.id]!.value!, c.unit) : null].filter(Boolean).join(' ')), returned: answers.returned ?? false })
  const over = passed !== null
  useEffect(() => { if (over) clear() }, [over]) // eslint-disable-line react-hooks/exhaustive-deps -- once, when it is over
  // "Start" on the list has been the asking, so it leads straight to the first question. Not when somebody comes back here after handing it back.
  const [asked] = useParam('start')
  const [started, setStarted] = useState(asked !== null && !answers.returned)
  useEffect(() => () => forgetOutcome(id), [id])
  // One that was left in the middle goes on where it was. Not one that has come back, or is with somebody else by now: its page says that
  // first. Once it is going on, news from outside does not throw anybody out of a question.
  const elsewhere = Boolean(w?.assigneeId && !w.mine)
  const again = w?.open && (begun || w.status === 'in_progress') && !w.back && !answers.returned && !elsewhere
  if (again && !started) setStarted(true)
  const checking = Boolean(w && (w.open ? w.canDo : sending) && !outcome && !answers.waiting && !answers.returned && started)
  /** Taken up by hand, also after it was handed back. */
  const begin = () => {
    if (answers.returned) set({ returned: undefined })
    setStarted(true)
  }
  const [stuck, setStuck] = useState(false)
  const go = useGo()
  const full = checking || Boolean(outcome || answers.waiting)
  const list = `${base}/upkeep`
  return (
    <Page bare title={w || listed ? <span className={cx('t-heading', checking && 'line-clamp-1')}>{checking && w ? nameOf(w, words) : words.say((w ?? listed)!.title)}</span> : ' '} back={list} className={full ? '!max-w-[46rem]' : '!max-w-[66rem]'} actions={w?.open && !outcome && !answers.waiting && <More order={w} list={list} checking={checking} onStuck={() => setStuck(true)} />}>
      <div className={cx('flex flex-col px-4 md:px-6', full ? 'min-h-[calc(100dvh-4rem-var(--tabbar)-0.5rem-var(--safe-top)-var(--strip,0px))] pb-2 min-[900px]:min-h-[40rem]' : 'pb-8 pt-2')}>
        {outcome ? (
          <Result outcome={outcome} onLeave={() => forgetOutcome(outcome.id)} />
        ) : answers.waiting ? (
          <Kept name={answers.waiting.name} back={Boolean(answers.waiting.back)} busy={sending} loose={loose} onLeave={() => go(list, 'pop')} onAgain={() => set({ waiting: undefined })} />
        ) : listed && q.isPending ? (
          <Coming work={listed} here={here} />
        ) : (
          <Await query={q} skeleton={<Waiting />}>
            {(x) => (checking ? <Checking order={x} /> : x.open ? <Cover order={x} here={here} onStart={begin} onStuck={() => setStuck(true)} /> : <Record order={x} here={here} passed={passed} />)}
          </Await>
        )}
      </div>
      <HandBackSheet work={stuck && w ? w : null} onClose={() => setStuck(false)} onDone={() => go(list, 'pop')} />
    </Page>
  )
}

/** What is seldom needed in front of a machine, behind the dots. */
function More({ order: w, list, checking, onStuck }: { order: Order; list: string; checking: boolean; onStuck: () => void }) {
  const { t } = useUpkeepWords()
  const me = useMe()
  const go = useGo()
  const base = useBase()
  const [skip, setSkip] = useState(false)
  const runs = me.can('asset.manage')
  return (
    <>
      <Menu
        items={[
          { label: t('Open the machine', 'मशीन का पेज खोलें'), icon: ArrowBendUpRight, onClick: () => go(`${base}/equipment/${w.assetId}`), hidden: !w.assetId },
          { label: t('Change this plan', 'यह प्लान बदलें'), icon: ListChecks, onClick: () => go(`${list}?plan=${w.planId}`), hidden: !runs || !w.planId || checking },
          { label: t('Leave it out this time', 'इस बार छोड़ें'), icon: SkipForward, onClick: () => setSkip(true), hidden: !runs || Boolean(w.back) },
          { label: t('I cannot do this one', 'यह जांच नहीं हो पाएगी'), icon: HandPalm, onClick: onStuck, hidden: runs || !w.canDo || Boolean(w.back) },
        ]}
      />
      {runs && <SkipSheet work={skip ? w : null} onClose={() => setSkip(false)} onDone={() => go(list, 'pop')} />}
    </>
  )
}

/** What the list already said, while the questions and the answers are on their way. */
function Coming({ work: w, here }: { work: Work; here: string }) {
  const words = useUpkeepWords()
  const wide = useWide()
  const morph = useMorph(here)
  return (
    <div className={cx(wide ? 'grid grid-cols-2 items-start gap-8' : 'space-y-5')} aria-busy="true">
      {w.open ? (
        <div style={morph} className="card overflow-clip">
          <Room kind={w.kind} height={wide ? 250 : 200} lamp={{ tone: lampOf(w.assetStatus) }} code={w.assetCode} />
          <div className="p-5"><h2 className="t-title">{nameOf(w, words)}</h2><p className="mt-1 text-lg text-ink-2">{w.asset ? `${words.say(w.title)}, ${whereOf(w, words)}` : whereOf(w, words)}</p></div>
        </div>
      ) : (
        <RecordHead work={w} here={here} />
      )}
      <Skeleton className="h-56 rounded-card" />
    </div>
  )
}

const Waiting = () => (
  <div className="space-y-5">
    <Skeleton className="h-72 rounded-card" />
    <Skeleton className="h-6 w-40" />
    <Skeleton className="h-52 rounded-card" />
  </div>
)
