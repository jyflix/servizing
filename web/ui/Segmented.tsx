import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { arrowKeys } from '@/lib/keys'
import { spring } from '@/motion/tokens'

/** Two to four views of one thing. The plate slides under the chosen one. */
export function Segmented<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: readonly { value: T; label: ReactNode; count?: number }[]; label: string; className?: string }) {
  const at = options.findIndex((o) => o.value === value)
  return (
    <div role="tablist" aria-label={label} onKeyDown={arrowKeys} className={cx('relative isolate flex rounded-2xl bg-slab p-1', className)}>
      {/* It is moved in its own track and not measured on the page: a sheet that changes its height at the same moment would send it flying. */}
      {at >= 0 && <motion.span aria-hidden initial={false} animate={{ x: `${at * 100}%` }} transition={spring.lively} style={{ width: `calc((100% - 0.5rem) / ${options.length})` }} className="absolute inset-y-1 left-1 rounded-xl bg-[light-dark(#fff,#3b4a43)] shadow-[0_1px_3px_rgb(0_0_0/0.16)]" />}
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => {
              if (on) return
              haptic('tap')
              onChange(o.value)
            }}
            className={cx('relative flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 t-label transition-colors duration-100', o.count ? 'max-[359px]:gap-1 max-[359px]:px-0.5' : 'max-[359px]:px-1.5', on ? 'text-ink' : 'text-ink-2 hover:text-ink')}
          >
            <span className="relative z-[1] truncate pt-[0.08em]">{o.label}</span>
            {o.count ? <span className={cx('relative z-[1] rounded-full px-1.5 max-[359px]:px-1 t-small t-num', on ? 'bg-enamel text-white' : 'bg-slab-2')}>{o.count}</span> : null}
          </button>
        )
      })}
    </div>
  )
}
