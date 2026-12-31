import { CheckCircle, CurrencyInr, MagnifyingGlass } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { paymentLabels, type PaymentMethod } from '@shared/billing'
import { plural, rupees } from '@shared/money'
import { fmtDate, fmtMonth, istMonth } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi, useApiClient } from '@/lib/api'
import { useParam, useSearchBox } from '@/lib/nav'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Section } from '@/ui/Surface'
import { Table, type Column } from '@/ui/Table'
import { CheckDesk } from './CheckDesk'
import { Filters, MonthPick, OtherMonth, Pick } from './Filters'
import { HeadAction } from './HeadAction'
import { useMonth, useWhole } from './hooks'
import { PaymentSheet } from './PaymentSheet'
import { Walk } from './Walk'
import { paymentState, readable, type OfficePayment } from './words'

type State = 'all' | 'confirmed' | 'rejected'
const en = (s: string) => s

const columns: Column<OfficePayment>[] = [
  { key: 'on', head: 'Paid on', sort: (p) => p.paidOn, cell: (p) => <span className="whitespace-nowrap t-num">{fmtDate(p.paidOn)}</span> },
  { key: 'unit', head: 'Flat', sort: (p) => p.unit, cell: (p) => <Plate label={p.unit} size="s" />, phone: 'title' },
  { key: 'from', head: 'From', sort: (p) => p.claimedBy ?? p.billedTo, cell: (p) => <span className="[overflow-wrap:anywhere] min-[900px]:block min-[900px]:min-w-32">{p.claimedBy ?? p.billedTo ?? ''}</span> },
  { key: 'amount', head: 'Amount', align: 'right', sort: (p) => p.amountPaise, cell: (p) => <span className={p.status === 'rejected' ? 'text-ink-3 line-through decoration-1' : 'font-[660] t-num'}>{rupees(p.amountPaise)}</span>, phone: 'end' },
  { key: 'how', head: 'How', sort: (p) => p.method, cell: (p) => paymentLabels[p.method] },
  { key: 'ref', head: 'Reference', room: 60, cell: (p) => <span className="text-ink-2 [overflow-wrap:anywhere] t-num">{readable(p.reference)}</span>, phone: 'hide' },
  { key: 'receipt', head: 'Receipt', room: 46, sort: (p) => p.receiptNo, cell: (p) => <span className="whitespace-nowrap text-ink-2 t-num">{p.receiptNo ?? ''}</span>, phone: 'hide' },
  { key: 'state', head: 'State', sort: (p) => p.status, cell: (p) => { const s = paymentState(p, en); return <Status tone={s.tone} live={s.live} bare>{s.words}</Status> } },
]

/** Money that has come in. What people say they paid is checked first, at the top; everything received is searchable below. */
export function Payments() {
  const api = useApi()
  const me = useMe()
  const base = useBase()
  const [id, setId] = useParam('id')
  const claims = useQuery(api.billing.payments.queryOptions({ status: 'submitted' }))
  const waiting = claims.data?.items ?? []
  const [row, setRow] = useState<OfficePayment | null>(null)
  const isClaim = waiting.some((c) => c.id === id)
  const desk = useRef<HTMLDivElement>(null)
  return (
    <Page title="Payments" wide actions={<>{me.can('payment.record') && <HeadAction quiet to={`${base}/take-payment`} icon={CurrencyInr} label="Take a payment" />}<TopActions /></>}>
      <Await query={claims} skeleton={<Skeleton className="h-80 rounded-card" />}>
        {(d) =>
          d.items.length ? (
            <div ref={desk} className="scroll-mt-20">
              <Section title="To check with the bank" count={d.count}>
                <CheckDesk claims={d.items} selected={isClaim ? id : null} onSelect={setId} mayDecide={me.can('bill.manage')} />
              </Section>
            </div>
          ) : (
            <p className="flex items-center gap-2.5 px-1 text-ink-2"><CheckCircle size={22} weight="duotone" className="shrink-0 text-go-text" aria-hidden />Nothing to check. When somebody says they have paid, it waits here.</p>
          )
        }
      </Await>
      <All
        onOpen={(p) => {
          setRow(p)
          setId(p.id)
          // One that is still being checked opens up there, which is out of sight from down here.
          if (waiting.some((c) => c.id === p.id)) desk.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
        }}
        selected={id}
      />
      {/* A claim opens in the desk above. The sheet waits until we know which it is. */}
      <Opened id={claims.isPending || isClaim ? null : id} row={row} onClose={() => setId(null)} />
    </Page>
  )
}

function All({ onOpen, selected }: { onOpen: (p: OfficePayment) => void; selected: string | null }) {
  const client = useApiClient()
  const { text, setText, query } = useSearchBox()
  const [method, setMethod] = useParam('method')
  const [state, setState] = useParam('status')
  const month = useMonth(Boolean(query))
  const input = { status: (state as State | null) ?? ('all' as const), method: (method as PaymentMethod | null) ?? undefined, month: month.month, search: query }
  const q = useWhole('billing', 'payments', input, (offset) => client.billing.payments.query({ ...input, offset }), (p) => p.count)
  return (
    <Section title="All payments" action={q.data && <Sum items={q.data.items} count={q.data.count} more={q.data.more} />}>
      <div className="space-y-3.5">
        <Filters text={text} onText={setText} placeholder="Flat, receipt or reference">
          <MonthPick value={month.value} onChange={month.set} />
          <Pick label="How it was paid" value={method ?? 'any'} onChange={(v) => setMethod(v === 'any' ? null : v)} options={[{ value: 'any', label: 'Any way' }, ...Object.entries(paymentLabels).map(([value, label]) => ({ value, label: label as string }))]} />
          <Pick<State> label="State" value={(state as State | null) ?? 'all'} onChange={(v) => setState(v === 'all' ? null : v)} options={[{ value: 'all', label: 'Any state' }, { value: 'confirmed', label: 'Received' }, { value: 'rejected', label: 'Did not count' }]} />
        </Filters>
        <Await query={q} skeleton={<SkeletonRows rows={8} />}>
          {(d) => (
            <Walk>
              <Table
                rows={d.items}
                columns={columns}
                rowKey={(p) => p.id}
                onRow={onOpen}
                selected={selected}
                initialSort={{ key: 'on', dir: -1 }}
                empty={<div className="card"><Empty compact icon={MagnifyingGlass} title={month.month && !query && !method && !state ? `No payment in ${fmtMonth(month.month)}${month.month === istMonth() ? ' yet' : ''}` : 'No payment matches'} action={<OtherMonth month={month} />}>{query ? 'Look for the flat, the receipt number or part of the reference.' : undefined}</Empty></div>}
              />
              {d.more && <p className="mt-3 px-1 t-small text-ink-3">The newest {d.items.length} of {d.count}. Choose a month to see the rest.</p>}
            </Walk>
          )}
        </Await>
      </div>
    </Section>
  )
}

/** What the list adds up to, counting only money that really came in. */
function Sum({ items, count: n, more }: { items: readonly OfficePayment[]; count: number; more: boolean }) {
  const received = items.reduce((sum, p) => sum + (p.status === 'confirmed' ? p.amountPaise : 0), 0)
  return <span className="t-label text-ink-2 t-num">{more || !received ? plural(n, 'payment') : <>{rupees(received)} received<span className="max-[399px]:hidden">, {plural(n, 'payment')}</span></>}</span>
}

function Opened({ id, row, onClose }: { id: string | null; row: OfficePayment | null; onClose: () => void }) {
  const api = useApi()
  const known = row?.id === id ? row : undefined
  // A link names a payment and says no more. A refused one has no receipt, so its reason has to come from the list.
  const all = useQuery(api.billing.payments.queryOptions({ status: 'rejected' }, { enabled: id !== null && !known }))
  if (id && !known && all.isPending) return null
  return <PaymentSheet id={id} known={known ?? all.data?.items.find((p) => p.id === id)} onClose={onClose} />
}
