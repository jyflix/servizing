import { motion } from 'motion/react'
import { cx } from '@/lib/cx'
import { spring } from '@/motion/tokens'
import { fullOf, levelOf, type Item } from './store'
import { useUpkeepWords } from './words'

const fill = { empty: 'bg-stop', low: 'bg-bay', fine: 'bg-go' }

/**
 * How full a shelf is, seen from the side. The notch is the level at which more is bought, so whether something is running out is
 * seen before a number is read.
 */
export function Level({ item: x, tall, className }: { item: Pick<Item, 'qty' | 'reorderAt' | 'low' | 'unit'>; tall?: boolean; className?: string }) {
  const { t, counted } = useUpkeepWords()
  const full = fullOf(x)
  const state = levelOf(x)
  const notch = x.reorderAt > 0 ? (x.reorderAt / full) * 100 : null
  return (
    <span role="meter" aria-label={t(`${x.qty} ${x.unit} left${x.reorderAt ? `, buy more at ${x.reorderAt}` : ''}`, `${x.qty} ${counted(x.unit)} बाकी${x.reorderAt ? `, ${x.reorderAt} पर और मंगाएं` : ''}`)} aria-valuenow={x.qty} aria-valuemin={0} aria-valuemax={full} className={cx('relative block', tall ? 'h-8' : 'h-5', className)}>
      <span className={cx('absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-hidden rounded-[5px]', tall ? 'h-6' : 'h-3', state === 'empty' ? 'bg-stop-soft shadow-[inset_0_0_0_1.5px_var(--stop)]' : 'bg-slab-2/70')}>
        <motion.span className={cx('absolute inset-0 origin-left', fill[state])} initial={false} animate={{ scaleX: Math.max(x.qty > 0 ? 0.015 : 0, Math.min(1, x.qty / full)) }} transition={spring.calm} />
      </span>
      {notch !== null && (
        <span className="absolute inset-y-0 w-0" style={{ left: `${notch}%` }} aria-hidden>
          <span className="absolute inset-y-0 -left-px w-[2.5px] rounded-full bg-ink" />
        </span>
      )}
    </span>
  )
}
