import { Check, Pause } from '@phosphor-icons/react'
import { clockOf } from '@shared/ticketClock'
import { istMinutes } from '@shared/time'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Ring } from '@/ui/Time'
import { dueOf } from './clock'
import { inWords, onWhen, type Detail } from './words'

type OnClock = Pick<Detail, 'status' | 'priority' | 'clockFrom' | 'createdAt' | 'resolveBy' | 'heldAt' | 'heldMs' | 'resolvedAt' | 'holdUntil'>
const tones = { ok: 'go', soon: 'bay', late: 'stop', paused: 'enamel', done: 'go' } as const

/** A wall clock with its hands at the promised time. The rim empties as that time comes closer. */
function Dial({ at, value, tone, mark, size = 68 }: { at: Date; value: number; tone: 'go' | 'bay' | 'stop' | 'enamel'; mark?: 'paused' | 'done'; size?: number }) {
  const mins = istMinutes(at)
  const hand = (deg: number, length: number, width: number) => <line x1="0" y1="2.5" x2="0" y2={-length} transform={`rotate(${deg})`} stroke="var(--ink)" strokeWidth={width} strokeLinecap="round" />
  return (
    <Ring value={value} size={size} stroke={5.5} tone={tone} label="">
      {mark ? (
        <span className={cx('grid place-items-center', mark === 'done' ? 'text-go-text' : 'text-ink-2')}>{mark === 'done' ? <Check size={size * 0.42} weight="bold" aria-hidden /> : <Pause size={size * 0.38} weight="fill" aria-hidden />}</span>
      ) : (
        <svg width={size - 15} height={size - 15} viewBox="-24 -24 48 48" aria-hidden className="block">
          {Array.from({ length: 12 }, (_, i) => (
            <line key={i} x1="0" y1={i % 3 ? -21 : -22} x2="0" y2={i % 3 ? -19.5 : -17.5} transform={`rotate(${i * 30})`} stroke="var(--ink-3)" strokeWidth={i % 3 ? 1.6 : 2.2} strokeLinecap="round" />
          ))}
          {hand((mins % 720) / 2, 10, 3.4)}
          {hand((mins % 60) * 6, 15.5, 2.4)}
          <circle r="2.6" fill="var(--ink)" />
        </svg>
      )}
    </Ring>
  )
}

/** The promised time as a clock, and in words. One for every complaint, wherever its page is shown. */
export function PromiseClock({ ticket: x, size, className }: { ticket: OnClock; size?: number; className?: string }) {
  const now = useNow(15_000)
  const words = useWords()
  const { t, length } = words
  const c = clockOf(x, now)
  const due = dueOf(x)
  const at = inWords(due, words)
  const left = length(c.leftMs)
  const says =
    c.state === 'late'
      ? [t(`Late by ${left}`, `${left} की देरी`), t(`Promised by ${at}`, `${at} तक का वादा था`)]
      : c.state === 'paused'
        ? [t('The clock is paused', 'समय अभी रुका है'), x.holdUntil ? t(`Work should start again ${onWhen(x.holdUntil, words)}`, `${onWhen(x.holdUntil, words)} को काम फिर शुरू होगा`) : t(`${left} was left`, `${left} बाकी था`)]
        : c.state === 'done'
          ? [c.leftMs >= 0 ? t('Fixed in time', 'समय पर ठीक हुई') : t(`Fixed ${left} late`, `${left} देर से ठीक हुई`), t(`Promised by ${at}`, `${at} तक का वादा था`)]
          : [t(`${left} left`, `${left} बाकी`), t(`Promised by ${at}`, `${at} तक का वादा`)]
  return (
    <div className={cx('flex min-w-0 items-center gap-3.5', className)}>
      <Dial at={due} size={size} tone={tones[c.state]} value={c.state === 'late' || c.state === 'done' ? 1 : Math.max(0.03, 1 - c.used)} mark={c.state === 'paused' ? 'paused' : c.state === 'done' ? 'done' : undefined} />
      <div className="min-w-0">
        <p className={cx('text-[1.0625rem] font-[720] leading-tight t-num', c.state === 'late' ? 'text-stop-text' : c.state === 'soon' ? 'text-bay-text' : '')}>{says[0]}</p>
        <p className="mt-0.5 t-label text-ink-2 [overflow-wrap:anywhere]">{says[1]}</p>
      </div>
    </div>
  )
}
