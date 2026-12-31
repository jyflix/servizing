import { motion, type Transition } from 'motion/react'
import type { ReactNode } from 'react'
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
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} {...(label === '' ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label ?? `${Math.round(v * 100)}%` })}>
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
