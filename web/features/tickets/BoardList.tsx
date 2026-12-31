import { DownloadSimple, FunnelSimple, MagnifyingGlass, X } from '@phosphor-icons/react'
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { CATEGORIES } from '@shared/catalog'
import { plural } from '@shared/money'
import { dateHi, fmtDate, istDay, istMonth } from '@shared/time'
import { isOpen, OPEN_STATUSES, PRIORITIES, TICKET_STATUSES, type Priority, type TicketStatus } from '@shared/tickets'
import { useAsLeft } from '@/app/asLeft'
import { useMe } from '@/app/me'
import { useAct, useApi, useApiClient, type In } from '@/lib/api'
import { now as clock } from '@/lib/clock'
import { cx } from '@/lib/cx'
import { download } from '@/lib/download'
import { useMedia, useSettled, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Chips, Field, Input, SearchInput, Select, Switch } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Table, type Column, type Order } from '@/ui/Table'
import { CategoryIcon, priorityWords, statusWords } from './face'
import { LANES } from './board'
import { placeHi } from '@/features/gate/placeWords'
import { TimeLeft } from './TimeLeft'
import { jobTitle } from './jobWords'
import { firstOf, type Item } from './words'

const groups = {
  all: { has: [] as TicketStatus[], en: 'All', hi: 'सभी' },
  open: { has: [...OPEN_STATUSES], en: 'Open', hi: 'खुली' },
  ...Object.fromEntries(LANES.map((l) => [l.id, { has: [...l.has], en: l.en, hi: l.hi }])),
  closed: { has: ['closed'] as TicketStatus[], en: 'Closed', hi: 'बंद' },
  cancelled: { has: ['cancelled'] as TicketStatus[], en: 'Cancelled', hi: 'रद्द' },
} as Record<string, { has: TicketStatus[]; en: string; hi: string }>

const FILTERS = ['status', 'q', 'category', 'priority', 'who', 'unit', 'lateOnly', 'defect', 'from', 'to'] as const
type Filter = (typeof FILTERS)[number]
/** An address with any of these is asking for the list, not the board. A plain `?status=new` is the board's own first column. */
export const wantsList = (q: URLSearchParams): boolean => q.get('view') === 'list' || FILTERS.some((f) => f !== 'status' && q.has(f)) || (q.has('status') && !LANES.some((l) => l.id === q.get('status')))

/** Every filter lives in the address, so a link from a report or a colleague opens exactly what they saw. */
function useFilters() {
  const [params, setParams] = useSearchParams()
  const get = (k: Filter) => params.get(k) ?? ''
  const set = (next: Partial<Record<Filter, string>>) =>
    setParams(
      (now) => {
        const q = new URLSearchParams(now)
        q.set('view', 'list')
        for (const [k, v] of Object.entries(next)) if (v) q.set(k, v); else q.delete(k)
        return q
      },
      { replace: true },
    )
  const status = get('status')
  const input: In['tickets']['list'] = {
    status: groups[status]?.has ?? (TICKET_STATUSES.includes(status as TicketStatus) ? [status as TicketStatus] : []),
    search: get('q'), category: get('category') || undefined, priority: (PRIORITIES.includes(get('priority') as Priority) ? get('priority') : undefined) as Priority | undefined,
    assigneeId: get('who') === 'nobody' ? null : get('who') || undefined, unitId: get('unit') || undefined, lateOnly: Boolean(get('lateOnly')), defectOnly: Boolean(get('defect')), from: get('from') || undefined, to: get('to') || undefined,
  }
  const used = FILTERS.filter((f) => f !== 'status' && f !== 'q' && get(f)).length
  // A link may name one exact status. The chip that means the same lights up.
  const chip = groups[status] ? status : status ? (Object.keys(groups).find((k) => groups[k]!.has.length === 1 && groups[k]!.has[0] === status) ?? '') : 'all'
  return { get, set, input, status: chip, used, clear: () => set(Object.fromEntries(FILTERS.map((f) => [f, '']))) }
}

/** Everything there has ever been, to search, narrow down and take away as a spreadsheet. */
export function BoardList({ open, onOpen }: { open: string | null; onOpen: (x: Item) => void }) {
  const client = useApiClient()
  const me = useMe()
  const words = useWords()
  const { t } = words
  const wide = useWide()
  const f = useFilters()
  const [text, setText] = useState(f.get('q'))
  const settled = useSettled(text, 250)
  const [more, setMore] = useState(false)
  const [take, setTake] = useState(false)
  useEffect(() => {
    if (settled !== f.get('q')) f.set({ q: settled })
  }, [settled]) // eslint-disable-line react/exhaustive-deps
  const [order, setOrder] = useAsLeft<Order>('complaints order', { key: 'raised', dir: -1 })
  const input = { ...f.input, sort: order.key as In['tickets']['list']['sort'], down: order.dir < 0 }
  const q = useInfiniteQuery({
    queryKey: [['tickets', 'list'], { input, type: 'pages' }],
    queryFn: ({ pageParam }) => client.tickets.list.query({ ...input, page: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.more ? all.length : undefined),
    placeholderData: keepPreviousData,
  })
  const rows = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data])
  const total = q.data?.pages[0]?.total ?? 0
  // Between one screen and two, the open complaint takes the room of the columns it answers itself.
  const between = useMedia('(min-width: 1360px) and (max-width: 1699px)')
  const tight = open !== null && between
  const columns = useMemo(() => columnsFor(t).filter((c) => !tight || (c.key !== 'who' && c.key !== 'raised')), [t, tight])
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchInput className="min-w-0 flex-1 basis-60" value={text} onChange={setText} placeholder={t('Flat, name, number or problem', 'फ्लैट, नाम, नंबर या दिक्कत')} />
        <Button tone={f.used ? 'enamel' : 'slab'} icon={FunnelSimple} onClick={() => setMore(true)}>{f.used ? t(plural(f.used, 'filter'), `${f.used} फ़िल्टर`) : t('Filter', 'फ़िल्टर')}</Button>
        {me.can('society.dashboard') && wide && <Button tone="slab" icon={DownloadSimple} onClick={() => setTake(true)}>{t('Download', 'डाउनलोड')}</Button>}
      </div>
      <Chips<string> scroll={!wide || tight} label={t('Status', 'स्थिति')} value={f.status} onChange={(v) => f.set({ status: v === 'all' ? '' : v })} options={Object.entries(groups).map(([value, g]) => ({ value, label: t(g.en, g.hi) }))} />
      <Await query={q} skeleton={<SkeletonRows rows={8} />}>
        {() => (
          <div className={cx('transition-opacity duration-100', q.isPlaceholderData && 'opacity-60')}>
            <div className="mb-2 flex flex-wrap items-center gap-2 px-1">
              <p className="mr-1 text-ink-2 t-label" aria-live="polite">{rows.length < total ? t(`Showing ${rows.length} of ${plural(total, 'complaint')}`, `${total} में से ${rows.length} शिकायतें`) : t(plural(total, 'complaint'), `${total} शिकायतें`)}</p>
              <Narrowed filters={f} rows={rows} />
            </div>
            <Table rows={rows} columns={columns} order={order} onOrder={setOrder} rowKey={(x) => x.id} selected={open} onRow={onOpen} limit={400} empty={<div className="card"><Empty icon={MagnifyingGlass} title={t('Nothing matches', 'कुछ नहीं मिला')} action={<Button tone="slab" icon={X} onClick={() => { setText(''); f.clear() }}>{t('Clear the filters', 'फ़िल्टर हटाएं')}</Button>}>{t('Try fewer words, or another status.', 'कम शब्द या दूसरी स्थिति चुनें।')}</Empty></div>} />
            {q.hasNextPage && <Button tone="slab" full className="mt-3" busy={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{t(`Show more of ${total}`, `${total} में से और दिखाएं`)}</Button>}
          </div>
        )}
      </Await>
      <FilterSheet open={more} onClose={() => setMore(false)} filters={f} />
      <TakeSheet open={take} onClose={() => setTake(false)} from={f.get('from')} to={f.get('to')} />
    </div>
  )
}

type Say = (en: string, hi: string) => string
const columnsFor = (t: Say): Column<Item>[] => [
  { key: 'title', head: t('Problem', 'दिक्कत'), phone: 'title', sort: (x) => x.title, cell: (x) => <Problem ticket={x} /> },
  { key: 'where', head: t('Where', 'कहां'), sort: (x) => x.unit ?? x.place, cell: (x) => (x.unit ? <Plate label={x.unit} size="s" /> : <span className="block [overflow-wrap:anywhere] min-[900px]:min-w-20">{t(x.place, placeHi(x.place))}</span>), width: '9.5rem' },
  { key: 'status', head: t('Status', 'स्थिति'), sort: (x) => TICKET_STATUSES.indexOf(x.status), cell: (x) => <Status bare tone={statusWords[x.status].tone} live={statusWords[x.status].live}>{x.status === 'new' ? t('New', 'नई') : x.status === 'resolved' ? t('To confirm', 'पुष्टि बाकी') : t(statusWords[x.status].en, statusWords[x.status].hi)}</Status> },
  { key: 'who', head: t('With', 'किसके पास'), sort: (x) => x.assignee?.name ?? null, cell: (x) => (x.assignee ? <span className="flex items-center gap-2"><Avatar name={x.assignee.name} size={24} />{firstOf(x.assignee.name)}</span> : <span className="text-ink-3">{t('Nobody', 'कोई नहीं')}</span>) },
  { key: 'raised', head: t('Raised', 'दर्ज'), room: 46, sort: (x) => x.createdAt.getTime(), align: 'right', phone: 'hide', cell: (x) => <span className="whitespace-nowrap">{t(fmtDate(x.createdAt), dateHi(fmtDate(x.createdAt)))}</span> },
  { key: 'time', head: t('Time', 'समय'), sort: (x) => x.dueAt.getTime(), align: 'right', phone: 'end', width: '7.5rem', cell: (x) => (x.status === 'cancelled' ? null : <TimeLeft ticket={x} bar={false} />) },
]

function Problem({ ticket: x }: { ticket: Item }) {
  const { t } = useWords()
  const { main, more } = jobTitle(x, t)
  const urgent = isOpen(x.status) && (x.priority === 'emergency' || x.priority === 'high')
  return (
    <span className="flex min-w-0 items-start gap-2.5 min-[900px]:min-w-36">
      <CategoryIcon id={x.category} size={20} className="mt-px shrink-0 text-ink-2" />
      <span className="min-w-0">
        <span className="font-[620] [overflow-wrap:anywhere]">{main}</span>
        <span className="ml-1.5 whitespace-nowrap text-ink-3 t-small t-num">#{x.number}</span>
        {urgent && <span className={cx('ml-1.5 whitespace-nowrap font-[650] t-small', x.priority === 'emergency' ? 'text-stop-text' : 'text-bay-text')}>{t(priorityWords[x.priority].en, priorityWords[x.priority].hi)}</span>}
        {x.defect && <span className="ml-1.5 whitespace-nowrap text-ink-3 t-small">{t('Builder pays', 'बिल्डर का')}</span>}
        {more && <span className="block font-[500] text-ink-2 t-small [overflow-wrap:anywhere]">{more}</span>}
      </span>
    </span>
  )
}

/** What the list is narrowed down to, in words, each with a way to drop it. A link from a report may have set these. */
function Narrowed({ filters: f, rows }: { filters: ReturnType<typeof useFilters>; rows: Item[] }) {
  const { t } = useWords()
  const p = priorityWords[f.get('priority') as Priority]
  const kind = CATEGORIES.find((c) => c.id === f.get('category'))
  const who = f.get('who')
  const set: [Filter, string | false | undefined][] = [
    ['lateOnly', f.get('lateOnly') && t('Late', 'देर वाली')],
    ['defect', f.get('defect') && t('Construction defects', 'निर्माण की खराबी')],
    ['category', kind && t(kind.en, kind.hi)],
    ['priority', p && t(p.en, p.hi)],
    ['who', who && (who === 'nobody' ? t('With nobody yet', 'अभी किसी के पास नहीं') : t(`With ${rows.find((x) => x.assignee?.id === who)?.assignee?.name ?? 'one person'}`, `${rows.find((x) => x.assignee?.id === who)?.assignee?.name ?? 'एक व्यक्ति'} के पास`))],
    ['unit', f.get('unit') && t(`Flat ${rows.find((x) => x.unitId === f.get('unit'))?.unit ?? ''}`.trim(), `फ्लैट ${rows.find((x) => x.unitId === f.get('unit'))?.unit ?? ''}`.trim())],
    ['from', f.get('from') && t(`From ${fmtDate(f.get('from'))}`, `${dateHi(fmtDate(f.get('from')))} से`)],
    ['to', f.get('to') && t(`To ${fmtDate(f.get('to'))}`, `${dateHi(fmtDate(f.get('to')))} तक`)],
  ]
  return set.map(([key, words]) => words && (
    <button key={key} type="button" onClick={() => f.set({ [key]: '' })} aria-label={t(`${words}, remove this filter`, `${words}, यह फ़िल्टर हटाएं`)} className="flex min-h-9 items-center gap-1.5 rounded-full bg-enamel-soft pl-3.5 pr-2.5 text-enamel-text transition-transform duration-100 t-label active:scale-95 max-[899px]:min-h-11">
      {words}
      <X size={14} weight="bold" aria-hidden />
    </button>
  ))
}

function FilterSheet({ open, onClose, filters: f }: { open: boolean; onClose: () => void; filters: ReturnType<typeof useFilters> }) {
  const api = useApi()
  const { t } = useWords()
  const staff = useQuery(api.team.staff.queryOptions(undefined, { enabled: open }))
  const crew = [...new Map((staff.data?.items ?? []).filter((p) => p.role === 'technician' || p.role === 'supervisor').map((p) => [p.userId, p.name])).entries()].sort((a, b) => a[1].localeCompare(b[1]))
  return (
    <Sheet open={open} onClose={onClose} title={t('Filter', 'फ़िल्टर')} footer={<div className="grid grid-cols-2 gap-3"><Button tone="slab" onClick={f.clear}>{t('Clear all', 'सब हटाएं')}</Button><Button onClick={onClose}>{t('Show them', 'दिखाएं')}</Button></div>}>
      <div className="space-y-5 pb-2">
        <Field label={t('Kind', 'किस तरह की')}><Select value={f.get('category')} onChange={(e) => f.set({ category: e.target.value })}><option value="">{t('Any', 'कोई भी')}</option>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{t(c.en, c.hi)}</option>)}</Select></Field>
        <Field label={t('With', 'किसके पास')}><Select value={f.get('who')} onChange={(e) => f.set({ who: e.target.value })}><option value="">{t('Anybody', 'कोई भी')}</option><option value="nobody">{t('Nobody yet', 'अभी कोई नहीं')}</option>{crew.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select></Field>
        <Field label={t('Priority', 'प्राथमिकता')}><Chips<string> label={t('Priority', 'प्राथमिकता')} value={f.get('priority')} onChange={(p) => f.set({ priority: f.get('priority') === p ? '' : p })} options={PRIORITIES.toReversed().map((p) => ({ value: p, label: t(priorityWords[p].en, priorityWords[p].hi) }))} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Raised from', 'इस दिन से')}><Input type="date" value={f.get('from')} max={f.get('to') || istDay(clock())} onChange={(e) => f.set({ from: e.target.value })} className="px-3" /></Field>
          <Field label={t('To', 'इस दिन तक')}><Input type="date" value={f.get('to')} min={f.get('from')} max={istDay(clock())} onChange={(e) => f.set({ to: e.target.value })} className="px-3" /></Field>
        </div>
        <div className="card ruled px-4">
          <Switch checked={Boolean(f.get('lateOnly'))} onChange={(v) => f.set({ lateOnly: v ? '1' : '' })} label={t('Only late ones', 'सिर्फ़ देर वाली')} />
          <Switch checked={Boolean(f.get('defect'))} onChange={(v) => f.set({ defect: v ? '1' : '' })} label={t('Only construction defects', 'सिर्फ़ निर्माण की खराबी')} />
        </div>
      </div>
    </Sheet>
  )
}

/** A spreadsheet of every complaint raised between two days. */
function TakeSheet({ open, onClose, from: f0, to: t0 }: { open: boolean; onClose: () => void; from: string; to: string }) {
  const { t } = useWords()
  return (
    <Sheet open={open} onClose={onClose} title={t('Download complaints', 'शिकायतें डाउनलोड करें')} sub={t('A spreadsheet that opens in Excel.', 'एक्सेल में खुलने वाली शीट।')} width={440}>
      <TakeForm first={f0} last={t0} onClose={onClose} />
    </Sheet>
  )
}
function TakeForm({ first, last, onClose }: { first: string; last: string; onClose: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const today = istDay(clock())
  const [from, setFrom] = useState(first || `${istMonth(clock())}-01`)
  const [to, setTo] = useState(last || today)
  const csv = useAct(api.reports.csv.mutationOptions(), {
    done: (out) => (out.more ? t(`The first ${out.rows} are in the file. Choose fewer days for the rest.`, `फ़ाइल में पहली ${out.rows} हैं। बाकी के लिए कम दिन चुनें।`) : t(`${plural(out.rows, 'complaint')} saved`, `${out.rows} शिकायतें सेव हुईं`)),
    onDone: (out) => {
      // The server marks the file for Excel already, and `download` would mark it again.
      download(out.filename, out.text.replace(/^\uFEFF/, ''))
      onClose()
    },
  })
  return (
    <div className="space-y-5 pb-2">
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('From', 'से')}><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="px-3" /></Field>
        <Field label={t('To', 'तक')}><Input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} className="px-3" /></Field>
      </div>
      <Button size="l" full icon={DownloadSimple} busy={csv.busy} disabled={!from || !to} onClick={() => void csv.run({ report: 'tickets', from, to })}>{t('Download', 'डाउनलोड')}</Button>
    </div>
  )
}
