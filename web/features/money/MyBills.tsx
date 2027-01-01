import { ChartPieSlice, Hourglass, Receipt as ReceiptIcon, WarningCircle } from '@phosphor-icons/react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Navigate } from 'react-router'
import { rupees } from '@shared/money'
import { DAY } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Row, Rows, Section, Tile } from '@/ui/Surface'
import { allBeingChecked, Due } from './Due'
import { OpenedBills } from './OpenedBill'
import { lineName } from './lines'
import { Passbook } from './Passbook'
import { useChosenInView } from './hooks'
import { PaySheet, type PayStep } from './PaySheet'
import { RateNews } from './RateNews'
import { ReceiptSheet } from './ReceiptSheet'
import { lineBasis, useDates, type MyBillsData, type Payment } from './words'

/** What I owe, why, and proof of everything I have paid. */
export function MyBills() {
  const { t } = useWords()
  const api = useApi()
  const me = useMe()
  const base = useBase()
  const [bill] = useParam('bill')
  const [asked, setFlat] = useParam('flat')
  // An old link may name a flat that is no longer theirs.
  const flat = me.homes.some((h) => h.unitId === asked && h.status === 'active') ? asked! : undefined
  // Somebody with several flats is here about the one that owes. It is chosen once: paying it must not turn the page to another.
  const [owing, setOwing] = useState<string | null>(null)
  const q = useQuery(api.billing.myBills.queryOptions({ unitId: flat ?? (owing || undefined) }))
  if (!flat && owing === null && q.data) setOwing((q.data.outstandingPaise === 0 && q.data.flats.find((f) => f.outstandingPaise > 0)?.unitId) || '')
  usePaymentElsewhere(q.data, setFlat)
  if (bill) return <Navigate to={`${base}/bills/${bill}`} replace />
  return (
    <Page title={t('Bills', 'बिल')} actions={<TopActions />} wide className="!max-w-6xl">
      <Await query={q} skeleton={<Loading />}>
        {(d) => (
          <>
            {d.flats.length > 1 && <Flats flats={d.flats} value={d.unitId} onChange={setFlat} />}
            <Book key={d.unitId} data={d} />
          </>
        )}
      </Await>
    </Page>
  )
}

const holds = (d: MyBillsData, payment: string) => [...d.claims, ...d.payments].some((p) => p.id === payment)
/** A message may be about a payment for another of their flats. Then the page turns to that flat, so the payment is seen with its own bills. */
function usePaymentElsewhere(d: MyBillsData | undefined, open: (unitId: string) => void) {
  const api = useApi()
  const [payment] = useParam('payment')
  const others = d && payment && !holds(d, payment) ? d.flats.filter((f) => f.unitId !== d.unitId) : []
  const found = useQueries({ queries: others.map((f) => api.billing.myBills.queryOptions({ unitId: f.unitId })) }).find((q) => q.data && holds(q.data, payment!))?.data?.unitId
  useEffect(() => {
    if (found) open(found)
  }, [found]) // eslint-disable-line react/exhaustive-deps
}

function Book({ data: d }: { data: MyBillsData }) {
  const { t } = useWords()
  const { date } = useDates()
  const base = useBase()
  const wide = useWide()
  const [receipt, setReceipt] = useParam('payment')
  const [asked, setAsked] = useParam('pay')
  /** The bill whose page they pressed Pay on. */
  const [settle, setSettle] = useParam('for')
  const news = useArrival(d.payments)
  const grown = useMe().can('gate.approve')
  const pay = grown && (asked === 'tell' || asked === 'pay') ? (asked as PayStep) : null
  const open = d.bills.filter((b) => b.outstandingPaise > 0)
  const shown = open.length ? open : d.bills.filter((b) => b.status !== 'void').slice(0, 1)
  const billTo = (id: string) => `${base}/bills/${id}`
  if (!d.bills.length && !d.payments.length && !d.claims.length)
    return (
      <>
        <Empty icon={ReceiptIcon} title={t('No bills yet', 'अभी कोई बिल नहीं')}>{t('The first one comes here with every amount explained, and we send you a message.', 'पहला बिल यहां पूरे हिसाब के साथ आएगा, और हम संदेश भेजेंगे।')}</Empty>
        {d.nextBill.length > 0 && <NextBill data={d} />}
      </>
    )
  const ledger = (
    <Section title={t('Passbook', 'पासबुक')} action={<span className="t-small text-ink-3">{t('Tap for the bill or receipt', 'बिल या रसीद के लिए दबाएं')}</span>}>
      <Passbook bills={d.bills} payments={[...d.claims, ...d.payments]} billTo={billTo} onPayment={setReceipt} more={d.moreBills || d.morePayments} />
    </Section>
  )
  return (
    <div className={cx(wide ? 'grid grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] items-start gap-x-12' : 'space-y-7')}>
      <div className="space-y-7">
        <Due data={d} news={news} onPay={grown ? () => setAsked('pay') : undefined} onReceipt={setReceipt} />
        {/* When a payment goes through, the words above change size. The papers below slide to their new place instead of jumping there. */}
        <motion.div layout="position" transition={spring.calm} className="space-y-7">
          <Notes data={d} onTell={grown ? () => setAsked('tell') : undefined} onOpen={setReceipt} />
          <RateNews unit={d.unit} areaSqft={d.areaSqft} />
          {shown.length > 0 && <OpenedBills bills={shown} billTo={billTo} checking={allBeingChecked(d)} />}
          {d.nextBill.length > 0 && <NextBill data={d} />}
          {!wide && <Whereabouts />}
        </motion.div>
      </div>
      <div className="space-y-7">
        {ledger}
        {wide && <Whereabouts />}
      </div>
      <PaySheet data={d} start={pay} settle={settle} onClose={() => { setAsked(null); setSettle(null) }} onAway={() => setAsked('tell')} />
      <ReceiptSheet id={receipt} known={[...d.claims, ...d.payments]} onClose={() => setReceipt(null)} onTellAgain={grown ? () => setAsked('tell') : undefined} />
      <span className="sr-only" aria-live="polite">{news && t(`Payment of ${rupees(news.amountPaise)} received, ${date(news.paidOn)}`, `${rupees(news.amountPaise)} का भुगतान मिल गया`)}</span>
    </div>
  )
}

/** A payment that has just been confirmed while the page was open, whether it was sent from here or handed over at the office. */
function useArrival(payments: readonly Payment[]): Payment | null {
  const [seen, setSeen] = useState(() => ({ ids: new Set(payments.map((p) => p.id)), news: null as Payment | null }))
  // Found while drawing and not after it, or the page would show its old words for one frame before the good news.
  const came = payments.find((p) => p.status === 'confirmed' && !seen.ids.has(p.id))
  if (came) setSeen({ ids: new Set(payments.map((p) => p.id)), news: came })
  return came ?? seen.news
}

/** Things that would otherwise lead to a second payment or a phone call: part of it being checked, or one that did not count. */
function Notes({ data: d, onTell, onOpen }: { data: MyBillsData; onTell?: () => void; onOpen: (id: string) => void }) {
  const { t } = useWords()
  const { date } = useDates()
  // One payment that covers everything is already said at the top. Two are listed, because the top only names their sum.
  const all = allBeingChecked(d)
  const claims = all && d.claims.length < 2 ? [] : d.claims
  // By when it was decided and not by when it was paid: a cheque can come back long after newer payments went through.
  const latest = [...d.payments].filter((p) => p.decidedAt).sort((a, b) => b.decidedAt!.getTime() - a.decidedAt!.getTime())[0]
  // Old news after two weeks, or once they have paid again.
  const trouble = latest?.status === 'rejected' && Date.now() - latest.decidedAt!.getTime() < 14 * DAY && !d.claims.length && d.outstandingPaise > 0 ? latest : null
  if (!claims.length && !trouble) return null
  return (
    <ul className="space-y-2.5">
      <AnimatePresence initial={false} mode="popLayout">
        {claims.map((c) => (
          <motion.li key={c.id} layout exit={{ opacity: 0, x: 60, transition: { duration: 0.16 } }} transition={spring.calm}>
            <button type="button" onClick={() => onOpen(c.id)} className="flex w-full items-center gap-3.5 rounded-card bg-bay-soft p-4 text-left text-bay-text">
              <Hourglass size={26} weight="duotone" className="shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-[660] leading-snug">{t(`${rupees(c.amountPaise)} is being checked`, `${rupees(c.amountPaise)} की जांच हो रही है`)}</span>
                <span className="mt-0.5 block t-label">{all ? t(`Paid on ${date(c.paidOn)}`, `${date(c.paidOn)} को दिया`) : t(`Paid on ${date(c.paidOn)}. It is already taken off the figure above.`, `${date(c.paidOn)} को दिया। ऊपर की रकम से घटा दिया गया है।`)}</span>
              </span>
            </button>
          </motion.li>
        ))}
        {trouble && (
          <motion.li key={trouble.id} layout transition={spring.calm} className="rounded-card bg-stop-soft p-4 text-stop-text">
            <p className="flex items-start gap-3">
              <WarningCircle size={26} weight="duotone" className="shrink-0" aria-hidden />
              <span className="min-w-0">
                <span className="block font-[680] leading-snug">{trouble.reversed && trouble.method === 'cheque' ? t(`Your cheque for ${rupees(trouble.amountPaise)} came back`, `आपका ${rupees(trouble.amountPaise)} का चेक वापस आ गया`) : t(`The office could not match ${rupees(trouble.amountPaise)}`, `ऑफिस को ${rupees(trouble.amountPaise)} नहीं मिले`)}</span>
                {trouble.note && <span className="mt-0.5 block t-label [overflow-wrap:anywhere]">{trouble.note}</span>}
              </span>
            </p>
            <div className="mt-3.5 flex flex-wrap gap-2">
              {!trouble.reversed && onTell && <Button size="s" tone="line" onClick={onTell}>{t('Send the number again', 'नंबर फिर से भेजें')}</Button>}
              <Button size="s" tone="line" onClick={() => onOpen(trouble.id)}>{t('Details', 'पूरी जानकारी')}</Button>
            </div>
          </motion.li>
        )}
      </AnimatePresence>
    </ul>
  )
}

type Coming = MyBillsData['nextBill'][number]
/** The parts and the labour of one job belong together: one line for the complaint, and what went into it underneath. */
function byJob(list: readonly Coming[]): Coming[][] {
  const jobs = new Map<string, Coming[]>()
  for (const c of list) {
    const key = c.source === 'ticket' && c.sourceId ? c.sourceId : c.id
    jobs.set(key, [...(jobs.get(key) ?? []), c])
  }
  return [...jobs.values()]
}

/** Nothing on a bill should come as a surprise, so extras show here from the day they are added. */
function NextBill({ data: d }: { data: MyBillsData }) {
  const { t } = useWords()
  const base = useBase()
  const total = d.nextBill.reduce((n, c) => n + c.amountPaise, 0)
  return (
    <Section title={t('Coming on the next bill', 'अगले बिल में जुड़ेगा')} action={<span className="font-[650] t-num">{rupees(total)}</span>}>
      <Rows>
        {byJob(d.nextBill).map((job) => {
          const first = job[0]!
          const number = /,? complaint (#\d+)$/.exec(first.label)
          const bare = (c: Coming) => lineName(c.label, t, true)
          return (
            <Row
              key={first.id}
              to={first.source === 'ticket' && first.sourceId ? `${base}/complaints/${first.sourceId}` : undefined}
              title={job.length > 1 && number ? t(`Work for complaint ${number[1]}`, `शिकायत ${number[1]} का काम`) : bare(first)}
              sub={job.length > 1 ? <>{job.map((c) => <span key={c.id} className="block">{bare(c)}{bare(c).includes('₹') ? '' : `, ${rupees(c.amountPaise)}`}</span>)}</> : lineBasis(first.basis, t)}
              end={<span className="font-[620] t-num">{rupees(job.reduce((n, c) => n + c.amountPaise, 0))}</span>}
            />
          )
        })}
      </Rows>
      {d.gst !== 'none' && (
        <p className="mt-2 px-1 t-small text-ink-3">
          {d.gst === 'always' ? t('GST of 18% is added on the bill.', 'बिल में 18% GST जुड़ेगा।') : t('GST of 18% is added if the bill comes to more than ₹7,500.', 'बिल ₹7,500 से ज़्यादा हुआ तो 18% GST जुड़ेगा।')}
        </p>
      )}
    </Section>
  )
}

function Whereabouts() {
  const { t } = useWords()
  const base = useBase()
  return (
    <Rows>
      <Row to={`${base}/bills/where-it-goes`} lead={<Tile icon={ChartPieSlice} tone="enamel" size={44} />} title={t('Where the money goes', 'पैसा कहां जाता है')} sub={t('What the society spent, for each square foot', 'सोसाइटी ने हर वर्ग फुट पर क्या खर्च किया')} />
    </Rows>
  )
}

/** More than one flat: each by its plate, with what it owes, so the one that needs paying is plain. */
function Flats({ flats, value, onChange }: { flats: MyBillsData['flats']; value: string; onChange: (id: string) => void }) {
  const { t } = useWords()
  const row = useChosenInView<HTMLDivElement>(value)
  return (
    <div ref={row} role="radiogroup" aria-label={t('Which flat', 'कौन सा फ्लैट')} className="scroll-x -mx-4 -mt-[3px] flex gap-2.5 px-4 py-[5px] md:mx-0 md:px-0">
      {flats.map((f) => {
        const on = f.unitId === value
        return (
          <button key={f.unitId} type="button" role="radio" aria-checked={on} onClick={() => onChange(f.unitId)} className={cx('flex min-h-14 shrink-0 items-center gap-3 rounded-2xl py-2 pl-3 pr-4 transition-transform duration-100 active:scale-[0.97]', on ? 'bg-card shadow-[inset_0_0_0_2.5px_var(--enamel-text)]' : 'bg-slab/70')}>
            <Plate label={f.unit} />
            <span className={cx('t-label t-num', !f.outstandingPaise && 'text-go-text')}>{f.outstandingPaise ? rupees(f.outstandingPaise) : t('Paid', 'चुकता')}</span>
          </button>
        )
      })}
    </div>
  )
}

const Loading = () => (
  <div className="space-y-7 pt-2 min-[900px]:grid min-[900px]:grid-cols-2 min-[900px]:gap-x-12 min-[900px]:space-y-0">
    <div className="space-y-4">
      <Skeleton className="h-5 w-44" />
      <Skeleton className="h-24 w-72" />
      <Skeleton className="h-[4.5rem] rounded-[1.25rem]" />
      <Skeleton className="h-72 rounded-none" />
    </div>
    <SkeletonRows rows={6} />
  </div>
)
