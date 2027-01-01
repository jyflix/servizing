import { BellRinging, CurrencyInr, SortAscending, SortDescending, WarningCircle } from '@phosphor-icons/react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { fmtPhone } from '@shared/format'
import { plural, rupees } from '@shared/money'
import { fmtDate } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useSlow, useStored, useWide } from '@/lib/hooks'
import { useGo, useMorph, useParam } from '@/lib/nav'
import { CallButton } from '@/ui/Call'
import { Button, ButtonLink } from '@/ui/Button'
import { Await, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Section } from '@/ui/Surface'
import { Charges } from './Charges'
import { ledgerOf, type LedgerRow } from './ledger'
import { PaymentSheet } from './PaymentSheet'
import { RemindSheet, type ToRemind } from './RemindSheet'
import { toPayBy } from './toPay'
import { Walk } from './Walk'
import { dialable } from './words'

type Account = Out['billing']['account']

/** One flat's money from the first line to the last, with what was owed after each. For the phone call that starts "but I paid that". */
export function FlatAccount() {
  const { id = '' } = useParams()
  const api = useApi()
  const base = useBase()
  const wide = useWide()
  const morph = useMorph(`${base}/dues/${id}`)
  const q = useQuery(api.billing.account.queryOptions({ unitId: id }))
  return (
    <Page title={q.data ? <span className="flex min-w-0 items-center gap-3"><Plate label={q.data.unit} size={wide ? 'l' : 'm'} style={morph} /><span className="line-clamp-2 min-w-0 pt-1 max-[899px]:text-[1.25rem] max-[899px]:leading-[1.15]">{q.data.billedTo ?? 'Nobody on record'}</span></span> : 'Flat'} back={`${base}/dues`} wide>
      <Await query={q} skeleton={<div className="space-y-6"><Skeleton className="h-24 w-80" /><SkeletonRows rows={8} /></div>}>
        {(a) => <Book account={a} />}
      </Await>
    </Page>
  )
}

function Book({ account: a }: { account: Account }) {
  const me = useMe()
  const base = useBase()
  const [open, setOpen] = useParam('payment')
  const known = [...a.claims, ...a.payments].find((p) => p.id === open)
  return (
    <div className="min-[1240px]:grid min-[1240px]:grid-cols-[minmax(0,1fr)_21rem] min-[1240px]:items-start min-[1240px]:gap-10">
      <div className="min-w-0 space-y-6">
        <Standing account={a} />
        {a.claims.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-card bg-bay-soft p-4 text-bay-text">
            <WarningCircle size={24} weight="fill" className="shrink-0" aria-hidden />
            <p className="min-w-0 flex-1 basis-60 font-[600] leading-snug">They say they paid {rupees(c.amountPaise)} on {fmtDate(c.paidOn)}. It is not in the balance until it is checked.</p>
            {me.can('bill.manage') && <ButtonLink to={`${base}/payments?id=${c.id}`} tone="line" size="s">Check it</ButtonLink>}
          </div>
        ))}
        <Ledger account={a} onPayment={setOpen} />
      </div>
      <aside className="mt-8 space-y-8 min-[1240px]:sticky min-[1240px]:top-[calc(5rem+var(--strip,0px))] min-[1240px]:mt-0">
        <Charges unitId={a.unitId} unit={a.unit} mayEdit={me.can('bill.manage')} />
        <Reach account={a} />
      </aside>
      <PaymentSheet id={open} known={known && { ...known, owesPaise: null }} onClose={() => setOpen(null)} />
    </div>
  )
}

function Standing({ account: a }: { account: Account }) {
  const me = useMe()
  const base = useBase()
  const api = useApi()
  const [remind, setRemind] = useState<readonly ToRemind[] | null>(null)
  // The list of dues knows when they were last reminded; the account does not. Only what is late can be reminded about.
  const remindable = a.overduePaise > 0 && me.can('bill.manage')
  const due = useQuery(api.billing.dues.queryOptions({ search: a.unit }, { enabled: remindable })).data?.items.find((u) => u.unitId === a.unitId)
  const parts = toPayBy({ bills: a.bills, checkingPaise: 0, toPayPaise: a.outstandingPaise })
  const charge = a.latePaise ? ` ${rupees(a.latePaise)} of it is late charge.` : ''
  const words =
    a.outstandingPaise === 0
      ? a.advancePaise > 0 ? 'in advance. It pays the next bill by itself.' : 'owed. Every bill is paid.'
      : parts.length > 1 ? `owed: ${parts.map((p) => (p.daysLate > 0 ? `${rupees(p.paise)} is ${plural(p.daysLate, 'day')} late` : `${rupees(p.paise)} by ${fmtDate(p.dueOn)}`)).join(', ')}.${charge}`
      : a.daysLate > 0 ? `owed, ${plural(a.daysLate, 'day')} late.${charge}` : `owed, to be paid by ${a.dueOn ? fmtDate(a.dueOn) : ''}.`
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 px-1">
      <div>
        <p className={cx('text-[clamp(2.5rem,11vw,3.75rem)] t-figure t-num', a.daysLate > 0 && 'text-stop-text')}>{rupees(a.outstandingPaise || a.advancePaise)}</p>
        <p className="mt-2.5 text-ink-2">{words}</p>
      </div>
      <div className="flex flex-wrap gap-2.5">
        {remindable && due && <Button tone="line" icon={BellRinging} onClick={() => setRemind([due])}>Remind</Button>}
        {me.can('payment.record') && <ButtonLink to={`${base}/take-payment?flat=${a.unitId}`} icon={CurrencyInr}>Take a payment</ButtonLink>}
      </div>
      <RemindSheet flats={remind} onClose={() => setRemind(null)} />
    </div>
  )
}

function Ledger({ account: a, onPayment }: { account: Account; onPayment: (id: string) => void }) {
  const api = useApi()
  const go = useGo()
  const base = useBase()
  const wide = useWide()
  const [oldFirst, setOldFirst] = useStored('ledger-oldest-first', false)
  const late = a.bills.filter((b) => b.latePaise > 0 && b.status !== 'void')
  // The day-by-day late charge is in the bills themselves. They come together in one request.
  const details = useQueries({ queries: late.map((b) => api.billing.invoice.queryOptions({ invoiceId: b.id })) })
  const ready = details.every((d) => !d.isPending)
  const slow = useSlow(!ready)
  const got = details.map((d) => d.dataUpdatedAt).join()
  const { rows, before } = useMemo(() => ledgerOf(a, details.flatMap((d) => (d.data ? [d.data] : []))), [a, got]) // eslint-disable-line react/exhaustive-deps
  const shown = oldFirst ? rows : rows.toReversed()
  const open = (r: LedgerRow) => ('bill' in r.opens ? go(`${base}/bills/${r.opens.bill}`) : onPayment(r.opens.payment))
  if (!ready) return slow ? <SkeletonRows rows={8} /> : null
  if (!rows.length) return <p className="px-1 text-ink-2">No bill has gone to this flat yet, and nothing has been paid.</p>
  const forward = before !== 0 && <Forward paise={before} wide={wide} />
  return (
    <Section title="Ledger" action={<Button size="s" tone="ghost" icon={oldFirst ? SortAscending : SortDescending} onClick={() => setOldFirst(!oldFirst)}>{oldFirst ? 'Oldest first' : 'Newest first'}</Button>}>
      {wide ? (
        <Walk start className="card overflow-x-auto">
          <table className="w-full border-collapse text-[0.9375rem]">
            <thead>
              <tr className="t-small text-ink-3">
                <th className="py-3 pl-5 pr-4 text-left font-[600]">Date</th>
                <th className="px-4 text-left font-[600]">What</th>
                <th className="px-4 text-right font-[600]">Billed</th>
                <th className="px-4 text-right font-[600]">Paid</th>
                <th className="py-3 pl-4 pr-5 text-right font-[600]">Balance</th>
              </tr>
            </thead>
            <tbody>
              {oldFirst && forward}
              {shown.map((r) => (
                <tr key={r.key} tabIndex={0} onClick={() => open(r)} onKeyDown={(e) => e.key === 'Enter' && open(r)} className={cx('cursor-pointer border-t border-line hover:bg-slab/45 focus-visible:bg-slab/60', r.struck && 'text-ink-3')}>
                  <td className="whitespace-nowrap py-3 pl-5 pr-4 align-top t-num">{fmtDate(r.on)}</td>
                  <td className="px-4 py-3"><span className={cx('block font-[600] leading-snug', r.struck && 'line-through decoration-1')}>{r.what}</span><span className="block t-small text-ink-3 [overflow-wrap:anywhere]">{r.sub}</span></td>
                  <td className="whitespace-nowrap px-4 py-3 text-right align-top t-num">{r.billed ? rupees(r.billed) : ''}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right align-top font-[600] text-go-text t-num">{r.paid ? rupees(r.paid) : ''}</td>
                  <td className="whitespace-nowrap py-3 pl-4 pr-5 text-right align-top font-[660] t-num"><Balance paise={r.balance} /></td>
                </tr>
              ))}
              {!oldFirst && forward}
            </tbody>
          </table>
        </Walk>
      ) : (
        <ul className="card ruled overflow-clip">
          {oldFirst && forward}
          {shown.map((r) => (
            <li key={r.key}>
              <button type="button" onClick={() => open(r)} className={cx('grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-4 py-3 text-left active:bg-slab', r.struck && 'text-ink-3')}>
                <span className={cx('font-[620] leading-snug', r.struck && 'line-through decoration-1')}>{r.what}</span>
                <span className={cx('text-right font-[660] t-num', r.paid > 0 && 'text-go-text')}>{r.struck ? '' : rupees(r.paid ? -r.paid : r.billed)}</span>
                <span className="mt-0.5 t-small text-ink-3 [overflow-wrap:anywhere]">{fmtDate(r.on)}. {r.sub}</span>
                <span className="mt-0.5 text-right t-small text-ink-2 t-num"><Balance paise={r.balance} /></span>
              </button>
            </li>
          ))}
          {!oldFirst && forward}
        </ul>
      )}
    </Section>
  )
}

/** What is owed, or kept in advance. A minus sign alone leaves people guessing which. */
const Balance = ({ paise }: { paise: number }) => (paise < 0 ? <span className="text-enamel-text">{rupees(-paise)} advance</span> : <>{rupees(paise)}</>)

const Forward = ({ paise, wide }: { paise: number; wide: boolean }) =>
  wide ? (
    <tr className="border-t border-line text-ink-2"><td className="py-3 pl-5 pr-4" colSpan={4}>Brought forward from before</td><td className="py-3 pl-4 pr-5 text-right font-[660] t-num"><Balance paise={paise} /></td></tr>
  ) : (
    <li className="flex justify-between gap-4 px-4 py-3 text-ink-2"><span>Brought forward from before</span><span className="font-[660] t-num"><Balance paise={paise} /></span></li>
  )

/** Who to ring. The owner is billed even when somebody else lives there, so both are here, and whoever has left with a bill unpaid. */
function Reach({ account: a }: { account: Account }) {
  const api = useApi()
  const q = useQuery(api.people.flat.queryOptions({ unitId: a.unitId }))
  // Accounts see whole numbers only for whoever gets the bill, and only while something is owed.
  const due = useQuery(api.billing.dues.queryOptions({ search: a.unit }, { enabled: a.outstandingPaise > 0 })).data?.items.find((u) => u.unitId === a.unitId)
  const people = (q.data?.people.filter((p) => !p.child).slice(0, 4) ?? []).map((p) => ({ ...p, phone: dialable(p.phone) ?? (p.name === due?.billedTo ? dialable(due.phone) : null) }))
  const { left } = a
  if (!people.length && !left) return null
  return (
    <Section title={people.length ? 'People in the flat' : 'Nobody lives there now'}>
      <ul className="card ruled px-4">
        {people.map((p) => (
          <li key={p.id} className="flex min-h-[3.75rem] items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block font-[620] leading-snug [overflow-wrap:anywhere]">{p.name}</span>
              <span className="mt-0.5 block t-small text-ink-2">{{ owner: 'Owner', tenant: 'Tenant', family: 'Family' }[p.relation]}{p.name === a.billedTo && ', gets the bill'}{!p.livesHere && ', lives elsewhere'}</span>
              {p.phone && <span className="mt-0.5 block t-label text-ink-2 t-num">{fmtPhone(p.phone)}</span>}
            </span>
            <CallButton phone={p.phone} name={p.name} />
          </li>
        ))}
        {left && (
          <li className="flex min-h-[3.75rem] items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block font-[620] leading-snug [overflow-wrap:anywhere]">{left.name}</span>
              <span className="mt-0.5 block t-small text-ink-2">Left{left.leftOn && ` on ${fmtDate(left.leftOn)}`}, with a bill unpaid</span>
              {left.phone && <span className="mt-0.5 block t-label text-ink-2 t-num">{fmtPhone(left.phone)}</span>}
            </span>
            <CallButton phone={dialable(left.phone)} name={left.name} />
          </li>
        )}
      </ul>
    </Section>
  )
}
