import { motion } from 'motion/react'
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { dayPart, istMinutes, present } from '@shared/time'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { spring } from '@/motion/tokens'
import { lights, seedOf, steady } from './light'
import { Barrier, Cabin, Cloud, FarCity, Sky, SkyLight, Stars, Tower, Tree, towerHeight, towerWidth } from './parts'

export interface SkylineSociety {
  id: string
  name: string
  city: string
  tree: TreeId
  towers: { name: string; floors: number; perFloor: number }[]
  /** Share of windows lit, 0 to 1. Null when there is nothing to measure yet: the buildings stay dark. */
  lit: number | null
  /** The figure under the name. */
  figure: string
  tone: 'go' | 'bay' | 'stop' | 'off'
}

const CELL = 6.6
const H = 300
const GROUND = 226

/**
 * Every society the builder runs, on one street. Each has its own trees and its own real towers, and the share of lit
 * windows is the number being looked at: a dark society is one that needs attention.
 */
export function Skyline({ societies, onPick, selected, at, className, measure }: { societies: SkylineSociety[]; onPick?: (id: string) => void; selected?: string | null; at?: number; className?: string; measure: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const tick = useNow(60_000)
  const now = at ?? tick
  const light = lights[dayPart(now)]
  const [over, setOver] = useState<string | null>(null)
  const plots = useMemo(() => {
    let x = 34
    return societies.map((s) => {
      const inner = s.towers.reduce((w, t) => w + towerWidth(t.perFloor, CELL) + 7, 0) - 7
      const width = Math.max(inner + 34, 118)
      const plot = { s, x, width, inner, tall: Math.max(...s.towers.map((t) => towerHeight(t.floors, CELL))) }
      x += width + 22
      return plot
    })
  }, [societies])
  const total = (plots[plots.length - 1]?.x ?? 0) + (plots[plots.length - 1]?.width ?? 0) + 34
  const lampTone = { go: '#4be08a', bay: '#ffc430', stop: '#ff6a55', off: '#9aa6c0' }

  return (
    <div className={cx('relative overflow-hidden', className)} style={{ background: light.sky[2] }}>
      <div className="scroll-x">
        <svg viewBox={`0 0 ${total} ${H}`} className="block h-[19rem] w-auto min-w-full" style={{ aspectRatio: `${total} / ${H}` }} preserveAspectRatio="xMidYMax slice" role="group" aria-label={`Societies by ${measure}`}>
          <Sky id={`k${id}`} light={light} width={total} height={GROUND + 4} />
          {light.dark && <Stars width={total} height={GROUND} />}
          <SkyLight minutes={istMinutes(now)} width={total} height={GROUND} light={light} />
          <Cloud y={26} seconds={170} delay={20} light={light} width={total} />
          <Cloud y={58} scale={0.7} seconds={140} delay={90} light={light} width={total} />
          <rect y={GROUND - 2} width={total} height={H - GROUND + 2} fill={light.ground} />
          <rect y={GROUND - 2} width={total} height={2.5} fill={light.groundEdge} />
          <rect y={GROUND + 6} width={total} height={13} fill={light.road} />
          {plots.map(({ s, x, width, inner, tall }, i) => {
            const accent = TREES[s.tree].bloom
            const hot = over === s.id || selected === s.id
            const seed = seedOf(s.id + s.name)
            let tx = (width - inner) / 2
            return (
              <g
                key={s.id}
                transform={`translate(${x} ${GROUND})`}
                role={onPick ? 'button' : undefined}
                tabIndex={onPick ? 0 : undefined}
                aria-label={`${s.name}, ${s.city}: ${s.figure}`}
                aria-pressed={selected === s.id}
                onClick={() => onPick?.(s.id)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick?.(s.id))}
                onMouseEnter={() => setOver(s.id)}
                onMouseLeave={() => setOver(null)}
                onFocus={() => setOver(s.id)}
                onBlur={() => setOver(null)}
                className={cx('outline-none', onPick && 'cursor-pointer')}
              >
                <rect x={-8} y={-tall - 26} width={width + 16} height={tall + 100} fill="transparent" />
                {hot && <rect x={-6} y={-8} width={width + 12} height={80} rx={10} fill="#fff" opacity={light.dark ? 0.1 : 0.34} />}
                <motion.g initial={{ y: 60, opacity: 0 }} animate={{ y: hot ? -4 : 0, opacity: 1 }} transition={{ ...spring.calm, delay: hot ? 0 : i * 0.05 }}>
                  {s.towers.map((t, k) => {
                    const here = tx
                    tx += towerWidth(t.perFloor, CELL) + 7
                    return (
                      <Tower
                        key={k}
                        x={here}
                        floors={t.floors}
                        perFloor={t.perFloor}
                        cell={CELL}
                        light={light}
                        accent={accent}
                        seed={seed + k}
                        window={s.lit === null ? () => false : (f, p) => steady(seed * 3.1 + k * 57 + f * 11.3 + p * 5.7) < s.lit! && (light.dark ? true : '#ffd773')}
                      />
                    )
                  })}
                </motion.g>
                <Tree x={2} kind={s.tree} size={0.5} light={light} seed={seed} />
                <Tree x={width - 4} kind={s.tree} size={0.42} light={light} seed={seed + 3} />
                <g transform={`translate(${width / 2} 0)`} textAnchor="middle" fill={light.dark ? '#fff' : '#14201a'}>
                  <text y={37} fontSize={12.5} fontWeight={740}>
                    {s.name}
                  </text>
                  <text y={50} fontSize={10} fontWeight={520} opacity={0.75}>
                    {s.city}
                  </text>
                  <text y={67} fontSize={13.5} fontWeight={780} style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {s.figure}
                  </text>
                  <circle cx={-(s.figure.length * 3.9 + 9)} cy={62.4} r={3.6} fill={lampTone[s.tone]} stroke={light.dark ? 'none' : '#14201a'} strokeOpacity={0.25} />
                </g>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}

/** One society's buildings on their own, for a card or a preview while it is being set up. */
export function SocietyPortrait({ towers, tree, className, at, seed = 'x', glow, sun = [0.08, 0.92] }: { towers: { name: string; floors: number; perFloor: number }[]; tree: TreeId; className?: string; at?: number; seed?: string; glow?: number; /** Between which parts of the width the sun and the moon cross. */ sun?: readonly [from: number, to: number] }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const now = at ?? present()
  const light = lights[dayPart(now)]
  const ref = useRef<SVGSVGElement>(null)
  const [aspect, setAspect] = useState(2)
  useLayoutEffect(() => {
    const el = ref.current!
    // Out of sight it has no size. It keeps the one it had.
    const measure = () => el.clientWidth && setAspect(el.clientWidth / Math.max(1, el.clientHeight))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const list = towers.filter((t) => t.floors > 0 && t.perFloor > 0).slice(0, 12)
  const cell = 9
  const inner = list.reduce((w, t) => w + towerWidth(t.perFloor, cell) + 11, 0)
  const tall = Math.max(90, ...list.map((t) => towerHeight(t.floors, cell)))
  // Fill the frame whatever its shape: more sky when it is tall, more street when it is wide.
  const height = Math.max(tall + 74, (inner + 120) / aspect)
  const width = Math.max(inner + 120, height * aspect)
  const n = seedOf(seed)
  const left = (width - inner + 11) / 2
  let x = left
  // A row of trees fills the street on either side of the buildings.
  const trees = Array.from({ length: Math.ceil(width / 46) }, (_, i) => i * 46 + 12).filter((t) => t < left - 150 || t > left + inner + 34)
  return (
    <svg ref={ref} viewBox={`0 0 ${width} ${height}`} className={className} preserveAspectRatio="xMidYMax slice" aria-hidden>
      <Sky id={`p${id}`} light={light} width={width} height={height} />
      {light.dark && <Stars width={width} height={height * 0.7} />}
      <SkyLight minutes={istMinutes(now)} width={width} height={height * 0.8} light={light} between={[sun[0] * width, sun[1] * width]} />
      <Cloud y={height * 0.12} seconds={150} delay={30} light={light} width={width} />
      <Cloud y={height * 0.26} scale={0.7} seconds={120} delay={80} light={light} width={width} />
      <FarCity width={width} base={height - 30} light={light} seed={n} />
      <rect y={height - 34} width={width} height={34} fill={light.ground} />
      <rect y={height - 34} width={width} height={2.5} fill={light.groundEdge} />
      <rect y={height - 24} width={width} height={14} fill={light.road} />
      <g fill={light.mark} opacity={0.75}>
        {Array.from({ length: Math.ceil(width / 30) }, (_, i) => (
          <rect key={i} x={i * 30 + 6} y={height - 17.6} width={13} height={1.4} />
        ))}
      </g>
      <g transform={`translate(0 ${height - 32})`}>
        {trees.map((x, i) => (
          <Tree key={i} x={x} kind={tree} size={0.5 + (i % 3) * 0.09} light={light} seed={n + i} />
        ))}
        {list.map((t, k) => {
          const here = x
          x += towerWidth(t.perFloor, cell) + 11
          return (
            <motion.g key={k} initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring.lively, delay: k * 0.04 }}>
              <Tower x={here} floors={t.floors} perFloor={t.perFloor} cell={cell} light={light} accent={TREES[tree].bloom} seed={n + k} name={t.name.slice(0, 2)} window={glow === undefined ? undefined : (f, p) => steady(n + k * 31 + f * 11 + p * 5) < glow} />
            </motion.g>
          )
        })}
        <Tree x={left - 20} kind={tree} size={0.86} light={light} seed={n + 20} />
        <Tree x={left + inner + 8} kind={tree} size={0.94} light={light} seed={n + 27} />
        {left > 190 && (
          <>
            <Cabin x={left - 128} light={light} />
            <Barrier x={left - 136} open={false} tone="green" light={light} length={42} />
          </>
        )}
      </g>
    </svg>
  )
}
