import { motion } from 'motion/react'
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { dayPart, istMinutes } from '@shared/time'
import { useNow } from '@/lib/hooks'
import { lights, seedOf, steady } from './light'
import { Barrier, Boxes, Cabin, CarSide, Cloud, FarCity, Scooter, Sky, SkyLight, Stars, Tower, Tree, towerHeight, towerWidth, Walker, windowAt } from './parts'

export interface Actor {
  id: string
  kind: 'guest' | 'delivery' | 'cab' | 'service' | 'crew'
  /** `waiting` at the barrier, `coming` along the road, `here` at the building. */
  state: 'waiting' | 'coming' | 'here'
}

const HEIGHT = 256
const GROUND = 214

/**
 * The top of a resident's home page. It is not decoration: who is at the barrier, who is on the way up, the parcels at
 * the gate and the light in your own window are all real.
 */
export function HomeScene({ home, tree, actors = [], parcels = 0, at, className }: { home: { label: string; floor: number; place: number; floors: number; perFloor: number; tower: string }; tree: TreeId; actors?: Actor[]; parcels?: number; at?: number; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  // On a narrow phone, or with larger text, the picture is taller than the scene is wide. The sky grows then: nothing is cut off at
  // the sides, where the reader's own window is.
  const [{ width, more }, setSize] = useState({ width: 390, more: 0 })
  const tick = useNow(60_000)
  const now = at ?? tick
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const minutes = istMinutes(now)
  const light = lights[dayPart(now)]
  const seed = seedOf(home.label)
  const accent = TREES[tree].bloom

  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => {
      if (!el.clientWidth || !el.clientHeight) return
      const across = Math.max(340, Math.min(1500, el.clientWidth * (HEIGHT / el.clientHeight)))
      setSize({ width: across, more: Math.max(0, (across * el.clientHeight) / el.clientWidth - HEIGHT) })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Tall towers are drawn with smaller windows so the roof stays in the picture.
  const cell = Math.min(15.5, 176 / (home.floors + 2.1))
  const tw = towerWidth(home.perFloor, cell)
  const towerX = width - tw - Math.max(24, width * 0.07)
  const pin = windowAt(home.floor, home.place, home.perFloor, cell)
  const gateX = 112
  const words = Math.min(190, width * 0.42)
  const cloudWidth = Math.ceil(width / 200) * 200
  const back = useMemo(() => {
    const list: { x: number; floors: number; cell: number }[] = []
    for (let x = 196, i = 0; x < towerX - 34; x += 74, i++) list.push({ x, floors: 7 + Math.floor(steady(seed + i) * 5), cell: 11 })
    return list
  }, [towerX, seed])
  const waiting = actors.filter((a) => a.state === 'waiting')
  const open = actors.some((a) => a.state === 'coming') && waiting.length === 0

  return (
    <div ref={box} className={className} aria-hidden>
      <svg viewBox={`0 ${-more} ${width} ${HEIGHT + more}`} className="block size-full" preserveAspectRatio="xMidYMax slice">
        <g transform={`translate(0 ${-more})`}>
          <Sky id={`sky${id}`} light={light} width={width} height={GROUND + 6 + more} />
          {light.dark && <Stars width={width} height={GROUND + more} />}
        </g>
        {/* The greeting has the left of the sky and the bell its top, so the sun and the moon keep clear of both. */}
        <g transform={`translate(${words} ${64 - more * 0.4})`}>
          <SkyLight minutes={minutes} width={width - words} height={118} light={light} />
        </g>
        <Cloud y={34} scale={1.15} seconds={120} delay={40} light={light} width={cloudWidth} />
        <Cloud y={66} scale={0.8} seconds={95} delay={12} light={light} width={cloudWidth} />
        <FarCity width={width} base={GROUND} light={light} seed={seed} />
        <rect y={GROUND - 4} width={width} height={HEIGHT - GROUND + 4} fill={light.ground} />
        <rect y={GROUND - 4} width={width} height={3} fill={light.groundEdge} />
        <g transform={`translate(0 ${GROUND})`}>
          {back.map((b, i) => (
            <Tower key={i} x={b.x} floors={b.floors} perFloor={3} cell={b.cell} light={light} accent={accent} seed={seed + i * 5} faint />
          ))}
          {back.map((b, i) => (
            <Tree key={i} x={b.x - 14} kind={tree} size={0.62} light={light} seed={seed + i} />
          ))}
          <Tree x={towerX - 17} kind={tree} size={0.92} light={light} seed={seed + 40} />
          <Tower x={towerX} floors={home.floors} perFloor={home.perFloor} cell={cell} light={light} accent={accent} seed={seed} home={{ floor: home.floor, place: home.place }} name={home.tower} />
          <Tree x={towerX + tw + 17} kind={tree} size={0.74} light={light} seed={seed + 41} />

          {/* Your own window: lit, ringed, and named with the plate from your door. */}
          <g transform={`translate(${towerX + pin.x} ${pin.y})`}>
            <circle r={cell * 1.5} fill={light.lit} opacity={light.dark ? 0.34 : 0.22} style={{ animation: 'twinkle 4s ease-in-out infinite' }} />
            <rect x={-cell * 0.4} y={-cell * 0.36} width={cell * 0.8} height={cell * 0.72} fill="none" stroke="#fff" strokeWidth={1.6} rx={1} />
            <path d={`M${-cell * 0.45} 0H-23`} stroke="#fff" strokeWidth={1.4} />
            <g transform="translate(-61 -9)">
              <rect width={40} height={18} rx={3.4} fill="#1d3ba8" />
              <rect x={1.7} y={1.7} width={36.6} height={14.6} rx={2.2} fill="none" stroke="#fff" strokeWidth={1} />
              <text x={20} y={13.2} textAnchor="middle" fontSize={11.5} fontWeight={740} fill="#fff" style={{ fontStretch: '80%' }}>
                {home.label}
              </text>
            </g>
          </g>

          {/* The road in */}
          <rect x={0} y={2} width={width} height={24} fill={light.road} />
          <g fill={light.mark} opacity={0.75}>
            {Array.from({ length: Math.ceil(width / 34) }, (_, i) => (
              <rect key={i} x={i * 34 + 6} y={13} width={15} height={2} />
            ))}
          </g>
          <Tree x={16} kind={tree} size={0.7} light={light} seed={seed + 9} />
          <Cabin x={gateX + 8} light={light} />
          {parcels > 0 && (
            <motion.g initial={{ y: -26, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.25 }}>
              <g transform={`translate(${gateX + 47} 0)`}>
                <Boxes n={parcels} />
              </g>
            </motion.g>
          )}
          {actors
            .filter((a) => a.state !== 'waiting')
            .map((a, i) => (
              <ActorOnRoad key={a.id} actor={a} from={gateX + 60} to={towerX - 32 - i * 40} />
            ))}
          {waiting.slice(0, 1).map((a) => (
            <motion.g key={a.id} initial={{ x: -60 }} animate={{ x: 42 }} transition={{ type: 'spring', stiffness: 60, damping: 14 }}>
              <g transform="translate(0 16)">
                <Figure kind={a.kind} />
              </g>
            </motion.g>
          ))}
          <g transform="translate(0 12)">
            <Barrier x={gateX} open={open} tone={waiting.length ? 'amber' : open ? 'green' : 'red'} light={light} length={44} />
          </g>
          <rect y={26} width={width} height={3} fill={light.groundEdge} />
        </g>
      </svg>
    </div>
  )
}

function ActorOnRoad({ actor, from, to }: { actor: Actor; from: number; to: number }) {
  const moving = actor.state === 'coming'
  // Someone on the way is shown part-way, still moving; someone who has arrived stands at the building.
  const target = moving ? from + (to - from) * 0.52 : to
  return (
    <motion.g initial={{ x: from - 70 }} animate={{ x: target }} transition={{ duration: moving ? 5 : 2.4, ease: 'easeOut' }}>
      <g transform="translate(0 16)">
        <Figure kind={actor.kind} moving={moving} />
      </g>
    </motion.g>
  )
}

export function Figure({ kind, moving }: { kind: Actor['kind']; moving?: boolean }) {
  if (kind === 'delivery') return <Scooter box="#e2452b" moving={moving} />
  if (kind === 'cab') return <CarSide cab moving={moving} />
  if (kind === 'crew') return <Walker shirt="#2d5a8c" vest bag="tools" walking={moving} skinTone={0} />
  if (kind === 'service') return <Walker shirt="#1f7a6d" bag="tools" walking={moving} skinTone={2} />
  return <Walker shirt="#b0418c" bag="gift" walking={moving} skinTone={1} />
}
export { towerHeight }
