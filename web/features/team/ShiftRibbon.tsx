import { shiftSpan, type RosterShift, type Shift } from '@shared/duty'
import { DAY, HOUR, istDay, istMinutes, startOfDay } from '@shared/time'
import type { Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { patchStyle } from './Days'
import { hoursShort, shiftFace, useDays } from './words'

export type Staff = Out['team']['staff']['items'][number]
/** Added, but never opened the app. Nobody can tell whether they are here until a supervisor writes it down, so they are not called missing. */
export const notJoined = (p: Staff): boolean => !p.joined && (p.today?.state === 'missing' || p.today?.state === 'expected')
/** Whoever has not come by the end of a shift is not on the way any more. */
export const shiftOver = (d: { day: string; shift: RosterShift }, now: number): boolean => d.shift !== 'OFF' && now >= shiftSpan(d.day, d.shift).to.getTime()

/** Where each shift sits on a day that begins at six in the morning, in hours from then. */
const SPAN: Record<Shift, [from: number, hours: number]> = { A: [0, 8], B: [8, 8], C: [16, 8], G: [3, 9] }

/**
 * The working day as one ribbon of sky, six in the morning to six in the morning, with who is in each part of it. The three
 * round-the-clock shifts make the ribbon; the office day runs underneath. Tapping a shift shows only its people.
 */
export function ShiftRibbon({ people, now, picked, onPick }: { people: Staff[]; now: number; picked: Shift | null; onPick: (s: Shift | null) => void }) {
  const { t, lang, time, pick } = useDays()
  // Before six in the morning the night that is running still belongs to yesterday.
  const start = startOfDay(istDay(now)).getTime() + 6 * HOUR - (istMinutes(now) < 360 ? DAY : 0)
  const at = Math.min(1, Math.max(0, (now - start) / DAY))
  const day = istDay(start)
  const words = (s: Shift): string => {
    const mine = people.filter((p) => p.today && p.today.shift === s && !notJoined(p))
    const today = mine.filter((p) => p.today!.day === day)
    const n = (state: string) => today.filter((p) => p.today!.state === state).length
    const [here, missing, coming, done] = [n('on_duty'), n('missing'), n('expected'), n('finished')]
    // Over, and not everybody came: one short count, because the patch is no wider than a third of a phone.
    if (missing && shiftOver({ day, shift: s }, now)) return t(`${here + done} of ${here + done + missing} came`, `${here + done + missing} में से ${here + done} आए`)
    const parts = [here && t(`${here} here`, `${here} यहां`), missing && t(`${missing} not yet`, `${missing} बाकी`), coming && t(`${coming} coming`, `${coming} आएंगे`), !here && !coming && done && t(`${done} gone home`, `${done} घर गए`)].filter(Boolean)
    return parts.join(', ') || t('Nobody', 'कोई नहीं')
  }
  const bar = (s: Shift) => {
    const [from, hours] = SPAN[s]
    const f = shiftFace[s]
    const gone = (at * 24 - from) / hours
    return (
      <button
        key={s}
        type="button"
        aria-pressed={picked === s}
        aria-label={`${pick(f)}, ${hoursShort(s, lang)}: ${words(s)}`}
        onClick={() => onPick(picked === s ? null : s)}
        className={cx('absolute inset-y-0 flex min-w-0 flex-col justify-center overflow-hidden rounded-xl px-2.5 text-left leading-tight transition-[opacity,transform] duration-100 active:scale-[0.98] min-[900px]:px-3.5', picked && picked !== s && 'opacity-40')}
        style={{ ...patchStyle(s, gone >= 1), left: `calc(${(from / 24) * 100}% + 1px)`, width: `calc(${(hours / 24) * 100}% - 2px)` }}
      >
        {/* How far this shift has run. Along the foot, where it crosses no words. */}
        {gone > 0 && gone < 1 && <span aria-hidden className="absolute bottom-0 left-0 h-1 bg-current opacity-70" style={{ width: `${gone * 100}%` }} />}
        <span className="relative flex items-center gap-1.5 truncate font-[700]"><f.icon size={17} weight="fill" className="shrink-0 max-[420px]:hidden" aria-hidden />{pick(f)}</span>
        <span className="relative truncate t-small">{words(s)}</span>
      </button>
    )
  }
  return (
    <div className="card p-3 pt-7" role="group" aria-label={t('Shifts today', 'आज की शिफ्ट')}>
      <div className="relative">
        <div className="relative h-[3.25rem]">{(['A', 'B', 'C'] as const).map(bar)}</div>
        <div className="relative mt-0.5 h-[3.25rem]">{bar('G')}</div>
        <span aria-hidden className="pointer-events-none absolute -top-[0.45rem] h-[0.45rem] w-[2px] -translate-x-full bg-ink" style={{ left: `${at * 100}%` }} />
        <span aria-hidden className={cx('pointer-events-none absolute -top-[1.7rem] whitespace-nowrap t-small font-[680] t-num', at < 0.12 ? '' : at > 0.88 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: `${at * 100}%` }}>{time(now)}</span>
      </div>
      <div aria-hidden className="relative mt-1.5 h-4 t-small text-ink-3 t-num">
        {([['6 am', 0], ['2 pm', 8], ['10 pm', 16]] as const).map(([w, h]) => <span key={w} className="absolute" style={{ left: `${(h / 24) * 100}%` }}>{w}</span>)}
        <span className="absolute right-0">6 am</span>
      </div>
    </div>
  )
}
