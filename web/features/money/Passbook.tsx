import { ArrowDownLeft, Receipt as ReceiptIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo } from 'react'
import { Link } from 'react-router'
import { rupees } from '@shared/money'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { goto } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Status } from '@/ui/Lamp'
import { billState, book, paidBy, paymentState, useDates, type Bill, type Entry, type Payment } from './words'

/**
 * A flat's bills and payments as one book, the way a bank passbook reads: the day on the left, what it was, and the sum.
 * Money that came in is green with an arrow; everything opens what proves it.
 */
export function Passbook({ bills, payments, billTo, onPayment, more }: { bills: readonly Bill[]; payments: readonly Payment[]; billTo: (id: string) => string; onPayment: (id: string) => void; more: boolean }) {
  const { t } = useWords()
  const entries = useMemo(() => book(bills, payments), [bills, payments])
  return (
    <div className="card overflow-clip">
      <ul className="relative">
        {/* The red margin line of a ruled book. */}
        <span className="pointer-events-none absolute inset-y-0 left-[4.4rem] z-10 w-px bg-stop/35" aria-hidden />
        <AnimatePresence initial={false} mode="popLayout">
          {entries.map((e) => (
            <motion.li key={e.key} layout="position" initial={{ opacity: 0, y: -26 }} animate={{ opacity: 1, y: 0 }} transition={spring.calm} className="border-b border-line last:border-b-0">
              <Line entry={e} billTo={billTo} onPayment={onPayment} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {more && <p className="border-t border-line px-4 py-3.5 t-small text-ink-3">{t('The office keeps everything older than this. Ask them for it any time.', 'इससे पुराना हिसाब ऑफ़िस के पास है। कभी भी मांग सकते हैं।')}</p>}
    </div>
  )
}

function Line({ entry: e, billTo, onPayment }: { entry: Entry; billTo: (id: string) => string; onPayment: (id: string) => void }) {
  const { t } = useWords()
  const { date, bill: named } = useDates()
  const [d, ...rest] = date(e.on).split(' ')
  const base = 'grid w-full grid-cols-[4.4rem_minmax(0,1fr)_auto] items-center text-left transition-colors duration-100 hover:bg-slab/50 active:bg-slab'
  const day = (
    <span className="self-stretch px-2 py-3 text-center leading-tight text-ink-2">
      <span className="block text-lg font-[720] text-ink t-num">{d}</span>
      <span className="block break-words text-[0.75rem] leading-tight">{rest.join(' ')}</span>
    </span>
  )
  if (e.kind === 'bill') {
    const b = e.bill
    const s = billState(b, t, date)
    return (
      <Link to={billTo(b.id)} viewTransition onClick={() => goto('push')} className={base}>
        {day}
        <span className="min-w-0 px-3.5 py-3">
          <span className={cx('block font-[620] leading-snug', b.status === 'void' && 'text-ink-3 line-through decoration-1')}>{t(`Bill for ${named(b)}`, `${named(b)} का बिल`)}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <Status tone={s.tone} bare>{s.words}</Status>
            {b.latePaise > 0 && <span className="t-small text-ink-3">{t(`+ ${rupees(b.latePaise)} late charge`, `+ ${rupees(b.latePaise)} देरी का शुल्क`)}</span>}
          </span>
        </span>
        <span className={cx('py-3 pr-4 font-[650] t-num', b.status === 'void' && 'text-ink-3 line-through decoration-1')}>{rupees(b.totalPaise)}</span>
      </Link>
    )
  }
  const p = e.payment
  const s = paymentState(p, t)
  const counted = p.status === 'confirmed'
  return (
    <button type="button" onClick={() => onPayment(p.id)} className={base}>
      {day}
      <span className="min-w-0 px-3.5 py-3">
        <span className="flex items-center gap-1.5 font-[620] leading-snug">
          {counted && <ArrowDownLeft size={16} weight="bold" className="shrink-0 text-go-text" aria-hidden />}
          {t(`Paid ${paidBy(p.method, t)}`, `${paidBy(p.method, t)} भुगतान`)}
        </span>
        <span className="mt-1 block t-small">
          {counted ? <span className="inline-flex items-center gap-1 text-ink-2 [overflow-wrap:anywhere]"><ReceiptIcon size={14} weight="bold" className="shrink-0" aria-hidden />{t('Receipt', 'रसीद')} {p.receiptNo}</span> : <Status tone={s.tone} live={s.live} bare>{s.words}</Status>}
        </span>
      </span>
      <span className={cx('py-3 pr-4 font-[650] t-num', counted ? 'text-go-text' : 'text-ink-3', p.status === 'rejected' && 'line-through decoration-1')}>{rupees(p.amountPaise)}</span>
    </button>
  )
}
