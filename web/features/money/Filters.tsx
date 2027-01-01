import { useEffect, useRef, type ReactNode } from 'react'
import { addMonths, istMonth } from '@shared/time'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { SearchInput, Select } from '@/ui/Form'
import { useKeys, type useMonth } from './hooks'
import { Kbd } from './Kbd'
import { intoRows } from './Walk'
import { useDates } from './words'

/** One row of filters over a table: the search first, because that is what most people come for. `/` goes straight to it. */
export function Filters({ text, onText, placeholder, children }: { text: string; onText: (v: string) => void; placeholder: string; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useKeys({
    '/': () => {
      const input = box.current?.querySelector('input')
      input?.focus()
      input?.select()
    },
  })
  // Escape empties the search first, and leaves it the second time. The down arrow and Enter go on to what it found.
  const latest = useRef({ text, onText })
  latest.current = { text, onText }
  const typed = useRef(0)
  useEffect(() => void (typed.current = performance.now()), [text])
  useEffect(() => {
    const el = box.current!
    const press = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        // Typed faster than the list can follow: give it a moment, or the hand lands on a row that is about to go.
        setTimeout(() => el.contains(document.activeElement) && intoRows(e.key === 'Enter'), Math.max(0, 500 - (performance.now() - typed.current)))
      } else if (e.key === 'Escape') {
        e.stopPropagation()
        if (latest.current.text) latest.current.onText('')
        else (e.target as HTMLElement).blur()
      }
    }
    el.addEventListener('keydown', press)
    return () => el.removeEventListener('keydown', press)
  }, [])
  return (
    <div className="grid gap-2.5 min-[700px]:flex min-[700px]:flex-wrap min-[700px]:items-center">
      <div ref={box} className="relative min-w-0 min-[700px]:min-w-[19rem] min-[700px]:flex-1">
        <SearchInput value={text} onChange={onText} placeholder={placeholder} />
        {!text && <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-3"><Kbd>/</Kbd></span>}
      </div>
      {children && <div className="grid grid-cols-[repeat(auto-fit,minmax(min(8rem,100%),1fr))] gap-2.5 min-[700px]:flex">{children}</div>}
    </div>
  )
}

export function Pick<T extends string>({ label, value, onChange, options, className = 'min-[700px]:w-44' }: { label: string; value: T; onChange: (v: T) => void; options: readonly { value: T; label: string }[]; className?: string }) {
  return (
    <div className={className}>
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
    </div>
  )
}

/** The way on from a month with nothing in it. In one that has just begun people look for the one before. */
export function OtherMonth({ month }: { month: ReturnType<typeof useMonth> }) {
  const { t } = useWords()
  const { month: name } = useDates()
  if (month.value === 'any') return null
  const before = addMonths(istMonth(), -1)
  return month.value === istMonth() ? <Button tone="slab" onClick={() => month.set(before)}>{t(`See ${name(before)}`, `${name(before)} देखें`)}</Button> : <Button tone="slab" onClick={() => month.set('any')}>{t('Look in every month', 'हर महीने में देखें')}</Button>
}

/** This month back to a year ago, or any of them. */
export function MonthPick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useWords()
  const { month, monthShort } = useDates()
  const wide = useWide()
  const now = istMonth()
  const months = Array.from({ length: 13 }, (_, i) => addMonths(now, -i))
  // A link may name an older month than the list goes back to.
  const all = value !== 'any' && !months.includes(value) ? [...months, value] : months
  return <Pick label={t('Month', 'महीना')} value={value} onChange={onChange} options={[{ value: 'any', label: t('Any month', 'कोई भी महीना') }, ...all.map((m) => ({ value: m, label: wide ? month(m) : monthShort(m) }))]} className="min-[700px]:w-48" />
}
