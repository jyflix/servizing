import { Kanban, ListMagnifyingGlass, MagnifyingGlass, Plus } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'react-router'
import { isOpen } from '@shared/tickets'
import { useAsLeft } from '@/app/asLeft'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { page } from '@/app/page'
import { TopActions } from '@/app/Shell'
import { useAct, useApi } from '@/lib/api'
import { useMedia, useNow, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useGo } from '@/lib/nav'
import { toast } from '@/lib/toast'
import { Button, ButtonLink, IconButton } from '@/ui/Button'
import { Await, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Segmented } from '@/ui/Segmented'
import { BoardCard } from './BoardCard'
import { BoardColumns } from './BoardColumns'
import { BoardList, wantsList } from './BoardList'
import { BoardPhone } from './BoardPhone'
import { intoLanes, LANES, laneOf, PANEL, type Lane } from './board'
import { AssignSheet } from './Candidates'
import { useCarry } from './carry'
import { isLate } from './clock'
import { CrewStrip, useOnDuty } from './CrewStrip'
import type { Item } from './words'

/** Half of what the board weighs, and a phone never shows it. */
const TicketPanel = page(() => import('./TicketPanel'), 'TicketPanel')

/**
 * Everything that is wrong in the society and who is on it. On a desk it is four bays and the crew above them; on a phone, one
 * list at a time. A complaint opens beside the board, or on its own page when there is no room beside.
 */
export function Board() {
  const api = useApi()
  const base = useBase()
  const me = useMe()
  const go = useGo()
  const wide = useWide()
  /** Room for the heading, four columns to look at and a complaint beside them. */
  const roomy = useMedia('(min-width: 1360px)')
  const { t } = useWords()
  const now = useNow(60_000)
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const list = wantsList(params)
  const open = params.get('id')
  const asked = params.get('status') as Lane | null
  const lane = LANES.some((l) => l.id === asked) ? asked! : 'new'
  const board = useQuery(api.tickets.board.queryOptions(undefined, { enabled: !list || !wide }))
  const items = board.data?.items
  const people = useOnDuty(items)
  const [giving, setGiving] = useState<Item | null>(null)
  const [only, setOnly] = useAsLeft<string | null>('board person', null)
  const triage = me.can('ticket.triage')

  const assign = useAct(api.tickets.assign.mutationOptions(), { touch: ['tickets', 'team'], feel: 'yes', done: (x) => (x.assignee ? t(`Given to ${x.assignee.name}`, `${x.assignee.name} को सौंपा`) : null) })
  /** The card moves the moment it is let go. If the server says no, it goes back and says why. */
  const give = async (x: Item, userId: string) => {
    const person = people?.find((p) => p.userId === userId)
    if (!person) return
    if (x.assignee?.id === userId) return toast(t(`${person.name} already has this one`, `यह पहले से ${person.name} के पास है`))
    const key = api.tickets.board.queryKey()
    const before = queryClient.getQueryData(key)
    await queryClient.cancelQueries({ queryKey: key })
    queryClient.setQueryData(key, (d) => d && { ...d, items: d.items.map((i) => (i.id === x.id ? { ...i, status: 'assigned' as const, heldAt: null, holdReason: '', assignee: { id: userId, name: person.name, phone: person.phone } } : i)) })
    if (!(await assign.run({ ticketId: x.id, userId }))) queryClient.setQueryData(key, before)
  }
  const carry = useCarry((x, userId) => void give(x, userId))

  const show = (x: { id: string } | null) => {
    if (x && !wide) return go(`${base}/complaints/${x.id}`)
    // The board stays exactly where it is, however far down the card was.
    setParams((q) => { const next = new URLSearchParams(q); if (x) next.set('id', x.id); else next.delete('id'); return next }, { replace: true, preventScrollReset: true })
  }
  const setView = (v: 'board' | 'list') => setParams(v === 'list' ? { view: 'list' } : {}, { replace: true })

  const late = items?.filter((x) => isLate(x, now)).length ?? 0
  // Counted the way the overview and head office count: what is fixed and only waits for a yes is no longer open.
  const left = items?.filter((x) => isOpen(x.status)).length ?? 0
  const check = items?.filter((x) => laneOf(x.status) === 'check').length ?? 0
  const closed = items?.filter((x) => x.status === 'closed').length ?? 0
  const sum = [t(`${left} open`, `${left} खुली`), late ? t(`${late} late`, `${late} देर से`) : null, wide && check ? t(`${check} to be confirmed`, `${check} की पुष्टि बाकी`) : null, closed ? t(`${closed} closed today`, `आज ${closed} बंद`) : null].filter(Boolean).join(', ')
  const title = me.active.role === 'supervisor' ? t('Board', 'बोर्ड') : t('Complaints', 'शिकायतें')
  const raise = me.can('ticket.raise')

  return (
    <div className="flex items-start">
      <div className="min-w-0 flex-1" style={{ '--panel': open && !roomy ? PANEL : '0px' } as CSSProperties}>
        <Page
          wide
          title={title}
          sub={list ? undefined : <span className="block truncate" title={sum}>{items ? sum : '\u00a0'}</span>}
          actions={
            wide ? (
              <>
                <Segmented className="w-56" label={t('View', 'कैसे देखें')} value={list ? 'list' : 'board'} onChange={setView} options={[{ value: 'board', label: <span className="flex items-center gap-1.5"><Kanban size={17} weight="bold" aria-hidden />{t('Board', 'बोर्ड')}</span> }, { value: 'list', label: <span className="flex items-center gap-1.5"><ListMagnifyingGlass size={17} weight="bold" aria-hidden />{t('All', 'सभी')}</span> }]} />
                {raise && <ButtonLink to={`${base}/complaints/new`} icon={Plus}>{t('New complaint', 'नई शिकायत')}</ButtonLink>}
              </>
            ) : (
              <>
                {list && <IconButton icon={Kanban} label={t('Back to the board', 'बोर्ड पर वापस')} onClick={() => setView('board')} />}
                <TopActions />
              </>
            )
          }
        >
          {!wide && !list && (
            <div className="flex gap-2.5">
              {raise && <ButtonLink to={`${base}/complaints/new`} icon={Plus} className="flex-1">{t('New complaint', 'नई शिकायत')}</ButtonLink>}
              <Button tone="slab" icon={MagnifyingGlass} onClick={() => setView('list')}>{t('Search', 'खोजें')}</Button>
            </div>
          )}
          {list ? (
            <BoardList open={open} onOpen={show} />
          ) : (
            <Await query={board} skeleton={<BoardSkeleton wide={wide} />}>
              {(d) => {
                const lanes = intoLanes(d.items)
                if (!wide) return <BoardPhone lanes={lanes} lane={lane} onLane={(l) => setParams(l === 'new' ? {} : { status: l }, { replace: true })} onOpen={show} onGive={setGiving} />
                const strip = people ? <CrewStrip people={people} carrying={carry.carrying} over={carry.over} only={only} onOnly={setOnly} /> : <Skeleton className="h-16" />
                return <BoardColumns strip={strip} lanes={lanes} open={open} only={only} carrying={carry.carrying} onOpen={(x) => show(open === x.id ? null : x)} onGive={setGiving} onGrab={triage ? carry.grab : undefined} />
              }}
            </Await>
          )}
        </Page>
      </div>
      {wide && <Suspense><TicketPanel id={open} over={!roomy} onClose={() => show(null)} /></Suspense>}
      <AssignSheet ticket={giving} onClose={() => setGiving(null)} />
      {carry.layer((x) => <BoardCard ticket={x} carried onOpen={() => {}} />)}
    </div>
  )
}

function BoardSkeleton({ wide }: { wide: boolean }) {
  if (!wide) return <div className="space-y-3"><Skeleton className="h-13" />{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>
  return (
    <div className="space-y-5">
      <Skeleton className="h-16" />
      <div className="grid grid-cols-4 gap-6">{[3, 4, 1, 2].map((n, i) => <div key={i} className="space-y-3"><Skeleton className="h-6 w-28" />{Array.from({ length: n }, (_, k) => <Skeleton key={k} className="h-28" />)}</div>)}</div>
    </div>
  )
}
