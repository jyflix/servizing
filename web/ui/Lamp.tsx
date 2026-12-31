import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'

export type Tone = 'go' | 'bay' | 'stop' | 'enamel' | 'off'

const dot: Record<Tone, string> = { go: 'bg-go', bay: 'bg-bay', stop: 'bg-stop', enamel: 'bg-enamel', off: 'bg-ink-3' }
const chip: Record<Tone, string> = {
  go: 'bg-go-soft text-go-text',
  bay: 'bg-bay-soft text-bay-text',
  stop: 'bg-stop-soft text-stop-text',
  enamel: 'bg-enamel-soft text-enamel-text',
  off: 'bg-slab text-ink-2',
}

/** A small panel lamp. `live` makes it breathe: something is happening right now. */
export function Lamp({ tone, live, size = 9, className }: { tone: Tone; live?: boolean; size?: number; className?: string }) {
  return (
    <span className={cx('relative inline-grid shrink-0 place-items-center', className)} style={{ width: size, height: size }} aria-hidden>
      {live && <span className={cx('absolute inset-0 rounded-full animate-lamp', dot[tone])} />}
      <span className={cx('relative size-full rounded-full shadow-[inset_0_-1px_1px_rgb(0_0_0/0.25),inset_0_1px_0_rgb(255_255_255/0.45)]', dot[tone])} />
    </span>
  )
}

/** State in words, with its lamp. Colour never carries the meaning alone. */
export function Status({ tone, live, children, className, bare }: { tone: Tone; live?: boolean; children: ReactNode; className?: string; bare?: boolean }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap t-small font-[600]', !bare && cx('rounded-full px-2.5 py-1', chip[tone]), className)}>
      <Lamp tone={tone} live={live} size={8} />
      {children}
    </span>
  )
}

export function Tag({ tone = 'off', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center whitespace-nowrap rounded-md px-1.5 py-0.5 t-small font-[600]', chip[tone], className)}>{children}</span>
}
