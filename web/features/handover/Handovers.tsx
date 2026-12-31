import { CheckCircle, Key, Kanban, Plus, Table as TableIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { plural } from '@shared/money'
import { fmtDate } from '@shared/time'
import { TopActions } from '@/app/Shell'
import { useAsLeft } from '@/app/asLeft'
import { useMe } from '@/app/me'
import { useApi, useScope } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useMedia, useStored, useWide } from '@/lib/hooks'
import { useSearchBox } from '@/lib/nav'
import { Button, IconButton } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Chips, SearchInput, Select } from '@/ui/Form'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Segmented } from '@/ui/Segmented'
import { Rows, Section } from '@/ui/Surface'
import { Table, type Column } from '@/ui/Table'
import { useHandovers, useQuiet, type Show } from './data'
import { Family, Where } from './Family'
import { HandoverSheet } from './HandoverSheet'
import { PlanSheet, type Place } from './PlanSheet'
import { Punch } from './Punch'
import { byUrgency, keysWords, lateWords, stageTitle, stages, stuckFor, type Handover, type StageId } from './words'

/** Head office across its societies, or one society's own office. Flats on their way from the builder's keys to a family's. */
export function Handovers() {
  const me = useMe()
  const scope = useScope()
  return me.active.role === 'hq' && !scope ? <Across /> : <Office societies={null} />
}

function Across() {
  const api = useApi()
  const q = useQuery(api.org.admins.queryOptions())
  // Societies still being set up are where keys are being given, so they are offered first.
  const places = useMemo(() => [...(q.data ?? [])].sort((a, b) => Number(a.status === 'live') - Number(b.status === 'live')).map((s): Place => ({ id: s.societyId, name: s.society })), [q.data])
  return <Office societies={places} />
}

function Office({ societies }: { societies: Place[] | null }) {
  const api = useApi()
  const wide = useWide()
  const [id, setId] = useQuiet('id')
  const [society, setSociety] = useQuiet('society')
  const [plan, setPlan] = useQuiet('plan')
  const [asked, ask] = useQuiet('show')
  const show: Show = asked === 'done' ? 'done' : 'open'
  const { text, setText, query: search } = useSearchBox()
  const [view, setView] = useStored<'board' | 'table'>('handover-view', 'board')
  const [editing, setEditing] = useState<Handover | null>(null)
  const { query, items, counts } = useHandovers({ societyId: societies ? (society ?? undefined) : undefined, show, search })
  // A link names a flat and does not say where it stands: it may be finished by now, or further down than the first hundred.
  const one = useQuery(api.org.handovers.queryOptions({ id: id ?? '', show: 'all' }, { enabled: id !== null })).data?.items[0]
  const open = items.find((h) => h.id === id) ?? (one?.id === id ? one : null)
  const many = societies !== null && new Set(items.map((h) => h.societyId)).size > 1
  const looking = Boolean(search || society)

  const list = (
    <Await
      query={query}
      skeleton={wide && view === 'board' ? <BoardSkeleton /> : <SkeletonRows rows={6} />}
      isEmpty={() => !items.length}
      empty={
        <div className="card">
          {show === 'done' && !looking ? (
            <Empty icon={CheckCircle} title="None finished yet">A flat moves here when all twelve steps are ticked.</Empty>
          ) : looking ? (
            <Empty icon={Key} title="No flat matches" action={<Button tone="slab" onClick={() => { setText(''); setSociety(null) }}>Show every flat</Button>}>Try the flat number or part of the owner's name.</Empty>
          ) : (
            <Empty icon={Key} title="No keys to hand over" action={<Button icon={Plus} onClick={() => setPlan('')}>Plan a handover</Button>}>Add a flat with its owner and the day the keys are due, and its checklist starts by itself.</Empty>
          )}
        </div>
      }
    >
      {() => (show === 'done' ? <AsTable items={items} society={many} onOpen={setId} open={id} done /> : wide ? <Desk items={items} view={view} society={many} onOpen={setId} open={id} /> : <Phone items={items} society={many} onOpen={setId} />)}
    </Await>
  )

  return (
    <Page
      wide
      title="Handovers"
      sub={counts && `${plural(counts.open, 'flat')} on the way${counts.soon ? `, ${counts.soon} due keys within 15 days` : ''}`}
      actions={
        <>
          {wide ? <Button icon={Plus} onClick={() => setPlan('')}>Plan a handover</Button> : <IconButton icon={Plus} label="Plan a handover" tone="slab" onClick={() => setPlan('')} />}
          {societies && <TopActions />}
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <Segmented<Show> label="Show" value={show} onChange={(v) => ask(v === 'done' ? v : null)} options={[{ value: 'open', label: 'On the way' }, { value: 'done', label: 'Finished' }]} className="w-full min-[560px]:w-64" />
        <SearchInput value={text} onChange={setText} placeholder="Flat or owner" className="min-w-0 flex-1 basis-40 min-[900px]:max-w-72" />
        {societies && societies.length > 1 && (
          <Select aria-label="Society" value={society ?? ''} onChange={(e) => setSociety(e.target.value || null)} className="!w-auto max-w-full flex-1 basis-40 min-[900px]:flex-none">
            <option value="">All societies</option>
            {societies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        )}
        {wide && show === 'open' && (
          <span className="ml-auto flex rounded-xl bg-slab p-1" role="group" aria-label="Layout">
            {([['board', Kanban, 'By stage'], ['table', TableIcon, 'As a table']] as const).map(([v, I, label]) => (
              <button key={v} type="button" aria-pressed={view === v} aria-label={label} title={label} onClick={() => setView(v)} className={cx('grid h-10 w-12 place-items-center rounded-lg', view === v ? 'bg-[light-dark(#fff,#3b4a43)] text-ink' : 'text-ink-2 hover:text-ink')}><I size={21} weight={view === v ? 'fill' : 'regular'} aria-hidden /></button>
            ))}
          </span>
        )}
      </div>
      {list}
      {query.hasNextPage && <Button tone="slab" full busy={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>Show the next hundred</Button>}
      <HandoverSheet handover={open} onClose={() => setId(null)} onEdit={setEditing} society={societies !== null} />
      <PlanSheet open={plan !== null || Boolean(editing)} editing={editing} societies={societies} start={plan || society} onClose={() => { setPlan(null); setEditing(null) }} />
    </Page>
  )
}

/** The families waiting on us, however far along they are. This is the list to ring through. */
function Waiting({ items, society, onOpen, wide }: { items: Handover[]; society: boolean; onOpen: (id: string) => void; wide: boolean }) {
  const [all, setAll] = useState(false)
  if (!items.length) return null
  const shown = all || items.length <= 6 ? items : items.slice(0, 5)
  return (
    <Section title={<>{plural(items.length, 'family is', 'families are')} waiting on us</>} action={<p className="hidden t-small text-ink-2 sm:block">Longest first. Call, then tick what you settled.</p>}>
      <Rows className="!shadow-[0_0_0_1.5px_var(--stop)]">
        {shown.map((h) => <Family key={h.id} handover={h} society={society} onOpen={onOpen} wide={wide} />)}
        {shown.length < items.length && <li><button type="button" onClick={() => setAll(true)} className="min-h-12 w-full px-4 text-left font-[640] text-enamel-text hover:bg-slab/50">Show all {items.length}</button></li>}
      </Rows>
    </Section>
  )
}

interface ListProps {
  items: Handover[]
  society: boolean
  onOpen: (id: string) => void
  open?: string | null
}

function Desk({ items, view, ...rest }: ListProps & { view: 'board' | 'table' }) {
  const sorted = useMemo(() => [...items].sort(byUrgency), [items])
  const waiting = sorted.filter((h) => stuckFor(h) !== null)
  // Four columns that can be read need this much. In a narrower window the same stages stand under one another, as on a phone.
  const roomy = useMedia('(min-width: 1180px)')
  if (view === 'board' && !roomy) return <Phone items={items} society={rest.society} onOpen={rest.onOpen} />
  return (
    <div className="space-y-7">
      <Waiting items={waiting} society={rest.society} onOpen={rest.onOpen} wide />
      {view === 'table' ? <AsTable items={sorted} {...rest} /> : <Board items={sorted} {...rest} />}
    </div>
  )
}

const COLUMN = 14
/** Four stages side by side. An empty one steps back to give the others its room. */
function Board({ items, society, onOpen }: ListProps) {
  const [more, setMore] = useState<StageId[]>([])
  const columns = stages.map((s) => ({ ...s, list: items.filter((h) => h.stage === s.id) }))
  return (
    <div className="grid items-start gap-4" style={{ gridTemplateColumns: columns.map((c) => (c.list.length ? 'minmax(0, 1fr)' : 'minmax(0, 0.6fr)')).join(' ') }}>
      {columns.map((c) => {
        const shown = more.includes(c.id) ? c.list : c.list.slice(0, COLUMN)
        return (
          <section key={c.id} aria-label={c.title} className="min-w-0">
            <header className="sticky top-[calc(4rem+var(--strip,0px))] z-10 border-t-[3px] border-ink bg-paper px-1 pb-2.5 pt-2">
              <h2 className="flex items-baseline justify-between gap-2 t-heading"><span className="truncate">{c.title}</span><span className="font-[500] text-ink-3 t-num">{c.list.length}</span></h2>
              <p className="truncate t-small text-ink-2">{c.about}</p>
            </header>
            {c.list.length ? (
              <ul className="card ruled overflow-clip">
                {shown.map((h) => <Family key={h.id} handover={h} society={society} onOpen={onOpen} />)}
                {shown.length < c.list.length && <li><button type="button" onClick={() => setMore([...more, c.id])} className="min-h-12 w-full px-4 text-left font-[640] text-enamel-text hover:bg-slab/50">{c.list.length - shown.length} more</button></li>}
              </ul>
            ) : <p className="px-1 t-label text-ink-2">{c.none}</p>}
          </section>
        )
      })}
    </div>
  )
}

/** One stage under another, nearest to the keys first, with a row of chips to jump to one. */
function Phone({ items, society, onOpen }: ListProps) {
  const [only, setOnly] = useAsLeft<StageId | 'late' | 'all'>('handover stage', 'all')
  const sorted = useMemo(() => [...items].sort(byUrgency), [items])
  const waiting = sorted.filter((h) => stuckFor(h) !== null)
  const order: StageId[] = ['day', 'ready', 'settle', 'prepare']
  const groups = order.map((s) => ({ ...stages.find((x) => x.id === s)!, list: sorted.filter((h) => h.stage === s) }))
  const chosen = only === 'late' && !waiting.length ? 'all' : only
  return (
    <div className="space-y-6">
      <Chips scroll label="Stage" value={chosen} onChange={(v) => setOnly(v)} options={[{ value: 'all' as const, label: 'Everyone', count: items.length }, ...(waiting.length ? [{ value: 'late' as const, label: 'Waiting on us', count: waiting.length }] : []), ...groups.filter((g) => g.list.length).map((g) => ({ value: g.id, label: g.title, count: g.list.length }))]} />
      {(chosen === 'all' || chosen === 'late') && <Waiting items={waiting} society={society} onOpen={onOpen} wide={false} />}
      {/* Whoever is waiting has been listed already. Meeting the same family twice makes a caller lose the place. */}
      {groups.map((g) => ({ ...g, list: chosen === 'all' ? g.list.filter((h) => !waiting.includes(h)) : g.list })).filter((g) => g.list.length && (chosen === 'all' || chosen === g.id)).map((g) => <Stage key={g.id} title={g.title} list={g.list} society={society} onOpen={onOpen} />)}
    </div>
  )
}
function Stage({ title, list, society, onOpen }: { title: string; list: Handover[]; society: boolean; onOpen: (id: string) => void }) {
  const [shown, setShown] = useState(20)
  return (
    <Section title={title} count={list.length}>
      <Rows>{list.slice(0, shown).map((h) => <Family key={h.id} handover={h} society={society} onOpen={onOpen} />)}</Rows>
      {shown < list.length && <Button tone="slab" full className="mt-2.5" onClick={() => setShown(shown + 40)}>{list.length - shown} more</Button>}
    </Section>
  )
}

const columnsOf = (society: boolean, done: boolean): Column<Handover>[] => [
  { key: 'unit', head: 'Flat', cell: (h) => <Plate label={h.unit} size="s" />, sort: (h) => `${h.society}${h.unit.padStart(12)}`, phone: 'title' },
  { key: 'owner', head: 'Owner', cell: (h) => <span className="font-[620]">{h.ownerName}</span>, sort: (h) => h.ownerName },
  ...(society ? [{ key: 'society', head: 'Society', cell: (h: Handover) => <Where handover={h} />, sort: (h: Handover) => h.society }] : []),
  { key: 'keys', head: 'Keys', cell: (h) => <span className="whitespace-nowrap">{keysWords(h, true)}</span>, sort: (h) => h.possessionOn, phone: 'end' },
  ...(done
    ? [{ key: 'finished', head: 'Finished', cell: (h: Handover) => (h.completedOn ? <span className="whitespace-nowrap">{fmtDate(h.completedOn)}</span> : ''), sort: (h: Handover) => h.completedOn }]
    : ([
        { key: 'stage', head: 'Stage', cell: (h) => <span className="whitespace-nowrap">{stageTitle(h.stage)}</span>, sort: (h) => stages.findIndex((s) => s.id === h.stage), phone: 'hide' },
        { key: 'next', head: 'Next', cell: (h) => <span className="line-clamp-2 leading-snug">{(h.steps.find((s) => s.late) ?? h.next)?.label}</span> },
        { key: 'late', head: 'Waiting on us', cell: (h) => <Late days={stuckFor(h)} />, sort: (h) => stuckFor(h) },
      ] satisfies Column<Handover>[])),
  { key: 'steps', head: 'Steps', cell: (h) => <Punch handover={h} />, sort: (h) => h.done },
  { key: 'call', head: '', cell: (h) => <CallButton phone={h.ownerPhone} name={h.ownerName} className="!size-9" />, phone: 'hide' },
]
const Late = ({ days }: { days: number | null }) => (days === null ? <span className="text-ink-3">No</span> : <span className="whitespace-nowrap font-[680] text-stop-text">{lateWords(days)}</span>)

function AsTable({ items, society, onOpen, open, done = false }: ListProps & { done?: boolean }) {
  const columns = useMemo(() => columnsOf(society, done), [society, done])
  return <Table rows={items} columns={columns} rowKey={(h) => h.id} onRow={(h) => onOpen(h.id)} selected={open} initialSort={done ? { key: 'finished', dir: -1 } : { key: 'late', dir: -1 }} />
}

const BoardSkeleton = () => (
  <div className="grid grid-cols-4 gap-4" aria-hidden>
    {[3, 2, 1, 3].map((n, i) => <div key={i} className="space-y-3"><Skeleton className="h-12" />{Array.from({ length: n }, (_, k) => <Skeleton key={k} className="h-28" />)}</div>)}
  </div>
)
