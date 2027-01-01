import { addDays, addMonths, daysBetween } from '@shared/time'
import { cx } from '@/lib/cx'
import { useUpkeepWords, type Vendor } from './words'

/** The stretch of time all contracts are drawn on: a little of the past, and as far ahead as the last of them runs, up to a year and a bit. */
export interface Span {
  from: string
  to: string
  months: { at: number; month: string }[]
  today: number
}
export function spanOf(ends: (string | null)[], today: string): Span {
  const last = ends.filter((d): d is string => d !== null).sort().at(-1) ?? addDays(today, 365)
  const from = addDays(today, -75)
  const far = Math.min(430, Math.max(200, daysBetween(today, last) + 34))
  const to = addDays(today, far)
  const whole = daysBetween(from, to)
  const months: Span['months'] = []
  for (let m = addMonths(from.slice(0, 7), 1); `${m}-01` < to; m = addMonths(m, 1)) months.push({ at: (daysBetween(from, `${m}-01`) / whole) * 100, month: m })
  return { from, to, months, today: (daysBetween(from, today) / whole) * 100 }
}
const place = (s: Span, day: string) => Math.min(100, Math.max(0, (daysBetween(s.from, day) / daysBetween(s.from, s.to)) * 100))

const fill = { ok: 'bg-enamel', soon: 'bg-bay', expired: 'bg-stop' }
/** One contract. What has gone by is pale; what is left is the colour of how much is left. */
export function ContractBand({ vendor: v, span: s, className }: { vendor: Pick<Vendor, 'contractFrom' | 'contractTo' | 'state'>; span: Span; className?: string }) {
  if (!v.contractTo || !v.state) return null
  const start = place(s, v.contractFrom ?? s.from)
  const end = place(s, v.contractTo)
  const over = v.state === 'expired'
  const cut = !v.contractFrom || v.contractFrom < s.from
  const beyond = v.contractTo > s.to
  return (
    <span className={cx('relative block h-9', className)} aria-hidden>
      <span className={cx('absolute top-1/2 h-3 -translate-y-1/2', cut ? 'rounded-r-sm' : 'rounded-l-full', over ? 'bg-stop-soft shadow-[inset_0_0_0_1.5px_var(--stop)]' : 'bg-slab-2')} style={{ left: `${start}%`, width: `${Math.max(0, Math.min(end, s.today) - start)}%` }} />
      {!over && <span className={cx('absolute top-1/2 h-3 -translate-y-1/2', beyond ? '' : 'rounded-r-full', fill[v.state])} style={{ left: `${s.today}%`, width: `${Math.max(0.6, end - s.today)}%` }} />}
      {over && <span className="absolute top-1/2 h-0 -translate-y-1/2 border-t-2 border-dashed border-stop" style={{ left: `${end}%`, width: `${s.today - end}%` }} />}
      <span className="absolute inset-y-0 w-[2px] bg-ink" style={{ left: `calc(${s.today}% - 1px)` }} />
    </span>
  )
}

/** The months above the bands. */
export function BandMonths({ span: s, today }: { span: Span; today: string }) {
  const { month, hi } = useUpkeepWords()
  // As many names as fit side by side in the narrowest place this is drawn, a panel on a phone.
  const every = Math.ceil(s.months.length / (hi ? 6 : 9))
  return (
    <span className="relative block h-7 text-ink-3 t-small" aria-hidden>
      {s.months.filter((_, i) => i % every === 0).map((m) => Math.abs(m.at - s.today) > 12 && m.at < 96 && <span key={m.at} className="absolute bottom-1 -translate-x-1/2" style={{ left: `${m.at}%` }}>{month(m.month)}</span>)}
      <span className="absolute bottom-1 -translate-x-1/2 font-[720] text-ink" style={{ left: `${s.today}%` }}>{today}</span>
    </span>
  )
}
