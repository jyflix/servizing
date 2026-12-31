import { CalendarBlank, X } from '@phosphor-icons/react'
import { fmtDate, istDay } from '@shared/time'
import { useWords } from '@/lib/i18n'
import { dated } from './words'

/** One day of a record, picked from the calendar the device already has. `today` is for books that are always open at some day: then no day means today's. */
export function DayPick({ value, onChange, today }: { value: string | null; onChange: (day: string | null) => void; today?: boolean }) {
  const { t, day } = useWords()
  return (
    <span className="relative inline-flex h-[3.125rem] shrink-0 items-center gap-2 rounded-control bg-card px-4 font-[620] shadow-[inset_0_0_0_1.5px_var(--slab-2)] focus-within:shadow-[inset_0_0_0_2.5px_var(--enamel-text)]">
      <CalendarBlank size={20} weight="bold" className="text-ink-2" aria-hidden />
      <span className="max-[480px]:sr-only">{value ? day(value) : today ? t('Another day', 'कोई और दिन') : t('Any day', 'कोई भी दिन')}</span>
      {value && <span className="min-[481px]:hidden">{dated(fmtDate(value), t)}</span>}
      <input type="date" aria-label={t('Day', 'दिन')} value={value ?? ''} max={istDay()} onClick={(e) => e.currentTarget.showPicker?.()} onChange={(e) => onChange(e.target.value || null)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
      {value && (
        <button type="button" aria-label={today ? t('Back to today', 'आज पर वापस') : t('Any day', 'कोई भी दिन')} onClick={() => onChange(null)} className="relative -mr-2 grid size-8 place-items-center rounded-full after:absolute after:-inset-1.5 hover:bg-slab">
          <X size={15} weight="bold" aria-hidden />
        </button>
      )}
    </span>
  )
}
