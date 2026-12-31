import { CaretDown, CaretRight } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { rupees } from '@shared/money'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { goto, useMorph } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Await, Skeleton } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { useTravel } from './hooks'
import { Paper } from './Paper'
import { billState, lineBasis, lineLabel, useDates, type Bill } from './words'

/**
 * What the big figure is made of. One bill shows all its lines at once; with several, each opens on a tap and the newest is
 * already open, because that is the one people are asking about.
 */
export function OpenedBills({ bills, billTo, checking }: { bills: readonly Bill[]; billTo: (id: string) => string; checking: boolean }) {
  const [open, setOpen] = useState<string | null>(bills[0]?.id ?? null)
  const many = bills.length > 1
  return (
    <Paper torn="both" className="py-3">
      {bills.map((b, i) => (
        <div key={b.id} className={cx(i > 0 && 'border-t border-line')}>
          <BillHead bill={b} to={billTo(b.id)} checking={checking} open={open === b.id} onToggle={many ? () => setOpen(open === b.id ? null : b.id) : undefined} />
          <AnimatePresence initial={false}>
            {open === b.id && (
              <motion.div initial={many ? { height: 0, opacity: 0 } : false} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.calm} className="overflow-hidden">
                <Lines id={b.id} to={billTo(b.id)} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}
    </Paper>
  )
}

function BillHead({ bill: b, to, checking, open, onToggle }: { bill: Bill; to: string; checking: boolean; open: boolean; onToggle?: () => void }) {
  const { t } = useWords()
  // The month's name travels to the head of the full bill. It is set in the same letters here, only smaller, so it grows and does not blur.
  const morph = useMorph(to)
  const name = useTravel<HTMLSpanElement>(morph)
  const { date, bill: named } = useDates()
  // "Due" under a payment that has been sent would only make people pay twice.
  const s = checking && b.outstandingPaise > 0 ? { tone: 'bay' as const, words: t('Being checked', 'जांच हो रही है') } : billState(b, t, date)
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        <span ref={name} className="block w-fit text-lg font-[780] leading-[1.1] tracking-[-0.006em] [font-stretch:114%]" style={morph}>{named(b)}</span>
        <Status tone={s.tone} bare className="mt-1">{s.words}</Status>
      </span>
      {onToggle && (
        <>
          <span className="font-[680] t-num">{rupees(b.outstandingPaise)}</span>
          <CaretDown size={17} weight="bold" className={cx('shrink-0 text-ink-3 transition-transform duration-150', open && 'rotate-180')} aria-hidden />
        </>
      )}
    </>
  )
  return onToggle ? (
    <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-[4.25rem] w-full items-center gap-3 px-5 py-3 text-left active:bg-slab/60">{inner}</button>
  ) : (
    <div className="flex items-center gap-3 px-5 pb-2 pt-3.5">{inner}</div>
  )
}

function Lines({ id, to }: { id: string; to: string }) {
  const api = useApi()
  const { t } = useWords()
  const { date } = useDates()
  const q = useQuery(api.billing.invoice.queryOptions({ invoiceId: id }))
  return (
    <Await query={q} skeleton={<div className="space-y-4 px-5 py-3">{[80, 60, 72, 66, 50].map((w) => <Skeleton key={w} className="h-9" />)}</div>}>
      {(b) => {
        const late = b.late.reduce((n, s) => n + s.amountPaise, 0)
        const paid = b.payments.reduce((n, p) => n + p.amountPaise, 0)
        return (
          <div className="px-5 pb-2">
            <ul>
              {b.lines.map((l) => <Item key={l.key} what={lineLabel(l, t)} how={lineBasis(l.basis, t)} sum={rupees(l.amountPaise)} />)}
              {b.gstPaise > 0 && <Item what="GST" how={lineBasis(b.gstBasis, t)} sum={rupees(b.gstPaise)} />}
              {late > 0 && <Item what={t('Late charge', 'देरी का शुल्क')} how={t(`Because it was not paid by ${date(b.dueOn)}`, `${date(b.dueOn)} तक भुगतान नहीं हुआ`)} sum={rupees(late)} />}
              {paid > 0 && b.outstandingPaise > 0 && <Item what={t('Already paid', 'पहले दिया गया')} how={t(`Last on ${date(b.payments.at(-1)!.paidOn)}`, `आखिरी बार ${date(b.payments.at(-1)!.paidOn)}`)} sum={rupees(-paid)} good />}
            </ul>
            <div className="flex items-baseline justify-between gap-4 border-t-2 border-ink/80 pb-1 pt-3">
              <span className="font-[680]">{b.outstandingPaise > 0 && (late > 0 || paid > 0) ? t('Left to pay', 'बाकी') : t('In all', 'कुल')}</span>
              <span className="text-xl t-figure t-num">{rupees(b.outstandingPaise > 0 ? b.outstandingPaise : b.totalPaise + late)}</span>
            </div>
            <Link to={to} viewTransition onClick={() => goto('push')} className="-mx-2 mt-1 flex min-h-12 items-center justify-between rounded-xl px-2 font-[640] text-enamel-text hover:bg-slab/60">
              {t('The full bill, to print or save', 'पूरा बिल, प्रिंट या सेव करने के लिए')}
              <CaretRight size={16} weight="bold" aria-hidden />
            </Link>
          </div>
        )
      }}
    </Await>
  )
}

const Item = ({ what, how, sum, good }: { what: string; how: string; sum: string; good?: boolean }) => (
  <li className="flex items-start justify-between gap-4 border-t border-dashed border-line py-2.5">
    <span className="min-w-0">
      <span className="block font-[600] leading-snug [overflow-wrap:anywhere]">{what}</span>
      <span className="mt-0.5 block t-small text-ink-2 [overflow-wrap:anywhere]">{how}</span>
    </span>
    <span className={cx('shrink-0 font-[640] t-num', good && 'text-go-text')}>{sum}</span>
  </li>
)
