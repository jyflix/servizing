import { motion } from 'motion/react'
import { useId } from 'react'
import { shade, type Light } from '@/art/light'
import { spring } from '@/motion/tokens'

/** Small things that stand on a building site and in front of a society. Feet at y = 0. */

const YELLOW = '#f5b51b'
const DARK = '#cf9410'
const LATTICE = Array.from({ length: 80 }, (_, i) => `M0 ${i * 9}l7 9M7 ${i * 9}l-7 9`).join('')

/** A tower crane beside the building, holding the next floor over it. `turn` changes whenever there is a floor to lower. */
export function Crane({ top, reach, turn }: { top: number; reach: number; turn: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const mast = 7
  const high = top + 46
  const x = 9
  return (
    <>
      <clipPath id={`cr${id}`}>
        <rect x={-600} y={-2000} width={1200} height={2000} />
      </clipPath>
      {/* The mast is as long as it will ever need to be. What is below the ground is not drawn. */}
      <g clipPath={`url(#cr${id})`}>
        <motion.g initial={false} animate={{ y: -high }} transition={spring.calm}>
          <path d={LATTICE} transform={`translate(${x} 0)`} stroke={DARK} strokeWidth={0.7} fill="none" />
          <path d={`M${x} 0V720M${x + mast} 0V720`} stroke={YELLOW} strokeWidth={1.5} />
        </motion.g>
      </g>
      <rect x={x - 4} y={-3} width={mast + 8} height={3} fill={DARK} />
      <motion.g initial={false} animate={{ y: -high }} transition={spring.calm}>
        {/* apex and stays */}
        <path d={`M${x + mast / 2} -15L${-reach - 8} 0M${x + mast / 2} -15L${x + mast + 28} 0`} stroke={DARK} strokeWidth={0.8} />
        <path d={`M${x} 0L${x + mast / 2} -16L${x + mast} 0z`} fill="none" stroke={YELLOW} strokeWidth={1.5} />
        <rect x={-reach - 10} y={-2.4} width={reach + x + mast + 40} height={2.8} fill={YELLOW} />
        <rect x={x + mast + 18} y={0} width={11} height={8} fill="#4b4f57" />
        <rect x={x - 1} y={0.4} width={mast + 2} height={7} rx={1} fill={YELLOW} />
        <rect x={x - 0.2} y={1.6} width={4} height={3.6} fill="#33475c" />
        {/* the hook, over the middle of the roof */}
        <g transform={`translate(${-reach / 2} 0)`}>
          <rect x={-3} y={-0.4} width={6} height={2.4} fill="#4b4f57" />
          <motion.g key={turn} initial={{ y: 0 }} animate={{ y: [0, 13, 0] }} transition={{ duration: 0.62, times: [0, 0.4, 1], ease: 'easeInOut' }}>
            <path d="M0-20V14M0 14L-9 20M0 14L9 20" stroke="#5b616b" strokeWidth={0.7} />
            <motion.rect x={-11} y={20} width={22} height={3.4} rx={0.4} fill="#cfd3cf" initial={{ opacity: 1 }} animate={{ opacity: [1, 0, 0, 1] }} transition={{ duration: 0.62, times: [0, 0.4, 0.75, 1] }} />
          </motion.g>
        </g>
      </motion.g>
    </>
  )
}

/** String between pegs: the ground is marked out and nothing is built. */
export function Pegs({ width, light }: { width: number; light: Light }) {
  const w = Math.max(60, width)
  const rope = light.dark ? '#e8c9a8' : '#fff'
  return (
    <g>
      {[0, 0.34, 0.67, 1].map((p) => (
        <g key={p} transform={`translate(${p * w} 0)`}>
          <rect x={-0.9} y={-9} width={1.8} height={10} fill="#8a5a3c" />
          <rect x={-1.3} y={-9.6} width={2.6} height={2.4} fill="#e0301a" />
        </g>
      ))}
      <path d={`M0-7H${w}`} stroke={rope} strokeWidth={0.6} strokeDasharray="2 1.4" />
      <path d={`M${-4} 1h${w + 8}l7 6H${-11}z`} fill="#b08a62" opacity={0.5} />
    </g>
  )
}

export function Sapling({ size, light }: { size: number; light: Light }) {
  const leaf = light.dark ? '#2f5b38' : '#5f9a4c'
  return (
    <g transform={`scale(${size})`}>
      <ellipse cx={0} cy={0} rx={7} ry={1.6} fill="#7a5a45" opacity={0.5} />
      <path d="M0 0v-16" stroke="#7a5a45" strokeWidth={1.6} />
      <path d="M4 0v-19" stroke="#cbb38f" strokeWidth={1.1} />
      <path d="M0-12c-6-1-8-4-8-8 5 0 8 3 8 8zM0-15c1-6 4-8 8-8 0 5-3 8-8 8zM0-17c-3-3-3-7 0-10 3 3 3 7 0 10z" fill={leaf} />
    </g>
  )
}

const EMPTY = 'The name goes here'
/** The gate to the road, with the society's name going up on it as it is typed. */
export function NameGate({ x, y, width: w, name, place, light }: { x: number; y: number; width: number; name: string; place: string; light: Light }) {
  const board = 47
  const size = Math.min(22, (w - 34) / Math.max(8, (name || EMPTY).length) / 0.56)
  const pillar = (at: number) => (
    <g transform={`translate(${at} 0)`}>
      <rect x={-13} y={-86} width={26} height={86} fill={light.wall} />
      <rect x={5} y={-86} width={8} height={86} fill={light.wallShade} />
      <rect x={-17} y={-92} width={34} height={8} fill="#1d3ba8" />
      <rect x={-13} y={-16} width={26} height={16} fill={shade('#1d3ba8', 0.15)} />
      <circle cx={0} cy={-99} r={6.5} fill={light.dark ? light.lit : '#fdfdf6'} />
      {light.dark && <circle cx={0} cy={-99} r={16} fill={light.lit} opacity={0.22} />}
    </g>
  )
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={0} cy={1} rx={w / 2 + 20} ry={5} fill="#000" opacity={0.12} />
      {pillar(-w / 2)}
      {pillar(w / 2)}
      <rect x={-w / 2 - 4} y={-88} width={w + 8} height={board} rx={5} fill="#1d3ba8" />
      <rect x={-w / 2} y={-84.5} width={w} height={board - 7} rx={3} fill="none" stroke="#fff" strokeWidth={1.3} opacity={0.9} />
      <text x={0} y={place ? -65.5 : -57} textAnchor="middle" fontSize={size} fontWeight={780} fill="#fff" style={{ fontStretch: '104%' }}>
        {name ? (
          [...name].map((c, i) => (
            <motion.tspan key={`${i}${c}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
              {c}
            </motion.tspan>
          ))
        ) : (
          <tspan opacity={0.45}>{EMPTY}</tspan>
        )}
      </text>
      {place && (
        <text x={0} y={-51} textAnchor="middle" fontSize={11} fontWeight={560} fill="#fff" opacity={0.85}>
          {place}
        </text>
      )}
    </g>
  )
}

const arrive = { initial: { scale: 0.5, opacity: 0 }, animate: { scale: 1, opacity: 1 }, transition: spring.lively, style: { originX: 0.5, originY: 1 } } as const

/** Children live here. */
export function Swing({ light }: { light: Light }) {
  const steel = light.dark ? '#8c96b5' : '#c22e1d'
  return (
    <motion.g {...arrive}>
      <ellipse cx={0} cy={0} rx={46} ry={4} fill="#000" opacity={0.12} />
      <path d="M-40 0L-30-46M-20 0L-30-46M40 0L30-46M20 0L30-46M-30-46H30" stroke={steel} strokeWidth={3} strokeLinecap="round" fill="none" />
      <g style={{ transformOrigin: '-10px -46px', transformBox: 'view-box', animation: 'sway 3.2s ease-in-out infinite' }}>
        <path d="M-15-46V-13M-5-46V-13" stroke={light.trim} strokeWidth={1.2} />
        <rect x={-17} y={-14} width={14} height={2.6} rx={1} fill={YELLOW} />
      </g>
      <path d="M8-46V-13M18-46V-13" stroke={light.trim} strokeWidth={1.2} />
      <rect x={6} y={-14} width={14} height={2.6} rx={1} fill={YELLOW} />
    </motion.g>
  )
}
/** Older people live here: somewhere to sit, and light to walk by. */
export function Bench({ light }: { light: Light }) {
  const wood = light.dark ? '#5d4636' : '#a8733f'
  return (
    <motion.g {...arrive}>
      <ellipse cx={0} cy={0} rx={44} ry={4} fill="#000" opacity={0.12} />
      <path d="M38 0V-58" stroke={light.dark ? '#26335d' : '#33415c'} strokeWidth={2.6} />
      <circle cx={38} cy={-62} r={6} fill={light.dark ? light.lit : '#fdfdf6'} stroke={light.dark ? 'none' : '#33415c'} strokeWidth={1.4} />
      {light.dark && <circle cx={38} cy={-62} r={18} fill={light.lit} opacity={0.24} />}
      <path d="M-32 0V-14M14 0V-14" stroke="#33383f" strokeWidth={3} />
      <rect x={-37} y={-16} width={56} height={4} rx={1.4} fill={wood} />
      <rect x={-37} y={-30} width={56} height={4} rx={1.4} fill={wood} />
      <rect x={-37} y={-24} width={56} height={4} rx={1.4} fill={shade(wood, 0.12)} />
    </motion.g>
  )
}
/** The premium kind comes with a pool. */
export function Pool({ light }: { light: Light }) {
  return (
    <motion.g {...arrive}>
      <path d="M-46-3L-32-17H40L54-3z" fill={light.wall} />
      <path d="M-37-5L-27-14.500H35L45-5z" fill={light.dark ? '#1f6f93' : '#4fc0dc'} />
      <path d="M-26-9h14M4-7h18M-6-12h10" stroke="#fff" strokeWidth={1.2} opacity={0.6} strokeLinecap="round" />
      <path d="M-20-16V-52" stroke={light.trim} strokeWidth={2} />
      <path d="M-46-44C-42-56-30-60-20-60S2-56 6-44c-4-2.500-8-2.500-13 0-4-2.500-9-2.500-13 0-4-2.500-9-2.500-13 0-5-2.500-9-2.500-13 0z" fill="#e0301a" />
      <path d="M-20-60c-4 3-6 9-6.500 15.500 4-1.800 9-1.800 13 0C-14-51-16-57-20-60z" fill="#fff" opacity={0.9} />
    </motion.g>
  )
}
