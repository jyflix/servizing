import { MagnifyingGlass, PaperPlaneTilt } from '@phosphor-icons/react'
import { plural, rupees } from '@shared/money'
import { fmtDate, fmtMonth } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApiClient } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useGo, useParam, useSearchBox } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Meter } from '@/ui/charts'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Table, type Column } from '@/ui/Table'
import { Filters, MonthPick, Pick } from './Filters'
import { HeadAction } from './HeadAction'
import { useMonth, useWhole } from './hooks'
import { Walk } from './Walk'
import { billState, type OfficeBill } from './words'

type State = 'all' | 'open' | 'overdue' | 'paid' | 'void'
const en = (s: string) => s

const columns: Column<OfficeBill>[] = [
  { key: 'unit', head: 'Flat', sort: (b) => b.unit, cell: (b) => <Plate label={b.unit} size="s" />, phone: 'title' },
  { key: 'to', head: 'Billed to', sort: (b) => b.billedTo, cell: (b) => <span className="[overflow-wrap:anywhere] min-[900px]:block min-[900px]:min-w-32">{b.billedTo ?? <span className="text-ink-3">Nobody on record</span>}</span> },
  { key: 'number', head: 'Bill', room: 46, sort: (b) => b.number, cell: (b) => <span className="whitespace-nowrap text-ink-2 t-num">{b.number}</span>, phone: 'hide' },
  { key: 'month', head: 'Month', sort: (b) => b.month, cell: (b) => b.title },
  { key: 'total', head: 'Billed', align: 'right', sort: (b) => b.totalPaise, cell: (b) => <span className={cx(b.status === 'void' && 'text-ink-3 line-through decoration-1')}>{rupees(b.totalPaise)}</span>, phone: 'hide' },
  { key: 'paid', head: 'Paid', align: 'right', sort: (b) => b.paidPaise, cell: (b) => <span className="text-ink-2">{b.paidPaise ? rupees(b.paidPaise) : ''}</span>, phone: 'hide' },
  { key: 'left', head: 'Left', align: 'right', sort: (b) => b.outstandingPaise, cell: (b) => (b.outstandingPaise ? <span className="font-[660] t-num">{rupees(b.outstandingPaise)}</span> : <span className="font-[560] text-ink-3 min-[900px]:hidden">{rupees(b.totalPaise)}</span>), phone: 'end' },
  { key: 'due', head: 'Pay by', sort: (b) => b.dueOn, cell: (b) => <span className="whitespace-nowrap text-ink-2 t-num">{fmtDate(b.dueOn)}</span>, phone: 'hide' },
  { key: 'state', head: 'State', sort: (b) => (b.status === 'paid' ? -1 : b.status === 'void' ? -2 : b.daysLate), cell: (b) => { const s = billState(b, en, fmtDate); return <Status tone={s.tone} bare>{s.words}</Status> } },
]
/** With one month chosen, a column that says the same thing in every row is only noise. */
const oneMonth = columns.filter((c) => c.key !== 'month' && c.key !== 'due')

/** Every bill that has gone out. This month's to begin with, because that is the one being collected. */
export function Invoices() {
  const client = useApiClient()
  const me = useMe()
  const base = useBase()
  const go = useGo()
  const { text, setText, query } = useSearchBox()
  const [asked, setState] = useParam('status')
  const state = (asked as State | null) ?? 'all'
  const month = useMonth(Boolean(query))
  const input = { status: state, month: month.month, search: query }
  const q = useWhole('billing', 'invoices', input, (offset) => client.billing.invoices.query({ ...input, offset }), (p) => p.count)
  const untouched = !query && state === 'all'
  const issue = me.can('bill.manage')
  return (
    <Page title="Bills" wide actions={<>{issue && <HeadAction to={`${base}/bills/new`} icon={PaperPlaneTilt} label="Send bills" />}<TopActions /></>}>
      <Filters text={text} onText={setText} placeholder="Flat, name or number">
        <MonthPick value={month.value} onChange={month.set} />
        <Pick<State> label="State" value={state} onChange={(v) => setState(v === 'all' ? null : v)} options={[{ value: 'all', label: 'Every bill' }, { value: 'open', label: 'Not fully paid' }, { value: 'overdue', label: 'Late' }, { value: 'paid', label: 'Paid' }, { value: 'void', label: 'Cancelled' }]} />
      </Filters>
      <Await
        query={q}
        skeleton={<SkeletonRows rows={10} />}
        isEmpty={(d) => !d.items.length && untouched && Boolean(month.month)}
        empty={
          <div className="card">
            <Empty icon={PaperPlaneTilt} title={`No bills for ${fmtMonth(month.month ?? '2026-01')} yet`} action={issue ? <Button onClick={() => go(`${base}/bills/new?month=${month.month}`)}>Look at them and send</Button> : undefined}>
              Nothing goes out by itself. You see every flat's bill before anything is sent.
            </Empty>
          </div>
        }
      >
        {(d) => (
          <div className="space-y-4">
            {d.items.length > 0 && state !== 'void' && <Tally count={d.count} total={d.totalPaise} paid={d.paidPaise} />}
            <Walk start>
              <Table
                rows={d.items}
                columns={month.month ? oneMonth : columns}
                rowKey={(b) => b.id}
                onRow={(b) => go(`${base}/bills/${b.id}`)}
                empty={<div className="card"><Empty compact icon={MagnifyingGlass} title="No bill matches">{month.value !== 'any' ? 'Try any month.' : 'Look for the flat, or part of the bill number.'}</Empty></div>}
              />
              {d.more && <p className="mt-3 px-1 t-small text-ink-3">The newest {d.items.length} of {d.count}. Choose a month to see the rest.</p>}
            </Walk>
          </div>
        )}
      </Await>
    </Page>
  )
}

/** What the filtered list comes to, as one line and its share. */
function Tally({ count: n, total, paid }: { count: number; total: number; paid: number }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 px-1">
      <p className="t-num"><b className="font-[720]">{rupees(paid)}</b> <span className="text-ink-2">of {rupees(total)} is paid, {plural(n, 'bill')}</span></p>
      <Meter value={paid} max={Math.max(1, total)} tone="go" label="Share paid" className="w-full min-[700px]:w-64" />
    </div>
  )
}
