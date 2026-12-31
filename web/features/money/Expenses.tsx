import { CheckCircle, MagnifyingGlass, Plus, Wallet } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { expenseLabels, type ExpenseCategory } from '@shared/billing'
import { plural, rupees } from '@shared/money'
import { fmtDate } from '@shared/time'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApiClient } from '@/lib/api'
import { useParam } from '@/lib/nav'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Segmented } from '@/ui/Segmented'
import { Table, type Column } from '@/ui/Table'
import { AddExpense } from './AddExpense'
import { ExpenseSheet } from './ExpenseSheet'
import { categoryIcon, expenseState } from './expenseWords'
import { Filters, MonthPick, Pick } from './Filters'
import { HeadAction } from './HeadAction'
import { useMonth, useSearchBox, useWhole } from './hooks'
import { SpendPanel } from './SpendPanel'
import { Walk } from './Walk'
import type { Expense } from './words'

type Tab = 'pending' | 'approved' | 'paid' | 'rejected' | 'all'
type Totals = Record<Exclude<Tab, 'all'>, { count: number; amountPaise: number }>

function What({ e }: { e: Expense }) {
  const I = categoryIcon[e.category]
  return (
    <span className="flex items-start gap-3">
      <I size={21} weight="duotone" className="mt-px shrink-0 text-ink-3" aria-hidden />
      <span className="min-w-0"><span className="block font-[600] leading-snug [overflow-wrap:anywhere]">{e.title}</span>{e.vendor && <span className="block t-small text-ink-2">{e.vendor}</span>}</span>
    </span>
  )
}
const columns: Column<Expense>[] = [
  { key: 'what', head: 'What', sort: (e) => e.title.toLowerCase(), cell: (e) => <What e={e} />, phone: 'title' },
  { key: 'on', head: 'Date', sort: (e) => e.on, cell: (e) => <span className="whitespace-nowrap text-ink-2 t-num">{fmtDate(e.on)}</span> },
  { key: 'kind', head: 'Kind', sort: (e) => e.categoryLabel, cell: (e) => <span className="text-ink-2">{e.categoryLabel}</span> },
  { key: 'by', head: 'Added by', sort: (e) => e.by, cell: (e) => <span className="text-ink-2">{e.by.split(' ')[0]}</span>, phone: 'hide' },
  { key: 'state', head: 'State', sort: (e) => e.status, cell: (e) => { const s = expenseState(e.status); return <Status tone={s.tone} bare>{s.words}</Status> } },
  { key: 'amount', head: 'Amount', align: 'right', sort: (e) => e.amountPaise, cell: (e) => <span className="font-[680] t-num">{rupees(e.amountPaise)}</span>, phone: 'end' },
]

/** What the society spends: asked for, approved, paid. It opens on whatever is waiting for the person looking. */
export function Expenses() {
  const client = useApiClient()
  const me = useMe()
  const [id, setId] = useParam('id')
  const [add, setAdd] = useState(false)
  const [asked, setTab] = useParam('tab')
  const [kind, setKind] = useParam('kind')
  const { text, setText, query } = useSearchBox()
  const [first, setFirst] = useState<Tab | null>(null)
  const tab = (asked as Tab | null) ?? first ?? 'all'
  const todo = tab === 'pending' || tab === 'approved'
  // What is waiting is waiting, whatever month it is from.
  const month = useMonth(Boolean(query) || todo)
  const input = { status: tab === 'all' ? undefined : tab, category: (kind as ExpenseCategory | null) ?? undefined, month: month.month, search: query }
  const q = useWhole('expenses', 'list', input, (offset) => client.expenses.list.query({ ...input, offset }), (p) => (tab === 'all' ? Object.values(p.totals).reduce((n, x) => n + x.count, 0) : p.totals[tab].count))
  // The tabs count everything that waits, not only this month's.
  const counts = useWhole('expenses', 'list', { counts: true }, (offset) => client.expenses.list.query({ offset }), () => 0)
  const totals: Totals | undefined = counts.data?.totals

  const chosen = useRef(false)
  useEffect(() => {
    if (!totals || chosen.current) return
    chosen.current = true
    setFirst(me.can('expense.approve') && totals.pending.count ? 'pending' : me.can('bill.manage') && totals.approved.count ? 'approved' : 'all')
  }, [totals, me])

  const rows = q.data?.items ?? []
  const at = rows.findIndex((e) => e.id === id)
  // A message may name one that these filters hide: look through everything once.
  const hunt = useWhole('expenses', 'list', { hunt: true }, (offset) => client.expenses.list.query({ offset }), (p) => Object.values(p.totals).reduce((n, x) => n + x.count, 0), { enabled: id !== null && at < 0 && !q.isPending })
  const open = id ? (rows[at] ?? hunt.data?.items.find((e) => e.id === id) ?? null) : null
  const step = (d: number) => rows[at + d] && setId(rows[at + d]!.id)
  const decided = () => {
    if (todo && at >= 0) setId((rows[at + 1] ?? rows[at - 1])?.id ?? null)
  }

  const words: Record<Tab, { title: string; body: string }> = {
    pending: { title: 'Nothing to approve', body: 'When somebody adds a bill, it waits here for a yes or no.' },
    approved: { title: 'Nothing to pay', body: 'Every approved bill has been paid.' },
    paid: { title: 'Nothing paid', body: 'Try another month, or any month.' },
    rejected: { title: 'Nothing refused', body: 'Try another month, or any month.' },
    all: { title: 'No spending here', body: 'Try another month, or add the first bill.' },
  }
  return (
    <Page title="Spending" wide actions={<>{me.can('expense.create') && <HeadAction icon={Plus} label="Add a bill" onClick={() => setAdd(true)} />}<TopActions /></>}>
      <div className="min-[1100px]:grid min-[1100px]:grid-cols-[minmax(0,1fr)_20rem] min-[1100px]:items-start min-[1100px]:gap-8">
        <div className="min-w-0 space-y-4">
          <div className="scroll-x -mx-4 px-4 md:mx-0 md:px-0">
            <Segmented<Tab>
              label="Which"
              className="min-w-[34rem]"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'pending', label: 'To approve', count: totals?.pending.count },
                { value: 'approved', label: 'To pay', count: totals?.approved.count },
                { value: 'paid', label: 'Paid' },
                { value: 'rejected', label: 'Refused' },
                { value: 'all', label: 'All' },
              ]}
            />
          </div>
          <Filters text={text} onText={setText} placeholder="What it was for, or the vendor">
            <MonthPick value={month.value} onChange={month.set} />
            <Pick label="Kind of spending" value={kind ?? 'any'} onChange={(v) => setKind(v === 'any' ? null : v)} options={[{ value: 'any', label: 'Every kind' }, ...Object.entries(expenseLabels).map(([value, label]) => ({ value, label: label as string }))]} className="min-[700px]:w-48" />
          </Filters>
          <Await query={q} skeleton={<SkeletonRows rows={8} />}>
            {(d) => {
              const sum = d.items.reduce((n, e) => n + (e.status === 'rejected' ? 0 : e.amountPaise), 0)
              return (
                <>
                  {d.items.length > 0 && <p className="px-1 text-ink-2 t-num"><b className="font-[720] text-ink">{rupees(sum)}</b> on {plural(d.items.length, 'bill')}{d.more && ', the newest'}</p>}
                  <Walk start>
                    <Table
                      rows={d.items}
                      columns={columns}
                      rowKey={(e) => e.id}
                      onRow={(e) => setId(e.id)}
                      selected={id}
                      initialSort={{ key: 'on', dir: -1 }}
                      empty={<div className="card"><Empty compact icon={query ? MagnifyingGlass : todo ? CheckCircle : Wallet} title={query ? 'Nothing matches' : words[tab].title}>{query ? 'Look for a word from the bill, or the vendor’s name.' : words[tab].body}</Empty></div>}
                    />
                  </Walk>
                </>
              )
            }}
          </Await>
        </div>
        {me.can('expense.view') && <aside className="mt-8 min-[1100px]:mt-0"><SpendPanel category={kind} onCategory={setKind} month={month.month} /></aside>}
      </div>
      <AddExpense open={add} onClose={() => setAdd(false)} onAdded={() => { setAdd(false); setTab('pending') }} />
      <ExpenseSheet expense={open} missing={id !== null && !open && !q.isPending && !hunt.isPending && !hunt.isFetching} onClose={() => setId(null)} onNext={step} onDecided={decided} />
    </Page>
  )
}
