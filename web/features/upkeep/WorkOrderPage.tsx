import { ArrowBendUpRight, ListChecks, SkipForward } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useGo, useParam } from '@/lib/nav'
import { Await, Skeleton } from '@/ui/Feedback'
import { Menu } from '@/ui/Menu'
import { Page } from '@/ui/Page'
import { forgetOutcome, markOf, useAnswers, useOutbox, useOutcome, useSending } from './answers'
import { Checking } from './Checking'
import { Cover } from './Cover'
import { useMachine } from './known'
import { Record } from './Record'
import { Kept, Result } from './Result'
import { SkipSheet } from './SkipSheet'
import { nameOf, useUpkeepWords, withUnit, type Order } from './words'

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
  const listed = () => queryClient.getQueryState(api.assets.myWork.queryKey())
  const q = useQuery(api.assets.workOrder.queryOptions({ workId: id }, { initialData: () => listed()?.data?.items.find((x) => x.id === id), initialDataUpdatedAt: () => listed()?.dataUpdatedAt }))
  const { answers, begun, clear } = useAnswers(id)
  const outcome = useOutcome(id)
  const sending = useSending(id)
  useOutbox()
  const w = q.data
  // Somebody else has ended it while this person was still answering. What they had found is said once more before it goes.
  const [passed, setPassed] = useState<string[] | null>(null)
  if (w && !w.open && !w.mine && begun && !outcome && !sending && !answers.waiting && !passed) setPassed(w.checks.filter((c) => markOf(c, answers.given[c.id]) === 'wrong').map((c) => [words.say(c.label), c.kind === 'number' ? withUnit(answers.given[c.id]!.value!, c.unit) : null].filter(Boolean).join(' ')))
  const over = passed !== null
  useEffect(() => { if (over) clear() }, [over]) // eslint-disable-line react-hooks/exhaustive-deps -- once, when it is over
  const mine = w?.status === 'in_progress' && w.mine
  // "Start" on the list has been the asking, so it leads straight to the first question.
  const [asked] = useParam('start')
  const [started, setStarted] = useState(asked !== null)
  useEffect(() => () => forgetOutcome(id), [id])
  const checking = Boolean(w && (w.open ? w.canDo : sending) && !outcome && !answers.waiting && (started || begun || mine))
  const full = checking || Boolean(outcome || answers.waiting)
  const list = `${base}/upkeep`
  return (
    <Page bare title={w ? <span className={cx('t-heading', checking && 'line-clamp-1')}>{checking ? nameOf(w, words) : words.say(w.title)}</span> : ' '} back={list} className={full ? '!max-w-[46rem]' : '!max-w-[66rem]'} actions={w?.open && !outcome && <More order={w} list={list} checking={checking} />}>
      <div className={cx('flex flex-col px-4 md:px-6', full ? 'min-h-[calc(100dvh-4rem-var(--tabbar)-0.5rem-var(--safe-top)-var(--strip,0px))] pb-2 min-[900px]:min-h-[40rem]' : 'pb-8 pt-2')}>
        {outcome ? (
          <Opened outcome={outcome} />
        ) : answers.waiting ? (
          <Leaving name={answers.waiting.name} list={list} />
        ) : (
          <Await query={q} skeleton={<Waiting />}>
            {(x) => (checking ? <Checking order={x} /> : x.open ? <Cover order={x} here={`${base}/upkeep/${id}`} onStart={() => setStarted(true)} /> : <Record order={x} here={`${base}/upkeep/${id}`} passed={passed} />)}
          </Await>
        )}
      </div>
    </Page>
  )
}

function Opened({ outcome }: { outcome: NonNullable<ReturnType<typeof useOutcome>> }) {
  const machine = useMachine(outcome.assetId)
  return <Result outcome={outcome} code={machine?.code ?? null} onLeave={() => forgetOutcome(outcome.id)} />
}
function Leaving({ name, list }: { name: string; list: string }) {
  const go = useGo()
  return <Kept name={name} onLeave={() => go(list, 'pop')} />
}

/** What is seldom needed in front of a machine, behind the dots. */
function More({ order: w, list, checking }: { order: Order; list: string; checking: boolean }) {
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
          { label: t('Leave it out this time', 'इस बार छोड़ें'), icon: SkipForward, onClick: () => setSkip(true), hidden: !runs },
        ]}
      />
      {runs && <SkipSheet work={skip ? w : null} onClose={() => setSkip(false)} onDone={() => go(list, 'pop')} />}
    </>
  )
}

const Waiting = () => (
  <div className="space-y-5">
    <Skeleton className="h-72 rounded-card" />
    <Skeleton className="h-6 w-40" />
    <Skeleton className="h-52 rounded-card" />
  </div>
)
