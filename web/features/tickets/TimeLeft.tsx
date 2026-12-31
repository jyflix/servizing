import { Pause } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { clockOf } from '@shared/ticketClock'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import type { OnClock } from './clock'

const tones = { ok: 'go', soon: 'bay', late: 'stop', paused: 'off', done: 'off' } as const
const ink = { go: 'text-go-text', bay: 'text-bay-text', stop: 'text-stop-text', off: 'text-ink-2' }
const fill = { go: 'bg-go', bay: 'bg-bay', stop: 'bg-stop', off: 'bg-ink-3' }

/**
 * Time left on a complaint, short enough for a corner of a card, with a bar that burns down. Says the hours in the reader's
 * own language, and counts from when it was last opened.
 */
export function TimeLeft({ ticket: x, bar = true, big, className }: { ticket: OnClock; bar?: boolean; big?: boolean; className?: string }) {
  const now = useNow(15_000)
  const { t, length } = useWords()
  const c = clockOf({ ...x, clockFrom: x.clockFrom ?? x.createdAt }, now)
  const tone = tones[c.state]
  const left = length(c.leftMs)
  const text = c.state === 'done' ? (c.leftMs >= 0 ? t('In time', 'समय पर') : t('Late', 'देर से')) : c.state === 'paused' ? t('Paused', 'रुका हुआ') : c.state === 'late' ? t(`${left} late`, `${left} देर`) : t(`${left} left`, `${left} बाकी`)
  return (
    <span className={cx('flex shrink-0 flex-col items-end gap-1.5', className)}>
      <span className={cx('flex items-center gap-1 whitespace-nowrap font-[680] leading-none t-num', big ? 'text-base' : 'text-[0.8125rem]', ink[tone])}>
        {c.state === 'paused' && <Pause size={12} weight="fill" aria-hidden />}
        {text}
      </span>
      {bar && c.state !== 'done' && c.state !== 'paused' && (
        <span className="block h-1 w-full min-w-16 overflow-hidden rounded-full bg-slab-2" aria-hidden>
          <motion.span className={cx('block h-full origin-left rounded-full', fill[tone])} initial={false} animate={{ scaleX: c.state === 'late' ? 1 : Math.max(0.03, 1 - c.used) }} transition={spring.calm} />
        </span>
      )}
    </span>
  )
}
