import { CaretLeft, CaretRight } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { addDays, addMonths, daysInMonth, fmtMonth, fmtWeekday, istWeekday, startOfDay } from '@shared/time'
import { cx } from '@/lib/cx'
import { dateHi, useWords } from '@/lib/i18n'
import { arrowKeys, tabStop } from '@/lib/keys'
import { spring } from '@/motion/tokens'
import { IconButton } from './Button'

const LETTERS = { en: ['M', 'T', 'W', 'T', 'F', 'S', 'S'], hi: ['सो', 'मं', 'बु', 'गु', 'शु', 'श', 'र'] }

/** "July 2026" between two arrows. Months are `YYYY-MM`. */
export function MonthNav({ month, onChange, min, max, className }: { month: string; onChange: (month: string) => void; min?: string; max?: string; className?: string }) {
  const { t } = useWords()
  return (
    <div className={cx('flex items-center justify-between gap-2', className)}>
      <IconButton icon={CaretLeft} label={t('Month before', 'पिछला महीना')} disabled={Boolean(min && month <= min)} onClick={() => onChange(addMonths(month, -1))} />
      <span className="min-w-[9.5rem] text-center t-heading" aria-live="polite">{t(fmtMonth(month), dateHi(fmtMonth(month)))}</span>
      <IconButton icon={CaretRight} label={t('Next month', 'अगला महीना')} disabled={Boolean(max && month >= max)} onClick={() => onChange(addMonths(month, 1))} />
    </div>
  )
}

/** A month laid out in weeks, Monday first. `cell` draws each day; give it `label` text so a screen reader hears more than a number. */
export function MonthGrid({ month, cell, className }: { month: string; cell: (day: string) => ReactNode; className?: string }) {
  const { lang } = useWords()
  const first = `${month}-01`
  const lead = (istWeekday(startOfDay(first)) + 6) % 7
  return (
    <div className={cx('grid grid-cols-7 gap-1.5', className)}>
      {LETTERS[lang].map((l, i) => <span key={i} aria-hidden className="pb-0.5 text-center t-small text-ink-3">{l}</span>)}
      {Array.from({ length: lead }, (_, i) => <span key={`gap${i}`} />)}
      {Array.from({ length: daysInMonth(month) }, (_, i) => {
        const day = addDays(first, i)
        return <div key={day}>{cell(day)}</div>
      })}
    </div>
  )
}

/** A row of days to pick one from. Scrolls sideways when there are many, and keeps the chosen day in view. */
export function DayStrip({ days, value, onChange, label, mark, off }: { days: string[]; value: string; onChange: (day: string) => void; label: string; mark?: (day: string) => ReactNode; off?: (day: string) => boolean }) {
  const id = useId()
  const { t } = useWords()
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const strip = list.current
    const on = strip?.querySelector<HTMLElement>('[aria-checked="true"]')
    if (strip && on) strip.scrollTo({ left: on.offsetLeft - strip.clientWidth / 2 + on.clientWidth / 2 })
  }, [value])
  return (
    <div ref={list} role="radiogroup" aria-label={label} onKeyDown={arrowKeys} className="relative isolate -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {days.map((d, i) => {
        const on = d === value
        return (
          <button key={d} type="button" role="radio" aria-checked={on} tabIndex={tabStop(on, i, days.includes(value))} disabled={off?.(d)} onClick={() => onChange(d)} className={cx('relative flex h-[4.5rem] w-[3.35rem] shrink-0 flex-col items-center justify-center rounded-2xl transition-colors duration-100 disabled:opacity-40', on ? 'text-white' : 'bg-card text-ink shadow-[inset_0_0_0_1px_var(--line)]')}>
            {on && <motion.span layoutId={`day-${id}`} layoutDependency={value} transition={spring.lively} className="absolute inset-0 rounded-2xl bg-enamel enamelled" />}
            <span className={cx('relative z-[1] t-small', !on && 'text-ink-3')}>{t(fmtWeekday(d, false), dateHi(fmtWeekday(d, false)))}</span>
            <span className="relative z-[1] text-xl font-[720] leading-tight t-num">{Number(d.slice(8))}</span>
            <span className="relative z-[1] grid h-2 place-items-center">{mark?.(d)}</span>
          </button>
        )
      })}
    </div>
  )
}
