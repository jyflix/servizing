import { CaretRight } from '@phosphor-icons/react'
import { Link } from 'react-router'
import { rupeesShort } from '@shared/money'
import { addMonths, fmtMonth, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import type { Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { goto } from '@/lib/nav'
import { Meter } from '@/ui/charts'
import { Section } from '@/ui/Surface'

interface Share {
  id: string
  label: string
  now: number | null
  before: number | null
  /** Said under the label. */
  note: string
  to: string
}
const FIRST_DAYS = 5
const monthName = (m: string) => fmtMonth(m).split(' ')[0]!
const joined = (list: string[]) => list.join(', ').replace(/, ([^,]*)$/, ' and $1')

/** Four shares out of a hundred, each against a month ago: a notch in the bar shows where it stood. */
export function Shares({ overview: o }: { overview: Out['society']['overview'] }) {
  const base = useBase()
  const today = istDay(useNow(60_000))
  const { complaints: c, gate, money } = o
  const list: Share[] = [
    { id: 'time', label: 'Fixed on time', now: c.onTimePct, before: c.before.onTimePct, note: `${c.fixed} complaints fixed in 30 days`, to: `${base}/reports` },
    { id: 'visit', label: 'Fixed at the first visit', now: c.firstVisitPct, before: c.before.firstVisitPct, note: 'Nobody had to come twice', to: `${base}/reports` },
    ...(money ? [{ id: 'money', label: `${monthName(money.month)} bills paid`, now: money.collectionPct, before: money.before.collectionPct, note: money.billedPaise ? `${rupeesShort(money.billedPaidPaise)} of ${rupeesShort(money.billedPaise)}` : 'No bills have gone out for it', to: `${base}/money` }] : []),
    { id: 'gate', label: 'Gate calls answered by the flat', now: gate.answeredPct, before: gate.before.answeredPct, note: gate.overrides ? `${gate.overrides} let in without an answer` : 'Nobody let in without an answer', to: `${base}/reports?view=gate` },
  ]
  const known = list.filter((s) => s.now !== null)
  if (!known.length) return null
  // In the first days of a month a handful of flats makes the whole difference. Both figures are shown, and nobody is alarmed by them.
  const young = Number(today.slice(8)) <= FIRST_DAYS
  const change = (s: Share) => (s.now === null || s.before === null || (s.id === 'money' && young) ? 0 : s.now - s.before)
  const worse = known.filter((s) => change(s) <= -2).sort((a, b) => change(a) - change(b))
  const better = known.filter((s) => change(s) >= 2)
  const short: Record<string, string> = { time: 'on-time repairs', visit: 'first-visit repairs', money: 'collections', gate: 'answers at the gate' }
  const say = worse.length ? `${joined(worse.map((s) => short[s.id]!))} are behind last month` : better.length ? `${joined(better.map((s) => short[s.id]!))} are ahead of last month` : 'About the same as last month'
  return (
    <Section title={say.charAt(0).toUpperCase() + say.slice(1)}>
      <ul className="card ruled overflow-clip">
        {list.map((s) => {
          const d = change(s)
          return (
            <li key={s.id}>
              <Link to={s.to} viewTransition onClick={() => goto('push')} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2 px-4 py-3.5 transition-colors duration-100 hover:bg-slab/50 active:bg-slab min-[700px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_7.5rem]">
                <span className="min-w-0">
                  <span className="block font-[620] leading-snug">{s.label}</span>
                  <span className="block t-small text-ink-2">{s.note}</span>
                </span>
                <span className="relative order-last col-span-2 block min-[700px]:order-none min-[700px]:col-span-1">
                  {s.now === null ? <span className="block h-2.5 rounded-full bg-slab" /> : <Meter value={s.now} label={s.label} tone={d <= -2 ? 'bay' : 'enamel'} />}
                  {s.before !== null && (
                    <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 rounded-full bg-ink shadow-[0_0_0_2px_var(--card)]" style={{ left: `${s.before}%` }} aria-hidden />
                  )}
                </span>
                <span className="flex items-baseline justify-end gap-2 whitespace-nowrap">
                  <span className="text-[1.375rem] t-figure t-num">{s.now === null ? 'None yet' : `${s.now}%`}</span>
                  {s.before !== null && <span className={cx('t-small t-num', d <= -2 ? 'text-bay-text' : 'text-ink-2')}>was {s.before}%</span>}
                  <CaretRight size={14} weight="bold" className="hidden self-center text-ink-3 min-[1100px]:block" aria-hidden />
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="mt-2.5 px-1 t-small text-ink-3">The last 30 days against the 30 before.{money && ` Bills are compared with ${monthName(addMonths(money.month, -1))} on this day of the month.`} The dark mark is where it stood.</p>
    </Section>
  )
}
