import { motion } from 'motion/react'
import { useId } from 'react'
import { spring } from '@/motion/tokens'

const TOP = 15
const FLOOR = 61
const BODY = 'M6 10h40a3 3 0 0 1 3 3v41a7 7 0 0 1-7 7H10a7 7 0 0 1-7-7V13a3 3 0 0 1 3-3z'
/** The top of the water: eight waves about its own level, with enough below them to meet the rest when they flatten. */
const WAVE = `M-104 0${'q6.500-7.600 13 0t13 0'.repeat(8)}V14H-104z`
/** Where that level is, as a share of the wave's height, so it flattens about the surface and not about its middle. */
const SURFACE = 3.8 / 17.8

/**
 * A rooftop tank with a glass side. The water stands as high as the answer's share of the votes: `level` is 0 to 100, or null
 * while it is not to be seen. `rise` fills it from empty, once, the moment a flat has voted: it slops as it comes up, then lies still.
 */
export function Tank({ level, mine, rise, order = 0, size = 56 }: { level: number | null; mine: boolean; rise: boolean; order?: number; size?: number }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const surface = level === null || level <= 0 ? FLOOR + 5 : FLOOR - (FLOOR - TOP) * (Math.max(4, level) / 100)
  const water = mine ? 'var(--enamel)' : 'var(--chart-3)'
  return (
    <svg viewBox="0 0 52 64" width={size} height={(size * 64) / 52} className="shrink-0" aria-hidden>
      <clipPath id={id}><path d={BODY} /></clipPath>
      <rect x={17} y={3} width={18} height={6} rx={2} fill={mine ? 'var(--enamel-text)' : 'var(--ink-3)'} opacity={mine ? 1 : 0.55} />
      <path d={BODY} fill="var(--slab)" />
      <g clipPath={`url(#${id})`}>
        <g fill={water} opacity={mine ? 1 : 0.62}>
          <motion.g initial={rise ? { y: FLOOR + 5 } : false} animate={{ y: surface }} transition={{ ...spring.barrier, delay: order * 0.035 }}>
            <rect y={3.600} width={52} height={70} />
            <motion.path d={WAVE} style={{ originY: SURFACE }} initial={rise ? { x: -78, scaleY: 1 } : false} animate={{ x: 0, scaleY: 0.3 }} transition={{ x: { ...spring.barrier, stiffness: 14, damping: 7 }, scaleY: { ...spring.calm, stiffness: 26, delay: 0.25 } }} />
          </motion.g>
        </g>
        <path d="M3 26.500h46M3 42.500h46" stroke="#000" strokeOpacity={0.12} strokeWidth={1.500} />
        <path d="M9.500 17v36" stroke="#fff" strokeOpacity={0.45} strokeWidth={2.500} strokeLinecap="round" />
      </g>
      <path d={BODY} fill="none" stroke={mine ? 'var(--enamel-text)' : 'var(--slab-2)'} strokeWidth={mine ? 2.500 : 2} />
    </svg>
  )
}
