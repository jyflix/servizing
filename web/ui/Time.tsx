import { Pause } from '@phosphor-icons/react'
import { motion, type Transition } from 'motion/react'
import type { ReactNode } from 'react'
import { clockOf } from '@shared/ticketClock'
import type { Priority, TicketStatus } from '@shared/tickets'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { fade, spring } from '@/motion/tokens'

/** A ring that fills or empties. `value` runs from 0 to 1. */
export function Ring({ value, size = 64, stroke = 7, tone = 'enamel', children, label, track, transition = spring.calm }: { value: number; size?: number; stroke?: number; tone?: 'enamel' | 'go' | 'bay' | 'stop' | 'white'; children?: ReactNode; label?: string; track?: string; transition?: Transition }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const colour = tone === 'white' ? '#fff' : `var(--${tone})`
  const v = Math.min(1, Math.max(0, value))
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label ?? `${Math.round(v * 100)}%`}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track ?? 'var(--slab)'} strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={colour} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} initial={false} animate={{ strokeDashoffset: c * (1 - v) }} transition={transition} opacity={v === 0 ? 0 : 1} />
      </svg>
      <span className="relative">{children}</span>
    </span>
  )
}

/**
 * Seconds left on a ring at the gate. The same deadline drives the guard's screen and the resident's. The ring takes one step a second,
 * with the number: burning down without a pause it would keep a cheap phone busy all the time it rings.
 */
export function Countdown({ until, from, size = 72, stroke = 7, tone, track, className }: { until: Date; from: Date; size?: number; stroke?: number; tone?: 'enamel' | 'bay' | 'white'; track?: string; className?: string }) {
  const now = useNow(250)
  const { t } = useWords()
  const total = Math.max(1, until.getTime() - from.getTime())
  const left = Math.max(0, until.getTime() - now)
  const secs = Math.ceil(left / 1000)
  return (
    <span className={className}>
      <Ring value={(secs * 1000) / total} size={size} stroke={stroke} tone={tone ?? (secs <= 10 ? 'bay' : 'enamel')} track={track} transition={fade} label={t(`${secs} seconds left`, `${secs} सेकंड बाकी`)}>
        <span className="t-figure t-num" style={{ fontSize: size * 0.34 }}>
          {secs}
        </span>
      </Ring>
    </span>
  )
}

interface Timed {
  status: TicketStatus
  createdAt: Date
  /** When it was last reopened. The promise counts from there. */
  clockFrom?: Date
  resolveBy: Date
  heldAt: Date | null
  heldMs: number
  resolvedAt: Date | null
  /** An ordinary job only counts the working day. */
  priority?: Priority
}
const clockTone = { ok: 'go', soon: 'bay', late: 'stop', paused: 'off', done: 'off' } as const

/** Time left on a complaint, in words, with a bar that burns down. */
export function SlaClock({ ticket, bar = true, className }: { ticket: Timed; bar?: boolean; className?: string }) {
  const now = useNow(15_000)
  const { t, length } = useWords()
  const c = clockOf({ ...ticket, clockFrom: ticket.clockFrom ?? ticket.createdAt }, now)
  const tone = clockTone[c.state]
  const left = length(c.leftMs)
  const text =
    c.state === 'done' ? (c.leftMs >= 0 ? t('Done in time', 'समय पर पूरा') : t('Done late', 'देर से पूरा')) : c.state === 'paused' ? t('Clock paused', 'समय रुका हुआ') : c.state === 'late' ? t(`Late by ${left}`, `${left} की देरी`) : t(`${left} left`, `${left} बाकी`)
  const ink = { go: 'text-go-text', bay: 'text-bay-text', stop: 'text-stop-text', off: 'text-ink-2' }[tone]
  return (
    <span className={cx('inline-flex min-w-0 flex-col gap-1', className)}>
      <span className={cx('flex items-center gap-1 whitespace-nowrap t-small font-[650] t-num', ink)}>
        {c.state === 'paused' && <Pause size={12} weight="fill" aria-hidden />}
        {text}
      </span>
      {bar && c.state !== 'done' && (
        <span className="block h-1 overflow-hidden rounded-full bg-slab-2" aria-hidden>
          <motion.span className={cx('block h-full origin-left rounded-full', { go: 'bg-go', bay: 'bg-bay', stop: 'bg-stop', off: 'bg-ink-3' }[tone])} initial={false} animate={{ scaleX: c.state === 'late' ? 1 : Math.max(0.03, 1 - c.used) }} transition={spring.calm} />
        </span>
      )}
    </span>
  )
}
