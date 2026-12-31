import { ShieldCheck, ShieldWarning, Star } from '@phosphor-icons/react'
import { addMonths, daysInMonth, fmtDate, istDay, istMonth } from '@shared/time'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import type { Tone } from '@/ui/Lamp'
import { dated, policeCheck, usual } from './words'

export type Where = { state: 'inside' | 'left' | 'not_come'; inAt: Date | null; outAt: Date | null }
export type CameDay = { day: string; times: { inAt: Date; outAt: Date | null }[] }

/** Where a helper is right now, in words. */
export function useWhere() {
  const { t, time } = useWords()
  return (h: Where & { usualAt?: string }): { tone: Tone; live?: boolean; text: string } => {
    if (h.state === 'inside' && h.inAt) return { tone: 'go', live: true, text: t(`In since ${time(h.inAt)}`, `${time(h.inAt)} से अंदर`) }
    if (h.state === 'left' && h.outAt) return { tone: 'off', text: t(`Left at ${time(h.outAt)}`, `${time(h.outAt)} पर गए`) }
    return { tone: 'off', text: t('Not in yet today', 'आज अभी नहीं आए') }
  }
}

export function PoliceCheck({ on, className, short }: { on: string | null; className?: string; short?: boolean }) {
  const { t } = useWords()
  const c = policeCheck(on, t)
  const I = c.tone === 'go' ? ShieldCheck : ShieldWarning
  return (
    <span className={cx('inline-flex items-center gap-1.5 align-middle', c.tone === 'go' ? 'text-go-text' : 'text-bay-text', className)}>
      <I size={18} weight="fill" className="shrink-0" aria-hidden />
      <span className="min-w-0">{short ? c.short : c.text}</span>
    </span>
  )
}

/** Five stars to read, or to give. */
export function Stars({ value, onChange, size = 20, label }: { value: number; onChange?: (n: number) => void; size?: number; label: string }) {
  const { t } = useWords()
  if (!onChange)
    return (
      <span role="img" aria-label={label} className="inline-flex gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} weight={n <= Math.round(value) ? 'fill' : 'regular'} className={n <= Math.round(value) ? 'text-bay' : 'text-ink-3'} />)}
      </span>
    )
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={n === value}
          aria-label={t(n === 1 ? '1 star' : `${n} stars`, `${n} स्टार`)}
          onClick={() => {
            haptic('tap')
            onChange(n)
          }}
          className="grid size-12 place-items-center rounded-2xl transition-transform duration-100 active:scale-90"
        >
          <Star size={size} weight={n <= value ? 'fill' : 'regular'} className={n <= value ? 'text-bay' : 'text-ink-3'} />
        </button>
      ))}
    </div>
  )
}

/**
 * How many days somebody came, and how many passed without them. Someone who first came on the 19th has not missed the
 * eighteen days before it, so the count starts there and says so.
 */
export function countDays(month: string, days: readonly CameDay[]): { came: number; without: number; from: string | null } {
  const passed = month < istMonth() ? daysInMonth(month) : month > istMonth() ? 0 : Number(istDay().slice(8))
  const start = days[0] ? Number(days[0].day.slice(8)) : 1
  const late = start > 3
  return { came: days.length, without: Math.max(0, passed - (late ? start - 1 : 0) - days.length), from: late ? days[0]!.day : null }
}

export const thisMonth = (): string => istMonth()
/** Attendance is kept for a year or so. Further back there is nothing to see. */
export const firstMonth = (): string => addMonths(istMonth(), -12)

/** A filled dot is a day they came, a ring a day they did not, and a speck a day still ahead. */
export function DayDot({ day, came, big, on }: { day: string; came?: CameDay; big?: boolean; on?: boolean }) {
  const { t, time } = useWords()
  const today = istDay()
  const ahead = day > today
  const said = `${dated(fmtDate(day), t)}: ${came ? t(`came at ${time(came.times[0]!.inAt)}`, `${time(came.times[0]!.inAt)} पर आए`) : ahead ? t('still to come', 'आना बाकी') : t('no entry', 'एंट्री नहीं')}`
  return (
    <span className={cx('relative mx-auto grid aspect-square place-items-center rounded-full', big ? 'w-full max-w-11 text-[0.9375rem] font-[640] t-num' : 'w-full max-w-[1.125rem]', came ? 'bg-go text-white' : ahead ? 'text-ink-3' : 'text-ink-2 shadow-[inset_0_0_0_1.5px_var(--slab-2)]', on && 'outline-[2.5px] outline-offset-2 outline-solid outline-enamel-text', !on && day === today && !big && 'outline-[1.5px] outline-offset-[1.5px] outline-solid outline-ink-3')} title={said}>
      {big ? <span className="relative top-[0.05em]" aria-hidden>{Number(day.slice(8))}</span> : ahead && <span className="size-1 rounded-full bg-slab-2" />}
      <span className="sr-only">{said}</span>
    </span>
  )
}

export const usualWords = (usualAt: string, t: (en: string, hi: string) => string): string => (usualAt ? t(`Usually ${usual(usualAt)}`, `आमतौर पर ${usual(usualAt)}`) : t('No usual time set', 'आने का समय नहीं लिखा'))
