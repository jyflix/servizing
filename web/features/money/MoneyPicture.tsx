import type { ReactNode } from 'react'
import { count, rupees, type Paise } from '@shared/money'
import type { Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { Split } from '@/ui/charts'

type Overview = Out['billing']['overview']

/**
 * Billed, collected and outstanding are not three numbers but one: what was billed is what has come in plus what has not, and what
 * is outstanding is that same gap plus whatever older bills still owe. So they are one bar, with a bracket for each.
 */
export function MoneyPicture({ o }: { o: Overview }) {
  const left = Math.max(0, o.billedPaise - o.billedPaidPaise)
  const other = Math.max(0, o.outstandingPaise - left)
  const month = o.title.split(' ')[0]!
  const parts = [
    { key: 'in', label: 'Paid', value: o.billedPaidPaise, color: 'var(--go)', sub: `${count(o.paidBills)} of ${count(o.bills)} flats` },
    { key: 'left', label: `${month}, not paid yet`, value: left, color: 'var(--bay)', sub: `${count(o.bills - o.paidBills)} flats` },
    { key: 'other', label: 'From other months', value: other, color: 'var(--stop)', sub: o.latePaise ? `with ${rupees(o.latePaise)} late charge` : '' },
  ]
  if (!o.billedPaise && !o.outstandingPaise)
    return (
      <section>
        <p className="text-[1.75rem] font-[760] leading-[1.14] [font-stretch:108%] min-[900px]:text-[2.125rem]">Nobody owes anything, and no {month} bill has gone out yet.</p>
        {o.advancePaise > 0 && <p className="mt-3 text-ink-2">{rupees(o.advancePaise)} is held as advances.</p>}
      </section>
    )
  return (
    <section>
      <h2 className="max-w-[22ch] text-[1.75rem] font-[760] leading-[1.14] [font-stretch:108%] min-[900px]:text-[2.25rem]">
        {o.billedPaise ? <><span className="text-go-text">{rupees(o.billedPaidPaise)}</span> of {month}'s {rupees(o.billedPaise)} is in</> : <>{rupees(o.outstandingPaise)} is still to come from earlier bills</>}
      </h2>
      <figure className="mt-6">
        {o.billedPaise > 0 && <Bracket parts={parts} from={0} to={2} side="top">Billed for {month} <b className="font-[720] text-ink t-num">{rupees(o.billedPaise)}</b></Bracket>}
        <div className="[&_[role=img]]:h-16 [&_ul]:hidden"><Split tall parts={parts} format={rupees} /></div>
        {o.outstandingPaise > 0 && <Bracket parts={parts} from={1} to={3} side="bottom">Outstanding <b className="font-[720] text-ink t-num">{rupees(o.outstandingPaise)}</b></Bracket>}
      </figure>
      <ul className="mt-5 grid gap-x-8 gap-y-3 min-[620px]:grid-cols-3">
        {parts.filter((p) => p.value > 0).map((p) => (
          <li key={p.key} className="flex items-start gap-2.5 min-[620px]:block">
            <span className="mt-1.5 size-3 shrink-0 rounded-[4px] min-[620px]:mr-2 min-[620px]:inline-block" style={{ background: p.color }} aria-hidden />
            <span className="flex-1 min-[620px]:inline"><span className="t-label text-ink-2">{p.label}</span></span>
            <span className="text-right min-[620px]:mt-1 min-[620px]:block min-[620px]:text-left"><span className="block text-lg font-[700] leading-tight t-num">{rupees(p.value)}</span><span className="block t-small text-ink-3">{p.sub}</span></span>
          </li>
        ))}
      </ul>
      <p className="mt-4 t-small text-ink-3">
        {rupees(o.collectedPaise)} came in during {month}, for bills of any month.{o.advancePaise > 0 && ` ${rupees(o.advancePaise)} is held as advances.`}
      </p>
    </section>
  )
}

/** Spans some parts of the bar and says what they are together. It shares the bar's own proportions, so the ends always meet. */
function Bracket({ parts, from, to, side, children }: { parts: { key: string; value: Paise }[]; from: number; to: number; side: 'top' | 'bottom'; children: ReactNode }) {
  const top = side === 'top'
  const shown = parts.map((p, i) => ({ ...p, inside: i >= from && i < to })).filter((p) => p.value > 0)
  const span = shown.filter((p) => p.inside).reduce((n, p) => n + p.value, 0)
  const before = shown.slice(0, shown.findIndex((p) => p.inside)).reduce((n, p) => n + p.value, 0)
  const after = shown.reduce((n, p) => n + p.value, 0) - span - before
  const words = <p className={cx('t-label text-ink-2', !top && 'text-right')}>{children}</p>
  return (
    <>
      {top && words}
      <div className={cx('flex gap-0.5', top ? 'mb-1.5 mt-1.5' : 'mb-1.5 mt-1.5')} aria-hidden>
        {before > 0 && <span style={{ flexGrow: before, flexBasis: 0 }} />}
        <span className={cx('h-2 border-x-2 border-ink-3', top ? 'border-t-2' : 'border-b-2')} style={{ flexGrow: span, flexBasis: 0 }} />
        {after > 0 && <span style={{ flexGrow: after, flexBasis: 0 }} />}
      </div>
      {!top && words}
    </>
  )
}
