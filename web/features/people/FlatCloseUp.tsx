import { motion } from 'motion/react'
import { useId, useMemo } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { dayPart } from '@shared/time'
import { lights, seedOf, shade, steady } from '@/art/light'
import { Sky, Stars, Tower, towerHeight, windowAt } from '@/art/parts'
import { useSociety } from '@/app/me'
import { useNow } from '@/lib/hooks'
import { spring } from '@/motion/tokens'
import { lamplight, type FacadeTower } from './Facade'

const CELL = 14
const W = 47
const H = 35
/** A tube light catches on the third try. */
const catches = { opacity: [0, 0.75, 0.1, 0.9, 0.35, 1], transition: { duration: 0.55, times: [0, 0.1, 0.24, 0.42, 0.56, 0.8] } }

/**
 * One flat's window, seen from across the road. Dark means nobody lives there. Letting somebody in puts the light on, and
 * they come to the window.
 */
export function FlatCloseUp({ tower, floor, place, people, lit, livedIn, className }: { tower: FacadeTower | undefined; floor: number; place: number; people: number; lit: boolean; livedIn: (floor: number, place: number) => boolean; className?: string }) {
  const society = useSociety()
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const light = lights[dayPart(useNow(60_000))]
  const accent = TREES[society.tree as TreeId].bloom
  const floors = tower?.floors ?? Math.max(floor, 4)
  const perFloor = tower?.perFloor ?? Math.max(place, 4)
  const at = windowAt(floor, place, perFloor, CELL)
  const lamp = lamplight(light)
  const window = useMemo(() => (f: number, p: number) => (f === floor && p === place ? false : livedIn(f, p) ? lamp : false), [floor, place, livedIn, lamp])
  const tall = towerHeight(floors, CELL)
  const gw = CELL * 0.62
  const gh = CELL * 0.98 * 0.56
  const x = at.x - gw / 2
  const y = at.y - gh / 2 - 0.04
  const seed = seedOf(society.id) + floor * 7 + place
  const shown = Math.min(4, people)
  return (
    <svg viewBox={`${at.x - W / 2} ${at.y - H / 2 + 1.4} ${W} ${H}`} className={className} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <g transform={`translate(${at.x - 160} ${-tall - 60})`}><Sky id={`cs${id}`} light={light} width={320} height={tall + 60} />{light.dark && <Stars width={320} height={tall} />}</g>
      <rect x={at.x - 160} y={-1} width={320} height={40} fill={light.ground} />
      <Tower x={0} floors={floors} perFloor={perFloor} cell={CELL} light={light} accent={accent} window={window} name={tower?.name} />
      <radialGradient id={`cg${id}`}>
        <stop offset="0" stopColor={lamp} stopOpacity={light.dark ? 0.75 : 0.6} />
        <stop offset="1" stopColor={lamp} stopOpacity="0" />
      </radialGradient>
      <motion.circle cx={at.x} cy={at.y} r={15} fill={`url(#cg${id})`} initial={false} animate={{ opacity: lit ? 1 : 0, scale: lit ? 1 : 0.5 }} transition={spring.calm} style={{ transformOrigin: `${at.x}px ${at.y}px`, transformBox: 'view-box' }} />
      {/* The room: dark, then lit, then somebody in it. */}
      <rect x={x} y={y} width={gw} height={gh} fill={shade(light.glass, 0.35)} />
      <motion.rect x={x} y={y} width={gw} height={gh} fill={lamp} initial={false} animate={lit ? catches : { opacity: 0 }} />
      <clipPath id={`cc${id}`}><rect x={x} y={y} width={gw} height={gh} /></clipPath>
      <g clipPath={`url(#cc${id})`}>
        {Array.from({ length: shown }, (_, i) => {
          const px = at.x + (i - (shown - 1) / 2) * 1.95
          const size = 0.92 + steady(seed + i * 3.1) * 0.22
          return (
            <motion.g key={i} initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: lit ? 1 : 0 }} transition={{ ...spring.lively, delay: lit ? 0.38 + i * 0.05 : 0 }}>
              <g transform={`translate(${px} ${y + gh}) scale(${size})`} fill="#4a2f12">
                <path d="M-1.35 0c0-2 .3-3 1.35-3s1.350 1 1.350 3z" />
                <circle cy={-4.05} r={0.98} />
              </g>
            </motion.g>
          )
        })}
        {/* Curtains drawn back, in a cloth of their own. */}
        <path d={`M${x} ${y}h1.5c-.1 2.600-.4 4.800-1.100 ${gh}H${x}z`} fill={shade(accent, light.dark ? 0.35 : 0.08)} opacity={0.95} />
        <path d={`M${x + gw} ${y}h-1.500c.1 2.600.4 4.800 1.100 ${gh}h.4z`} fill={shade(accent, light.dark ? 0.45 : 0.18)} opacity={0.95} />
      </g>
      <rect x={x} y={y} width={gw} height={gh} fill="none" stroke={light.trim} strokeWidth={0.5} />
      {/* Balcony rail, with a tulsi pot once someone lives here. */}
      <g stroke={light.dark ? '#0e1530' : '#4d463b'} strokeWidth={0.22}>
        <path d={`M${x - 0.9} ${y + gh - 2.3}h${gw + 1.8}`} strokeWidth={0.36} />
        {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${x - 0.7 + (i * (gw + 1.4)) / 11} ${y + gh - 2.3}v2.500`} />)}
      </g>
      <motion.g initial={false} animate={{ opacity: lit ? 1 : 0 }} transition={{ duration: 0.3, delay: lit ? 0.5 : 0 }}>
        <g transform={`translate(${x + gw - 0.3} ${y + gh + 0.1})`}>
          <path d="M-.8-1.200H.8L.55 0H-.55z" fill="#b5532c" />
          <circle cx={-0.45} cy={-1.9} r={0.7} fill="#3f8a4e" />
          <circle cx={0.5} cy={-2.1} r={0.75} fill="#4c9a5b" />
          <circle cx={0} cy={-2.7} r={0.65} fill="#5bab69" />
        </g>
      </motion.g>
    </svg>
  )
}
