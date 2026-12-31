import { CurrencyInr, LinkBreak, ListNumbers, PaperPlaneTilt, Prohibit } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useParams } from 'react-router'
import { rupees } from '@shared/money'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useMorph, useParam } from '@/lib/nav'
import { ButtonLink } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Menu } from '@/ui/Menu'
import { ActionBar, Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { AskReason } from './AskReason'
import { BillPaper } from './BillPaper'
import { DocActions } from './Print'
import { ReceiptSheet } from './ReceiptSheet'
import { travels } from './hooks'
import { useDates, type Invoice } from './words'

/** One bill as a document: read it, print it, save it. Residents pay from here; the office can cancel it. */
export function BillPage() {
  const { id = '' } = useParams()
  const { t } = useWords()
  const base = useBase()
  const api = useApi()
  const q = useQuery(api.billing.invoice.queryOptions({ invoiceId: id }))
  const resident = useMe().active.role === 'resident'
  const gone = (q.error?.data as { code?: string } | null)?.code === 'NOT_FOUND'
  return (
    <Page title={<span className="flex items-center gap-3">{t('Bill', 'बिल')}{q.data && !resident && <Plate label={q.data.unit} />}</span>} back={`${base}/bills`} wide={resident || 72} className={resident ? '!max-w-6xl' : undefined} actions={q.data && <OfficeMenu bill={q.data} />}>
      {gone ? (
        <Empty icon={LinkBreak} title={t('We could not find this bill', 'यह बिल नहीं मिला')} action={<ButtonLink tone="slab" to={`${base}/bills`}>{t('See all bills', 'सभी बिल देखें')}</ButtonLink>}>
          {resident ? t('The link may be old, or for another flat.', 'लिंक पुराना हो सकता है, या किसी और फ्लैट का है।') : t('The link may be old, or for another society.', 'लिंक पुराना हो सकता है, या किसी और सोसाइटी का है।')}
        </Empty>
      ) : (
        <Await query={q} skeleton={<Skeleton className="h-[34rem] max-w-3xl rounded-none" />}>
          {(b) => <Document bill={b} />}
        </Await>
      )}
    </Page>
  )
}

function Document({ bill: b }: { bill: Invoice }) {
  const { t } = useWords()
  const me = useMe()
  const base = useBase()
  const wide = useWide()
  const [receipt, setReceipt] = useParam('payment')
  const { date } = useDates()
  const morph = useMorph(`${base}/bills/${b.id}`)
  const mine = me.active.role === 'resident' && me.homes.some((h) => h.unitId === b.unitId && h.status === 'active')
  const owes = b.outstandingPaise > 0 && b.status !== 'void'
  const pay = owes && mine && me.can('gate.approve') && <ButtonLink to={`${base}/bills?flat=${b.unitId}&pay=pay&for=${b.id}`} size="l" full>{t(`Pay ${rupees(b.outstandingPaise)}`, `${rupees(b.outstandingPaise)} का भुगतान करें`)}</ButtonLink>
  const take = owes && !mine && me.can('payment.record') && <ButtonLink to={`${base}/take-payment?flat=${b.unitId}`} size="l" icon={CurrencyInr} full>{t('Take a payment', 'भुगतान लें')}</ButtonLink>
  const side = (
    <div className="space-y-4">
      {b.cancelled && (
        <div className="rounded-card bg-stop-soft p-4 text-stop-text">
          <p className="font-[680]">{t('This bill was cancelled', 'यह बिल रद्द कर दिया गया')}{b.cancelled.on && `, ${date(b.cancelled.on)}`}</p>
          <p className="mt-1 t-label [overflow-wrap:anywhere]">{b.cancelled.reason}</p>
          {b.cancelled.by && <p className="mt-1.5 t-small">{t(`By ${b.cancelled.by}`, `${b.cancelled.by} ने`)}</p>}
        </div>
      )}
      {b.cancelled && me.can('bill.manage') && <ButtonLink to={`${base}/bills/new?month=${b.month.slice(0, 7)}`} tone="line" full icon={PaperPlaneTilt}>Bill {b.title.split(' ')[0]} again</ButtonLink>}
      {wide && pay}
      {wide && take}
      <DocActions doc={{ kind: 'bill', bill: b }} />
      {me.active.role !== 'resident' && me.can('bill.view') && <ButtonLink to={`${base}/dues/${b.unitId}`} tone="line" full icon={ListNumbers}>All of {b.unit}'s bills and payments</ButtonLink>}
    </div>
  )
  return (
    <>
      <div className={wide ? 'grid grid-cols-[minmax(0,1fr)_19rem] items-start gap-8' : 'space-y-5'}>
        {!wide && b.cancelled && side}
        <BillPaper bill={b} onReceipt={setReceipt} morph={travels() ? morph : undefined} />
        {(wide || !b.cancelled) && <div className={wide ? 'sticky top-[calc(5rem+var(--strip,0px))]' : ''}>{side}</div>}
      </div>
      {!wide && (pay || take) && <ActionBar>{pay || take}</ActionBar>}
      <ReceiptSheet id={receipt} known={[]} onClose={() => setReceipt(null)} />
    </>
  )
}

/** Less used and hard to undo, so it sits behind the dots. */
function OfficeMenu({ bill: b }: { bill: Invoice }) {
  const me = useMe()
  const [ask, setAsk] = useState(false)
  const api = useApi()
  const cancel = useAct(api.billing.voidInvoice.mutationOptions(), {
    touch: ['billing'],
    done: (r) => (r.returnedPaise ? `Cancelled. ${rupees(r.returnedPaise)} went back to ${b.unit}.` : 'Cancelled. The flat has been told.'),
    onDone: () => setAsk(false),
  })
  if (!me.can('bill.manage') || b.status === 'void') return null
  return (
    <>
      <Menu items={[{ label: 'Cancel this bill', icon: Prohibit, tone: 'stop', onClick: () => setAsk(true) }]} />
      <AskReason
        open={ask}
        onClose={() => setAsk(false)}
        title={`Cancel ${b.unit}'s bill for ${b.title}?`}
        body={
          b.paidPaise > 0
            ? `A bill is never edited. This cancels ${b.number} for good, puts the ${rupees(b.paidPaise)} already paid back on the flat's account, and frees the month to be billed again.`
            : `A bill is never edited. This cancels ${b.number} for good and frees the month, so ${b.unit} can be billed again with the right amounts.`
        }
        yes="Cancel bill"
        busy={cancel.busy}
        hint={`${b.billedTo ?? b.unit} reads this.`}
        most={200}
        onYes={(reason) => void cancel.run({ invoiceId: b.id, reason })}
      />
    </>
  )
}
