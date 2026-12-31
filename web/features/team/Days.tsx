import { AirplaneTakeoff, Check, Clock, X } from '@phosphor-icons/react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import type { DayStatus, RosterShift } from '@shared/duty'
import { plural } from '@shared/money'
import { fmtWeekday, istDay } from '@shared/time'
import { placeHi } from '@shared/placeWords'
import type { Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { MonthGrid } from '@/ui/Calendar'
import { markFace, shiftFace, startsAt, useDays } from './words'

export type DayBook = Out['team']['myDay']['week'][number]
type Month = Out['team']['myDay']['month']

/** How a patch of sky is painted. `faint` is a person's normal shift that nobody has planned yet, or a day gone by: its words can still be read. */
export function patchStyle(shift: RosterShift, faint?: boolean | 'past'): CSSProperties {
  const f = shiftFace[shift]
  if (shift === 'OFF') return { color: f.ink, boxShadow: 'inset 0 0 0 1.5px var(--slab-2)' }
  if (faint) return { background: `color-mix(in srgb, ${f.bg} 26%, var(--card))`, color: 'var(--ink-2)', boxShadow: faint === 'past' ? undefined : `inset 0 0 0 1.5px color-mix(in srgb, ${f.bg} 55%, var(--card))` }
  return { background: f.bg, color: f.ink }
}

/** One shift as the sky it works under. */
export function ShiftPatch({ shift, faint, size = 24, children, className }: { shift: RosterShift; faint?: boolean; size?: number; children?: ReactNode; className?: string }) {
  const f = shiftFace[shift]
  return (
    <span className={cx('grid shrink-0 place-items-center rounded-xl', className)} style={patchStyle(shift, faint)}>
      {children ?? <f.icon size={size} weight="fill" aria-hidden />}
    </span>
  )
}

/** The mark a day gets, by shape as well as colour: solid, notched, half full, struck through, or hollow when nobody wrote it down. */
export function markClass(status: DayStatus | null, past: boolean): string {
  if (status === 'present' || status === 'late') return 'bg-go-soft text-go-text'
  if (status === 'half_day') return 'text-go-text shadow-[inset_0_0_0_1.5px_var(--go-soft)] [background:linear-gradient(0deg,var(--go-soft)_50%,transparent_50%)]'
  if (status === 'leave') return 'bg-enamel-soft text-enamel-text'
  if (status === 'absent') return 'bg-stop-soft text-stop-text'
  if (status === 'week_off') return 'bg-slab/70 text-ink-3'
  return past ? 'text-ink-2 border-[1.5px] border-dashed border-slab-2' : 'text-ink-2'
}
export const LateNotch = () => <span aria-hidden className="absolute inset-y-0 left-0 w-[0.3rem] bg-bay" />
export const AbsentStrike = () => <span aria-hidden className="absolute left-1/2 top-1/2 h-px w-[125%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-stop-text/60" />

const statusIcon: Partial<Record<DayStatus, typeof Check>> = { present: Check, late: Clock, leave: AirplaneTakeoff, absent: X }

/** What a day holds, in one sentence: the plan for days to come, and what happened for days gone by. */
export function useDayLine() {
  const { t, time, mins, shiftLong, hours, pick } = useDays()
  return (d: DayBook): string => {
    const today = istDay()
    const plan = [shiftLong(d.shift), hours(d.shift), d.shift !== 'OFF' && t(d.post, placeHi(d.post))].filter(Boolean).join(', ')
    if (d.day > today) return d.status === 'leave' ? t('On leave', 'छुट्टी पर') : d.rostered ? plan : t(`${plan}. Not planned yet.`, `${plan}. अभी तय नहीं।`)
    const who = d.markedBy ? t(` Written by ${d.markedBy}.`, ` ${d.markedBy} ने लिखा।`) : ''
    if (d.inAt) {
      const span = d.outAt ? t(`${time(d.inAt)} to ${time(d.outAt)}, ${mins(d.minutes)}.`, `${time(d.inAt)} से ${time(d.outAt)}, ${mins(d.minutes)}।`) : t(`In at ${time(d.inAt)}.`, `${time(d.inAt)} पर आए।`)
      return `${shiftLong(d.shift)}. ${span}${who}`
    }
    if (d.status) return `${pick(markFace[d.status])}.${d.note ? ` ${d.note}.` : ''}${who}`
    if (d.day === today) return plan
    return t('Nobody wrote this day down.', 'यह दिन किसी ने दर्ज नहीं किया।')
  }
}

/** Seven days as seven patches of sky. Tap one to read it. */
export function WeekStrip({ week, today, children }: { week: DayBook[]; today: string; children?: ReactNode }) {
  const { t, lang, date, shiftLong } = useDays()
  const line = useDayLine()
  const [picked, setPicked] = useState<string | null>(null)
  const d = week.find((x) => x.day === picked)
  return (
    <div className="card p-3">
      <div className="grid grid-cols-7 gap-1.5" role="group" aria-label={t('This week', 'यह हफ़्ता')}>
        {week.map((x) => {
          const past = x.day < today
          const over = past || Boolean(x.outAt)
          const away = x.status === 'leave' || x.status === 'absent'
          const Icon = shiftFace[x.shift].icon
          const Mark = x.status ? statusIcon[x.status] : undefined
          return (
            <button key={x.day} type="button" aria-pressed={x.day === picked} aria-label={`${date(x.day)}: ${away ? t('Leave', 'छुट्टी') : shiftLong(x.shift)}${away || x.shift === 'OFF' ? '' : `, ${startsAt(x.shift)}`}`} onClick={() => setPicked(x.day === picked ? null : x.day)} className={cx('flex min-w-0 flex-col items-center rounded-2xl px-0.5 pb-1.5 pt-1.5 transition-transform duration-100 active:scale-95', x.day === picked && 'bg-slab')}>
              <span className={cx('t-small', x.day === today ? 'font-[720] text-enamel-text' : 'text-ink-3')}>{lang === 'hi' ? date(x.day).split(',')[0] : fmtWeekday(x.day, false)}</span>
              <span className={cx('text-lg font-[720] leading-tight t-num', past && 'text-ink-2')}>{Number(x.day.slice(8))}</span>
              <span className={cx('mt-1.5 grid h-[3.6rem] w-full place-items-center content-center gap-0.5 rounded-xl', x.day === today && 'outline-[2.5px] outline-offset-2 outline-enamel-text')} style={away ? { background: 'var(--slab)', color: 'var(--ink-3)' } : patchStyle(x.shift, past ? 'past' : !x.rostered)}>
                {away ? <AirplaneTakeoff size={20} weight="fill" aria-hidden /> : <Icon size={20} weight="fill" aria-hidden />}
                <span className="text-[0.75rem] font-[660] leading-none [font-stretch:86%]">{away ? t('Leave', 'छुट्टी') : x.shift === 'OFF' ? t('Off', 'छुट्टी') : startsAt(x.shift)}</span>
              </span>
              <span className="mt-1.5 grid h-4 place-items-center text-ink-3">{over && Mark ? <Mark size={14} weight="bold" className={x.status === 'absent' ? 'text-stop-text' : x.status === 'late' ? 'text-bay-text' : x.status === 'present' ? 'text-go-text' : undefined} aria-hidden /> : null}</span>
            </button>
          )
        })}
      </div>
      <p className="min-h-10 px-1.5 pb-0.5 pt-1.5 t-label text-ink-2" aria-live="polite">{d ? <><span className="font-[680] text-ink">{date(d.day)}.</span> {line(d)}</> : children}</p>
    </div>
  )
}

/** The month as days of work. The big figure is what people check before payday. */
export function MonthBook({ month }: { month: Month }) {
  const { t, date, workHours, pick, lang } = useDays()
  const line = useDayLine()
  const [picked, setPicked] = useState<string | null>(null)
  const today = istDay()
  const byDay = new Map(month.days.map((d) => [d.day, d]))
  const m = month.totals
  const worked = m.present + m.late + m.halfDay
  const rest = ([['late', m.late], ['half_day', m.halfDay], ['leave', m.leave], ['absent', m.absent], ['week_off', m.weekOff]] as const).filter(([, n]) => n > 0)
  // Before the first day that was planned or written down there was nothing to forget: they may not have been here yet.
  const begun = month.days.find((d) => d.status || d.rostered)?.day ?? today
  const forgotten = (d: DayBook) => !d.status && d.day < today && d.day >= begun
  const hollow = month.days.some(forgotten)
  const d = picked ? byDay.get(picked) : undefined
  const dayCell = (day: string) => {
    const x = byDay.get(day)
    if (!x) return null
    const past = forgotten(x)
    const early = day < begun
    const planned = day > today && x.rostered && x.shift !== 'OFF' && !x.status
    return (
      <button type="button" onClick={() => setPicked(day === picked ? null : day)} aria-pressed={day === picked} disabled={early} aria-label={`${date(day)}: ${x.status ? pick(markFace[x.status]) : past ? t('not written down', 'दर्ज नहीं') : line(x)}`} className={cx('relative grid h-11 w-full place-items-center overflow-hidden rounded-[0.625rem] text-[0.9375rem] font-[620] t-num transition-transform duration-100 active:scale-90 min-[900px]:h-9', early ? 'text-ink-3 opacity-60' : markClass(x.status, past), day === today && 'shadow-[inset_0_0_0_2.5px_var(--enamel-text)]', day === picked && 'outline-2 outline-ink')}>
        {x.status === 'late' && <LateNotch />}
        {x.status === 'absent' && <AbsentStrike />}
        <span className="relative">{Number(day.slice(8))}</span>
        {planned && <span aria-hidden className="absolute inset-x-2 bottom-1 h-[0.3rem] rounded-full" style={{ background: shiftFace[x.shift].bg }} />}
      </button>
    )
  }
  return (
    <div className="card p-4">
      <div className="flex items-end justify-between gap-4">
        <p className="leading-none"><span className="text-[2.5rem] t-figure">{worked}</span> <span className="t-label text-ink-2">{t(worked === 1 ? 'day at work' : 'days at work', 'दिन काम किया')}</span></p>
        {m.minutes > 0 && <p className="pb-0.5 text-right t-label text-ink-2 t-num">{workHours(m.minutes)}</p>}
      </div>
      <MonthGrid
        month={month.month}
        className="mt-4"
        cell={dayCell}
      />
      <div className="mt-3 min-h-10 t-label text-ink-2" aria-live="polite">
        {d ? (
          <p><span className="font-[680] text-ink">{date(d.day)}.</span> {line(d)}</p>
        ) : (
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {!worked && !rest.length && !hollow && <li>{t('Each day at work will be marked here.', 'काम का हर दिन यहां दर्ज होगा।')}</li>}
            {rest.map(([s, n]) => (
              <li key={s} className="flex items-center gap-1.5">
                <span aria-hidden className={cx('relative size-4 overflow-hidden rounded-[0.3rem]', markClass(s, true))}>{s === 'late' && <LateNotch />}{s === 'absent' && <AbsentStrike />}</span>
                <span><span className="font-[680] text-ink t-num">{n}</span> {lang === 'hi' ? markFace[s].hi : s === 'week_off' ? plural(n, 'day off', 'days off').replace(/^\S+ /, '') : s === 'half_day' ? plural(n, 'half day').replace(/^\S+ /, '') : markFace[s].en.toLowerCase()}</span>
              </li>
            ))}
            {hollow && <li className="flex items-center gap-1.5"><span aria-hidden className={cx('size-4 rounded-[0.3rem]', markClass(null, true))} />{t('not written down', 'दर्ज नहीं')}</li>}
          </ul>
        )}
      </div>
    </div>
  )
}
