import { BellRinging, CheckCircle, HandCoins, MagnifyingGlass } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { AGE_BUCKETS } from '@shared/billing'
import { fmtPhone } from '@shared/format'
import { plural, rupees } from '@shared/money'
import { fmtDate, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useGo, useParam, useSearchBox } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Bars } from '@/ui/charts'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Chips } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Table, type Column } from '@/ui/Table'
import { Filters } from './Filters'
import { canRemind, RemindSheet } from './RemindSheet'
import { Walk } from './Walk'
import { whomToAsk, type Owing } from './words'

const tones = ['plain', 'bay', 'bay', 'stop', 'stop'] as const

/** A flat may have changed hands with a bill open. Whoever had it then is the one who owes it. */
function Whom({ owing: u }: { owing: Owing }) {
  const who = whomToAsk(u)
  return (
    <span className="block leading-snug min-[900px]:min-w-44">
      <span className="[overflow-wrap:anywhere]">{who?.name ?? <span className="text-ink-3">Nobody on record</span>}</span>
      {who?.phone && <span className="block t-small text-ink-3 t-num max-[899px]:hidden">{fmtPhone(who.phone)}</span>}
      {u.left && <span className="block t-small text-ink-3 [overflow-wrap:anywhere]">{u.billedTo ? `Before them: ${u.left.name}` : u.left.leftOn ? `Left on ${fmtDate(u.left.leftOn)}` : 'Has left'}</span>}
    </span>
  )
}

const columns: Column<Owing>[] = [
  { key: 'unit', head: 'Flat', sort: (u) => u.unit, cell: (u) => <Plate label={u.unit} size="s" />, phone: 'title' },
  { key: 'to', head: 'Billed to', sort: (u) => whomToAsk(u)?.name ?? null, cell: (u) => <Whom owing={u} /> },
  { key: 'owes', head: 'Owes', align: 'right', sort: (u) => u.outstandingPaise, cell: (u) => <span className="font-[680] t-num">{rupees(u.outstandingPaise)}</span>, phone: 'end' },
  {
    key: 'age', head: 'How old', sort: (u) => u.daysLate,
    cell: (u) => (u.daysLate ? <Status tone={u.bucket > 2 ? 'stop' : 'bay'} bare>{plural(u.daysLate, 'day')} late</Status> : <span className="text-ink-2">Due {fmtDate(u.oldestDueOn)}</span>),
  },
  { key: 'told', head: 'Last reminded', room: 46, sort: (u) => u.remindedAt?.getTime() ?? 0, cell: (u) => (u.checkingPaise ? <span className="font-[600] text-bay-text">Says {rupees(u.checkingPaise)} is paid</span> : <span className="text-ink-2">{u.remindedAt ? <><span className="min-[900px]:hidden">Reminded </span>{istDay(u.remindedAt) === istDay() ? 'Today' : fmtDate(u.remindedAt)}</> : u.overduePaise ? <>Never<span className="min-[900px]:hidden"> reminded</span></> : ''}</span>) },
]

const remindColumn = (onRemind: (u: Owing) => void): Column<Owing> => ({ key: 'act', head: '', align: 'right', cell: (u) => canRemind(u) && <RemindOne onClick={() => onRemind(u)} unit={u.unit} /> })

/** Who owes, the oldest first. A neighbour is reminded, kindly and at most once a day, and never threatened with anything. */
export function Dues() {
  const api = useApi()
  const me = useMe()
  const q = useQuery(api.billing.dues.queryOptions({}))
  const mayRemind = me.can('bill.manage')
  return (
    <Page title="Dues" wide actions={<TopActions />}>
      <Await query={q} skeleton={<SkeletonRows rows={10} />} isEmpty={(d) => !d.flats} empty={<Empty icon={HandCoins} title="Nobody owes anything">Every bill is paid. When the next ones go out, whoever has not paid shows here.</Empty>}>
        {(d) => <List items={d.items} flats={d.flats} owed={d.outstandingPaise} late={d.overduePaise} more={d.more} mayRemind={mayRemind} />}
      </Await>
    </Page>
  )
}

function List({ items, flats, owed, late, more, mayRemind }: { items: Owing[]; flats: number; owed: number; late: number; more: boolean; mayRemind: boolean }) {
  const wide = useWide()
  const go = useGo()
  const base = useBase()
  const [asked, setBucket] = useParam('age')
  const { text, setText, query } = useSearchBox()
  const [remind, setRemind] = useState<readonly Owing[] | null>(null)
  const ages = useMemo(() => AGE_BUCKETS.map((label, i) => ({ label, i, count: items.filter((u) => u.bucket === i).length })), [items])
  // The overview sorts money by the age of each bill, this page flats by their oldest one. It may ask for an age that no flat stands
  // under, and then the whole list, oldest first, is a better answer than none.
  const bucket = asked !== null && ages[Number(asked)]?.count ? Number(asked) : null
  const s = query.toUpperCase().replace(/[\s-]/g, '')
  const shown = items.filter((u) => (bucket === null || u.bucket === bucket) && (!s || u.unit.toUpperCase().replace('-', '').includes(s) || [u.billedTo, u.left?.name].some((n) => n?.toUpperCase().includes(query.toUpperCase()))))
  const overdue = shown.filter((u) => u.overduePaise > 0)
  const ready = overdue.filter(canRemind).length
  const pick = (i: number) => setBucket(bucket === i ? null : String(i))
  const all = bucket === null && !query
  const withButton = useMemo(() => (mayRemind && wide ? [...columns, remindColumn((u) => setRemind([u]))] : columns), [mayRemind, wide])
  return (
    <div className="min-[1340px]:grid min-[1340px]:grid-cols-[minmax(0,1fr)_17rem] min-[1340px]:items-start min-[1340px]:gap-10">
      <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4 px-1">
          <div>
            <p className="text-[clamp(2.25rem,9vw,3.25rem)] t-figure t-num">{rupees(owed)}</p>
            <p className="mt-2 text-ink-2">owed by {plural(flats, 'flat')}. <span className={cx(late > 0 && 'font-[640] text-stop-text')}>{late ? `${rupees(late)} is past its date.` : 'None of it is late.'}</span></p>
          </div>
          {mayRemind && ready > 0 && <Button tone="line" icon={BellRinging} onClick={() => setRemind(overdue)}>{all && ready > 1 ? `Remind all ${ready}` : ready > 1 ? `Remind these ${ready}` : 'Remind the one that is late'}</Button>}
          {mayRemind && ready === 0 && overdue.length > 0 && <p className="flex items-center gap-2 t-label text-ink-2"><CheckCircle size={18} weight="fill" className="text-go-text" aria-hidden />Everyone late has been told today</p>}
        </div>
        <div className="space-y-3 min-[1340px]:hidden">
          <Chips<string> scroll label="How old" value={bucket === null ? 'all' : String(bucket)} onChange={(v) => setBucket(v === 'all' ? null : v)} options={[{ value: 'all', label: 'All', count: items.length }, ...ages.filter((a) => a.count).map((a) => ({ value: String(a.i), label: a.label as string, count: a.count }))]} />
        </div>
        <Filters text={text} onText={setText} placeholder="Flat or name" />
        <Walk start>
          <Table rows={shown} columns={withButton} rowKey={(u) => u.unitId} onRow={(u) => go(`${base}/dues/${u.unitId}`)} initialSort={{ key: 'age', dir: -1 }} empty={<div className="card"><Empty compact icon={MagnifyingGlass} title="No flat matches">Clear the search or choose another age.</Empty></div>} />
        </Walk>
        {more && <p className="px-1 t-small text-ink-3">The 300 oldest are listed. The sums above count everyone.</p>}
      </div>
      <aside className="hidden pt-1 min-[1340px]:sticky min-[1340px]:top-[calc(5rem+var(--strip,0px))] min-[1340px]:block">
        <h2 className="t-heading">How late each flat is</h2>
        <p className="mb-4 mt-1 t-small text-ink-2">By its oldest unpaid bill. Choose an age to see only those flats.</p>
        <Bars data={ages.map((a) => ({ key: a.label, label: <span className={cx(bucket === a.i && 'font-[720] text-enamel-text')}>{a.label}</span>, value: a.count, text: a.count ? plural(a.count, 'flat') : 'None', tone: tones[a.i], onClick: a.count ? () => pick(a.i) : undefined }))} />
        {bucket !== null && <Button tone="ghost" size="s" className="-ml-3 mt-4" onClick={() => setBucket(null)}>Show every age</Button>}
      </aside>
      <RemindSheet flats={remind} everyone={remind !== null && remind.length === items.filter((u) => u.overduePaise > 0).length && remind.length > 1} onClose={() => setRemind(null)} />
    </div>
  )
}

const RemindOne = ({ onClick, unit }: { onClick: () => void; unit: string }) => (
  <button type="button" aria-label={`Remind ${unit}`} onClick={(e) => { e.stopPropagation(); onClick() }} onKeyDown={(e) => e.stopPropagation()} className="-my-1.5 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 t-label font-[640] text-enamel-text hover:bg-slab">
    <BellRinging size={16} weight="bold" aria-hidden />
    Remind
  </button>
)
