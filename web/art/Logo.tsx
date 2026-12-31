import { motion } from 'motion/react'
import { brand } from '@shared/brand'
import { cx } from '@/lib/cx'
import { spring } from '@/motion/tokens'

/**
 * A chowk seen from above: four blocks around the open square where everyone's paths cross.
 * The blocks are the four groups who use the app: residents, gate, crew and office.
 */
const blocks = ['M4 4h17v9.500h-7.500V21H4z', 'M43 4h17v17h-9.500v-7.500H43z', 'M60 43v17H43v-9.500h7.500V43z', 'M21 60H4V43h9.500v7.500H21z']
const inner = ['M27 4h10v14H27z', 'M60 27v10H46V27z', 'M37 60H27V46h10z', 'M4 37V27h14v10z']

export function Mark({ size = 40, animated, className, colour = 'var(--enamel)', square = 'var(--bay)' }: { size?: number; animated?: boolean; className?: string; colour?: string; square?: string }) {
  const from = [[-14, -14], [14, -14], [14, 14], [-14, 14]] as const
  const mid = [[0, -16], [16, 0], [0, 16], [-16, 0]] as const
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} role="img" aria-label={brand.name}>
      {blocks.map((d, i) => (
        <motion.path key={d} d={d} fill={colour} initial={animated ? { x: from[i]![0], y: from[i]![1], opacity: 0 } : false} animate={{ x: 0, y: 0, opacity: 1 }} transition={{ ...spring.lively, delay: i * 0.06 }} />
      ))}
      {inner.map((d, i) => (
        <motion.path key={d} d={d} fill={colour} initial={animated ? { x: mid[i]![0], y: mid[i]![1], opacity: 0 } : false} animate={{ x: 0, y: 0, opacity: 1 }} transition={{ ...spring.lively, delay: 0.22 + i * 0.05 }} />
      ))}
      <motion.rect x={26.500} y={26.500} width={11} height={11} rx={1.500} fill={square} initial={animated ? { scale: 0 } : false} animate={{ scale: 1 }} transition={{ ...spring.stamp, delay: animated ? 0.52 : 0 }} style={{ transformOrigin: '32px 32px', transformBox: 'view-box' }} />
    </svg>
  )
}

export function Wordmark({ size = 28, className, animated }: { size?: number; className?: string; animated?: boolean }) {
  return (
    <span className={cx('inline-flex items-center gap-2.5', className)}>
      <Mark size={size * 1.24} animated={animated} />
      <span className="font-[800] leading-none tracking-[-0.01em] [font-stretch:118%]" style={{ fontSize: size }}>
        <span className="relative top-[0.06em]">{brand.name}</span>
      </span>
    </span>
  )
}
