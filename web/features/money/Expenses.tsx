import { CheckCircle, MagnifyingGlass, Plus, Wallet } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { expenseLabels, type ExpenseCategory } from '@shared/billing'
import { plural, rupees } from '@shared/money'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApiClient } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { useParam, useSearchBox } from '@/lib/nav'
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
import { useChosenInView, useMonth, useWhole } from './hooks'
import { SpendPanel } from './SpendPanel'
import { Walk } from './Walk'
import { categoryHi, firstName, useDates, type Expense } from './words'

type Tab = 'pending' | 'approved' | 'paid' | 'rejected' | 'all'
type Totals = Record<Exclude<Tab, 'all'>, { count: number; amountPaise: number }>
type Say = (en: string, hi: string) => string

function What({ e }: { e: Expense }) {
  const I = categoryIcon[e.category]
  return (
    <span className="flex items-start gap-3">
      <I size={21} weight="duotone" className="mt-px shrink-0 text-ink-3" aria-hidden />
      <span className="min-w-0"><span className="block font-[600] leading-snug [overflow-wrap:anywhere]">{e.title}</span>{e.vendor && <span className="block t-small text-ink-2">{e.vendor}</span>}</span>
    </span>
  )
}
const columnsFor = (t: Say, date: (d: string) => string, own: boolean): Column<Expense>[] => [
  { key: 'what', head: t('What', 'क्या'), sort: (e) => e.title.toLowerCase(), cell: (e) => <What e={e} />, phone: 'title' },
  { key: 'on', head: t('Date', 'तारीख'), sort: (e) => e.on, cell: (e) => <span className="whitespace-nowrap text-ink-2 t-num">{date(e.on)}</span> },
  { key: 'kind', head: t('Kind', 'किस तरह का'), sort: (e) => e.categoryLabel, cell: (e) => <span className="text-ink-2">{t(e.categoryLabel, categoryHi[e.category])}</span> },
  ...(own ? [] : [{ key: 'by', head: 'Added by', sort: (e: Expense) => e.by, cell: (e: Expense) => <span className="text-ink-2">{firstName(e.by)}</span>, phone: 'hide' as const }]),
  { key: 'state', head: t('State', 'स्थिति'), sort: (e) => e.status, cell: (e) => { const s = expenseState(e.status, t); return <Status tone={s.tone} bare>{s.words}</Status> } },
  { key: 'amount', head: t('Amount', 'रकम'), align: 'right', sort: (e) => e.amountPaise, cell: (e) => <span className={cx('font-[680] t-num', e.status === 'rejected' && 'font-[560] text-ink-3 line-through decoration-1')}>{rupees(e.amountPaise)}</span>, phone: 'end' },
]

const empties = (tab: Tab, t: Say): { title: string; body: string } =>
  ({
    pending: { title: t('Nothing to approve', 'मंज़ूरी के लिए कुछ नहीं'), body: t('When somebody adds a bill, it waits here for a yes or no.', 'जोड़ा हुआ बिल मंज़ूरी तक यहां रहता है।') },
    approved: { title: t('Nothing to pay', 'भुगतान के लिए कुछ नहीं'), body: t('Every approved bill has been paid.', 'हर मंज़ूर बिल का भुगतान हो चुका है।') },
    paid: { title: t('Nothing paid', 'अभी कोई भुगतान नहीं'), body: t('Try another month, or any month.', 'दूसरा महीना या कोई भी महीना चुनें।') },
    rejected: { title: t('Nothing refused', 'कुछ नामंज़ूर नहीं'), body: t('Try another month, or any month.', 'दूसरा महीना या कोई भी महीना चुनें।') },
    all: { title: t('No spending here', 'यहां कोई खर्च नहीं'), body: t('Try another month, or add the first bill.', 'दूसरा महीना चुनें, या पहला बिल जोड़ें।') },
  })[tab]

/**
 * What the society spends: asked for, approved, paid. It opens on whatever is waiting for the person looking. A supervisor, who may
 * ask but not look around, sees what they asked for themselves and what became of it.
 */
export function Expenses() {
  const client = useApiClient()
  const me = useMe()
  const { t } = useWords()
  const { date } = useDates()
  const own = !me.can('expense.view')
  const [id, setId] = useParam('id')
  const [add, setAdd] = useState(false)
  const [asked, setTab] = useParam('tab')
  const [kind, setKind] = useParam('kind')
  const { text, setText, query } = useSearchBox()
  const [first, setFirst] = useState<Tab | null>(null)
  const tab = (asked as Tab | null) ?? first ?? 'all'
  const todo = tab === 'pending' || tab === 'approved'
  // What is waiting is waiting, whatever month it is from.
  const month = useMonth(Boolean(query) || todo || own)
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
  const columns = useMemo(() => columnsFor(t, date, own), [t, own]) // eslint-disable-line react/exhaustive-deps
  const none = empties(tab, t)
  const tabs = useChosenInView<HTMLDivElement>(tab)

  return (
    <Page
      title={own ? t('Bills to be paid', 'भुगतान के बिल') : 'Spending'}
      sub={own ? t('What you asked for, and what became of it', 'आपने जो मांगा और उसका क्या हुआ') : undefined}
      wide
      className={own ? '!max-w-5xl' : undefined}
      actions={<>{me.can('expense.create') && <HeadAction icon={Plus} label={t('Add a bill', 'बिल जोड़ें')} onClick={() => setAdd(true)} />}<TopActions /></>}
    >
      <div className={cx(!own && 'min-[1340px]:grid min-[1340px]:grid-cols-[minmax(0,1fr)_20rem] min-[1340px]:items-start min-[1340px]:gap-8')}>
        <div className="min-w-0 space-y-4">
          <div ref={tabs} className="scroll-x -mx-4 px-4 md:mx-0 md:px-0">
            <Segmented<Tab>
              label={t('Which', 'कौन से')}
              className="min-w-[41rem]"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'pending', label: t('To approve', 'मंज़ूरी बाकी'), count: totals?.pending.count },
                { value: 'approved', label: t('To pay', 'भुगतान बाकी'), count: totals?.approved.count },
                { value: 'paid', label: t('Paid', 'भुगतान हुआ') },
                { value: 'rejected', label: t('Refused', 'नामंज़ूर') },
                { value: 'all', label: t('All', 'सभी') },
              ]}
            />
          </div>
          <Filters text={text} onText={setText} placeholder={t('What it was for, or the vendor', 'किस लिए, या दुकान का नाम')}>
            <MonthPick value={month.value} onChange={month.set} />
            <Pick label={t('Kind of spending', 'किस तरह का खर्च')} value={kind ?? 'any'} onChange={(v) => setKind(v === 'any' ? null : v)} options={[{ value: 'any', label: t('Every kind', 'हर तरह का') }, ...(Object.keys(expenseLabels) as ExpenseCategory[]).map((c) => ({ value: c as string, label: t(expenseLabels[c], categoryHi[c]) }))]} className="min-[700px]:w-48" />
          </Filters>
          <Await query={q} skeleton={<SkeletonRows rows={8} />}>
            {(d) => (
              <>
                {d.items.length > 0 && <Comes items={d.items} more={d.more} tab={tab} />}
                <Walk start>
                  <Table
                    rows={d.items}
                    columns={columns}
                    rowKey={(e) => e.id}
                    onRow={(e) => setId(e.id)}
                    selected={id}
                    initialSort={{ key: 'on', dir: -1 }}
                    empty={<div className="card"><Empty compact icon={query ? MagnifyingGlass : todo ? CheckCircle : Wallet} title={query ? t('Nothing matches', 'कुछ नहीं मिला') : none.title}>{query ? t('Look for a word from the bill, or the vendor’s name.', 'बिल का कोई शब्द या दुकान का नाम लिखें।') : none.body}</Empty></div>}
                  />
                </Walk>
              </>
            )}
          </Await>
        </div>
        {!own && <aside className="mt-8 min-[1340px]:mt-0"><SpendPanel category={kind} onCategory={setKind} month={month.month} /></aside>}
      </div>
      <AddExpense open={add} onClose={() => setAdd(false)} onAdded={() => { setAdd(false); setTab('pending') }} />
      <ExpenseSheet expense={open} missing={id !== null && !open && !q.isPending && !hunt.isPending && !hunt.isFetching} onClose={() => setId(null)} onNext={step} onDecided={decided} />
    </Page>
  )
}

/** What the list comes to. Refused bills are not spending, and what is not approved yet is said apart, so this agrees with the picture beside it. */
function Comes({ items, more, tab }: { items: readonly Expense[]; more: boolean; tab: Tab }) {
  const { t } = useWords()
  const counted = tab === 'rejected' ? items : items.filter((e) => e.status !== 'rejected')
  const sum = (list: readonly Expense[]) => list.reduce((n, e) => n + e.amountPaise, 0)
  const waiting = tab === 'all' ? sum(counted.filter((e) => e.status === 'pending')) : 0
  const refused = items.length - counted.length
  const bills = (n: number) => t(plural(n, 'bill'), `${n} बिल`)
  return (
    <p className="px-1 text-ink-2 t-num">
      <b className="font-[720] text-ink">{rupees(sum(counted))}</b> {t(`on ${bills(counted.length)}`, `कुल, ${bills(counted.length)}`)}
      {more && t(', the newest', ', सबसे नए')}
      {waiting > 0 && t(`. ${rupees(waiting)} of it is not approved yet`, `। इसमें ${rupees(waiting)} की मंज़ूरी बाकी है`)}
      {refused > 0 && t(`${waiting ? ', and ' : '. '}${refused} refused ${refused === 1 ? 'is' : 'are'} left out`, `${waiting ? ', ' : '। '}${refused} नामंज़ूर शामिल नहीं`)}
      {(waiting > 0 || refused > 0) && t('.', '।')}
    </p>
  )
}
