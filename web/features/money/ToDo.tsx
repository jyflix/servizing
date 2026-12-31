import { CaretRight, CheckCircle } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { Link } from 'react-router'
import { plural, rupees } from '@shared/money'
import { addDays, addMonths, daysBetween, fmtAgo, fmtDate, fmtMonth, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi, type Out } from '@/lib/api'
import { goto } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { SkeletonRows } from '@/ui/Feedback'
import { Section } from '@/ui/Surface'

interface Job {
  key: string
  n: number
  what: string
  sub: string
  to: string
}
/** A cheque takes a few days to clear. After ten it will not come back. */
const CLEARS_IN = 10
/** How long before the usual day the next month's bills are worth a look. */
const AHEAD = 7

/** What is waiting for somebody, most pressing first. Each line leads to the place where it is done. */
export function ToDo({ overview: o }: { overview: Out['billing']['overview'] }) {
  const api = useApi()
  const base = useBase()
  const me = useMe()
  const today = istDay()
  const manage = me.can('bill.manage')
  const next = addMonths(o.month, 1)
  const rateQ = useQuery(api.billing.rates.queryOptions())
  const rates = rateQ.data
  const soon = rates ? daysBetween(today, `${next}-${String(Math.min(28, rates.issueDay)).padStart(2, '0')}`) <= AHEAD : false
  const thisQ = useQuery(api.billing.preview.queryOptions({ month: o.month }, { enabled: manage }))
  const nextQ = useQuery(api.billing.preview.queryOptions({ month: next }, { enabled: manage && soon }))
  const chequeQ = useQuery(api.billing.payments.queryOptions({ method: 'cheque', status: 'confirmed' }))
  const spendQ = useQuery(api.expenses.summary.queryOptions({ months: 1 }, { enabled: me.can('expense.view') }))
  const [thisMonth, nextMonth, spend] = [thisQ.data?.totals, nextQ.data?.totals, spendQ.data]
  const cheques = chequeQ.data?.items.filter((p) => p.paidOn >= addDays(today, -CLEARS_IN)) ?? []
  // Shown once, whole. A list that grows line by line moves under the finger.
  const waiting = [rateQ, thisQ, nextQ, chequeQ, spendQ].some((q) => q.isLoading)
  const [this_, coming] = [fmtMonth(o.month).split(' ')[0], fmtMonth(next).split(' ')[0]]
  const approver = me.can('expense.approve')

  const jobs: (Job | false | null | undefined | 0)[] = [
    o.toCheck.count > 0 && { key: 'check', n: o.toCheck.count, what: `${o.toCheck.count === 1 ? 'payment' : 'payments'} to check`, sub: `${rupees(o.toCheck.amountPaise)}${o.toCheck.oldestAt ? `, the oldest ${ago(o.toCheck.oldestAt)}` : ''}`, to: `${base}/payments` },
    approver && spend && spend.waiting.count > 0 && { key: 'approve', n: spend.waiting.count, what: `${spend.waiting.count === 1 ? 'bill' : 'bills'} to approve`, sub: `${rupees(spend.waiting.amountPaise)} the society is asked to spend`, to: `${base}/expenses?tab=pending` },
    thisMonth && thisMonth.newBills > 0 && { key: 'this', n: thisMonth.newBills, what: `${this_} ${thisMonth.newBills === 1 ? 'bill' : 'bills'} not sent`, sub: thisMonth.alreadyIssued ? 'These flats were left out. Sending adds only them.' : `${rupees(thisMonth.newPaise)} in all`, to: `${base}/bills/new?month=${o.month}` },
    nextMonth && nextMonth.newBills > 0 && { key: 'next', n: nextMonth.newBills, what: `${coming} ${nextMonth.newBills === 1 ? 'bill' : 'bills'} to look at`, sub: `${rupees(nextMonth.newPaise)}, usually sent around ${fmtDate(`${next}-${String(rates!.issueDay).padStart(2, '0')}`)}`, to: `${base}/bills/new?month=${next}` },
    manage && spend && spend.unpaid.count > 0 && { key: 'pay', n: spend.unpaid.count, what: `approved ${spend.unpaid.count === 1 ? 'bill' : 'bills'} to pay`, sub: `${rupees(spend.unpaid.amountPaise)} to vendors and staff`, to: `${base}/expenses?tab=approved` },
    cheques.length > 0 && { key: 'cheques', n: cheques.length, what: `${cheques.length === 1 ? 'cheque' : 'cheques'} still clearing`, sub: `${rupees(cheques.reduce((n, p) => n + p.amountPaise, 0))}. Say so here if one comes back.`, to: `${base}/payments?method=cheque&month=any` },
    o.flatsOverdue > 0 && { key: 'late', n: o.flatsOverdue, what: `${o.flatsOverdue === 1 ? 'flat is' : 'flats are'} late`, sub: `${rupees(o.overduePaise)} past its date`, to: `${base}/dues` },
  ]
  const list = jobs.filter((j): j is Job => Boolean(j))
  return (
    <Section title="What needs doing">
      {waiting ? (
        <SkeletonRows rows={4} />
      ) : list.length ? (
        <ul className="card overflow-clip">
          <AnimatePresence initial={false} mode="popLayout">
            {list.map((j) => (
              <motion.li key={j.key} exit={{ opacity: 0, x: 40, transition: { duration: 0.14 } }} transition={spring.calm} className="border-b border-line last:border-b-0">
                <Link to={j.to} viewTransition onClick={() => goto('push')} aria-label={`${plural(j.n, '').trim()} ${j.what}`} className="flex min-h-[4.25rem] items-center gap-4 py-2.5 pl-4 pr-4 hover:bg-slab/50 active:bg-slab">
                  <span className="w-[3.5rem] shrink-0 text-right text-[1.75rem] t-figure text-enamel-text t-num">{j.n}</span>
                  <span className="min-w-0 flex-1"><span className="block font-[660] leading-snug">{j.what}</span><span className="mt-0.5 block t-small text-ink-2">{j.sub}</span></span>
                  <CaretRight size={16} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
                </Link>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        <p className="flex items-center gap-3 rounded-card bg-go-soft px-4 py-4 font-[620] text-go-text"><CheckCircle size={26} weight="fill" className="shrink-0" aria-hidden />Nothing is waiting for you.</p>
      )}
    </Section>
  )
}
/** `yesterday, 9:20 pm` in the middle of a sentence. */
const ago = (at: Date) => fmtAgo(at).replace(/^./, (c) => c.toLowerCase())
