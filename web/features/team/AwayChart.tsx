import { useLayoutEffect, useRef, useState } from 'react'
import { addDays, daysBetween, fmtMonth, fmtWeekday, istDay, istWeekday, startOfDay } from '@shared/time'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import type { Out } from '@/lib/api'
import { Button } from '@/ui/Button'
import { reasonIn } from './AskLeave'
import { first, useDays } from './words'

export type LeaveItem = Out['team']['leaves']['items'][number]
const roleOrder = ['guard', 'technician', 'supervisor', 'helpdesk', 'accountant', 'admin']
const LETTERS_HI = ['र', 'सो', 'मं', 'बु', 'गु', 'शु', 'श']
/** Columns narrower than this many rem run their dates together. */
const NARROWEST = 1.06

/** Who is away when, over the coming weeks. Agreed leave is solid, a request still open is an outline, so a clash shows itself. */
export function AwayChart({ items, picked, onPick }: { items: LeaveItem[]; picked: string | null; onPick: (id: string) => void }) {
  const wide = useWide()
  const { t, span, date, lang } = useDays()
  const today = istDay()
  const box = useRef<HTMLDivElement>(null)
  const [fits, setFits] = useState(14)
  const [all, setAll] = useState(false)
  // Two weeks on a phone, or as many days as larger text leaves room for.
  useLayoutEffect(() => {
    const el = box.current
    if (!el || wide) return
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      setFits(Math.max(7, Math.min(14, Math.floor((el.clientWidth / rem - 4.75) / NARROWEST))))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [wide])
  const last = items.reduce((d, l) => (l.status !== 'rejected' && l.toDay > d ? l.toDay : d), today)
  // As far ahead as somebody has asked, within what can still be read.
  const length = wide ? Math.min(42, Math.max(21, daysBetween(today, last) + 8)) : fits
  const days = Array.from({ length }, (_, i) => addDays(today, i))
  const end = days[length - 1]!
  const shown = items.filter((l) => l.status !== 'rejected' && l.toDay >= today && l.fromDay <= end)
  const people = [...new Map([...shown].sort((a, b) => roleOrder.indexOf(a.role ?? '') - roleOrder.indexOf(b.role ?? '') || (a.fromDay < b.fromDay ? -1 : 1)).map((l) => [l.userId, l])).values()]
  // In a big team the chart must not push the requests that wait for an answer off the screen.
  const most = wide ? 10 : 6
  const soonest = [...people].sort((a, b) => (a.fromDay < b.fromDay ? -1 : 1)).slice(0, all || people.length <= most + 2 ? undefined : most)
  const rows = people.filter((p) => soonest.includes(p))
  /** The reason stands after the bar when that is the only one in the row and there is room left. */
  const beside = (userId: string) => {
    const theirs = shown.filter((l) => l.userId === userId)
    return theirs.length === 1 && daysBetween(theirs[0]!.toDay, end) > 5 ? theirs[0] : undefined
  }
  if (!people.length)
    return <p className="rounded-card bg-slab px-5 py-4 font-[600] text-ink-2">{wide ? t('Nobody is away in the next three weeks.', 'अगले तीन हफ़्तों में कोई छुट्टी पर नहीं।') : t('Nobody is away in the next two weeks.', 'अगले दो हफ़्तों में कोई छुट्टी पर नहीं।')}</p>
  return (
    <div className="card overflow-clip px-4 pb-4 pt-3" role="group" aria-label={t('Who is away when', 'कौन कब छुट्टी पर')}>
      <div ref={box} className="grid" style={{ gridTemplateColumns: `${wide ? '9.5rem' : '4.75rem'} repeat(${days.length}, minmax(0, 1fr))` }}>
        <span />
        {days.map((d, i) => {
          // The month we are in goes without its name when the next one begins right beside it.
          const head = d.endsWith('-01') || (i === 0 && !days.slice(1, 3).some((x) => x.endsWith('-01')))
          return (
            <span key={d} className={cx('relative pb-2 pt-4 text-center leading-tight', d === today ? 'text-enamel-text' : istWeekday(startOfDay(d)) === 0 ? 'text-stop-text' : 'text-ink-3')}>
              {head && <span className="absolute left-0 top-0 whitespace-nowrap text-[0.75rem] font-[680] text-ink-2">{fmtMonth(d.slice(0, 7), false).split(' ')[0]}</span>}
              <span className="block text-[0.6875rem]">{lang === 'hi' ? LETTERS_HI[istWeekday(startOfDay(d))] : fmtWeekday(d, false).slice(0, 1)}</span>
              <span className={cx('block text-[0.75rem] font-[660] t-num', d === today && 'font-[800]')}>{Number(d.slice(8))}</span>
            </span>
          )
        })}
        {rows.map((p, r) => (
          <div key={p.userId} className="contents">
            <span className={cx('flex items-center border-line pr-2 t-label font-[640]', r > 0 && 'border-t')}><span className="truncate">{wide ? p.name : first(p.name)}</span></span>
            <span className={cx('relative h-11 border-line', r > 0 && 'border-t')} style={{ gridColumn: `2 / ${days.length + 2}` }}>
              <span aria-hidden className="absolute inset-y-0 left-0 rounded-md bg-enamel-soft/70" style={{ width: `${100 / days.length}%` }} />
              {wide && beside(p.userId) && <span aria-hidden className="absolute inset-y-0 flex items-center truncate pl-2.5 t-small text-ink-2" style={{ left: `${((daysBetween(today, beside(p.userId)!.toDay) + 1) / days.length) * 100}%`, right: 0 }}><span className="truncate">{reasonIn(beside(p.userId)!.reason, lang)}</span></span>}
              {shown.filter((l) => l.userId === p.userId).map((l) => {
                const from = Math.max(0, daysBetween(today, l.fromDay))
                const to = Math.min(days.length - 1, daysBetween(today, l.toDay))
                const open = l.status === 'pending'
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onPick(l.id)}
                    title={`${l.name}, ${span(l.fromDay, l.toDay)}: ${reasonIn(l.reason, lang)}`}
                    aria-label={`${l.name}, ${l.days === 1 ? date(l.fromDay) : span(l.fromDay, l.toDay)}, ${open ? t('waiting for an answer', 'जवाब बाकी') : t('approved', 'मंज़ूर')}`}
                    className={cx('absolute inset-y-1.5 overflow-hidden rounded-lg px-2 text-left text-[0.75rem] font-[640] transition-transform duration-100 active:scale-[0.98]', open ? 'bg-bay-soft text-bay-text shadow-[inset_0_0_0_2px_var(--bay)]' : 'bg-enamel text-white', l.id === picked && 'outline-[2.5px] outline-offset-1 outline-ink')}
                    style={{ left: `calc(${(from / days.length) * 100}% + 1px)`, width: `calc(${((to - from + 1) / days.length) * 100}% - 2px)` }}
                  >
                    <span className="sr-only">{reasonIn(l.reason, lang)}</span>
                  </button>
                )
              })}
            </span>
          </div>
        ))}
      </div>
      {rows.length < people.length && <Button tone="ghost" size="s" full className="mt-2" onClick={() => setAll(true)}>{t(`Show all ${people.length} people`, `सभी ${people.length} लोग दिखाएं`)}</Button>}
      <p className="mt-3 flex gap-4 t-small text-ink-2">
        <span className="flex items-center gap-1.5"><span aria-hidden className="h-3 w-5 rounded bg-enamel" />{t('Agreed', 'मंज़ूर')}</span>
        <span className="flex items-center gap-1.5"><span aria-hidden className="h-3 w-5 rounded bg-bay-soft shadow-[inset_0_0_0_2px_var(--bay)]" />{t('Waiting for an answer', 'जवाब बाकी')}</span>
      </p>
    </div>
  )
}
