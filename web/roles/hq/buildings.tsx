import { motion } from 'motion/react'
import { memo, useMemo, useState } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { seedOf, shade, steady, type Light } from '@/art/light'
import { towerHeight, towerWidth } from '@/art/parts'

/**
 * One society's towers in a handful of shapes, drawn to look like `Tower` in web/art. A street holds more than a thousand
 * flats, so windows are paths here and not elements, and only the ones that change are animated.
 */
export interface Block {
  name: string
  floors: number
  perFloor: number
}

/** Everything is drawn at this size and scaled as a whole, so the small building on the street and the big one in the panel are the same picture. */
export const C = 10
export const GAP = C * 1.06

export const groupWidth = (towers: readonly Block[]): number => towers.reduce((w, t) => w + towerWidth(t.perFloor, C) + GAP, 0) - GAP
export const groupHeight = (towers: readonly Block[]): number => Math.max(0, ...towers.map((t) => towerHeight(t.floors, C)))
/** Width and height in windows, for working out how large a window can be. */
export const groupCells = (towers: readonly Block[]): { across: number; up: number } => ({ across: groupWidth(towers) / C, up: groupHeight(towers) / C })

/** Which windows are lit. The same flat always comes on in the same place in the order, so a change shows as a change. */
export interface Lights {
  /** How many in all, or tower by tower when that is known. */
  lit: number | readonly number[]
  /** The first of them glow red. */
  red?: number
}

export interface Pane {
  x: number
  y: number
  tower: number
  inShade: boolean
  order: number
}
const paneW = C * 0.62
const row = C * 0.98
const paneH = row * 0.56
const stilt = C * 1.05

export function panesOf(towers: readonly Block[], seed: number): Pane[] {
  const out: Pane[] = []
  let left = 0
  towers.forEach((t, k) => {
    const w = towerWidth(t.perFloor, C)
    const side = Math.min(w * 0.26, C * 1.5)
    const mid = Math.floor(t.perFloor / 2)
    for (let f = 0; f < t.floors; f++)
      for (let p = 0; p < t.perFloor; p++) {
        const x = C * 0.45 + p * C + (C - paneW) / 2 + (p >= mid ? C * 0.09 : -C * 0.09)
        out.push({ x: left + x, y: -(stilt + (f + 1) * row) + row * 0.2, tower: k, inShade: x + paneW / 2 > w - side, order: steady(seed * 3.1 + k * 57 + f * 11.3 + p * 5.7) })
      }
    left += w + GAP
  })
  return out
}
const box = (x: number, y: number, w: number, h: number) => `M${x.toFixed(1)} ${y.toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h${(-w).toFixed(1)}z`

type Glow = 0 | 1 | 2
/** 0 dark, 1 lit, 2 red, for every window in turn. */
function glowOf(panes: Pane[], { lit, red = 0 }: Lights): Glow[] {
  const state = panes.map((): Glow => 0)
  const line = panes.map((_, i) => i).sort((a, b) => panes[a]!.order - panes[b]!.order)
  if (typeof lit === 'number') line.slice(0, Math.round(lit)).forEach((i, n) => (state[i] = n < red ? 2 : 1))
  else lit.forEach((n, k) => line.filter((i) => panes[i]!.tower === k).slice(0, n).forEach((i) => (state[i] = 1)))
  return state
}

interface Paint {
  light: Light
  accent: string
}
/** The sizes every part of one tower is drawn from. */
export function shapeOf({ floors, perFloor }: Pick<Block, 'floors' | 'perFloor'>) {
  const w = towerWidth(perFloor, C)
  return { w, side: Math.min(w * 0.26, C * 1.5), mid: Math.floor(perFloor / 2), top: -(floors * row + stilt), row, stilt }
}
/** Lift room, water tank and parapet, drawn for a roof at y = 0. */
export function Roof({ perFloor, light, accent }: Paint & { perFloor: number }) {
  const { w, side } = shapeOf({ floors: 1, perFloor })
  return (
    <>
      <path d={box(w * 0.56, -C * 0.85, C * 1.5, C * 0.9)} fill={light.wallShade} />
      <path d={box(w * 0.56, -C * 0.85, C * 0.8, C * 0.9)} fill={light.wall} />
      <rect x={w * 0.2} y={-C * 0.78} width={C * 0.95} height={C * 0.62} rx={C * 0.14} fill={light.dark ? '#0d1220' : '#2b2f36'} />
      <path d={box(w * 0.2 + C * 0.08, -C * 0.18, C * 0.12, C * 0.18) + box(w * 0.2 + C * 0.75, -C * 0.18, C * 0.12, C * 0.18)} fill={light.trim} />
      {/* The society's colour is on the parapet and above the stilts. On the stair core it would read as a column of lit windows. */}
      <rect x={-C * 0.12} y={-C * 0.26} width={w + C * 0.24} height={C * 0.42} fill={accent} />
      <rect x={w - side} y={-C * 0.26} width={side + C * 0.12} height={C * 0.42} fill="#000" opacity={0.16} />
    </>
  )
}
/** The open parking everything stands on. */
export function Stilts({ perFloor, light, accent, name }: Paint & { perFloor: number; name?: string }) {
  const { w, side } = shapeOf({ floors: 1, perFloor })
  const step = (w - C * 0.3) / perFloor
  const posts = Array.from({ length: perFloor + 1 }, (_, i) => i)
  const draw = (list: number[]) => list.map((i) => box(i * step, -stilt, C * 0.3, stilt)).join('')
  return (
    <>
      <path d={draw(posts.filter((i) => i <= perFloor * 0.72))} fill={light.wall} />
      <path d={draw(posts.filter((i) => i > perFloor * 0.72))} fill={light.wallShade} />
      <rect x={C * 0.3} y={-stilt * 0.86} width={w - C * 0.6} height={stilt * 0.86} fill={light.dark ? '#0b1020' : '#4b4f57'} opacity={0.55} />
      <rect y={-stilt - C * 0.02} width={w} height={C * 0.2} fill={accent} />
      {name && (
        <text x={(w - side) / 2} y={-stilt * 0.24} textAnchor="middle" fontSize={C * 0.68} fontWeight={800} fill="#fff" style={{ fontStretch: '85%' }}>
          {name.slice(0, 2)}
        </text>
      )}
    </>
  )
}

/** The walls and roofs. None of it depends on the numbers, so it is drawn once. */
const Shells = memo(function Shells({ towers, light, accent, names }: Paint & { towers: readonly Block[]; names?: boolean }) {
  let left = 0
  return (
    <>
      {towers.map((t, k) => {
        const { w, side, mid, top } = shapeOf(t)
        const x = left
        left += w + GAP
        const body = t.floors * row + stilt * 0.18
        return (
          <g key={k} transform={`translate(${x} 0)`}>
            <rect y={top} width={w} height={body} fill={light.wall} />
            <rect x={w - side} y={top} width={side} height={body} fill={light.wallShade} />
            <rect x={C * 0.45 + mid * C - C * 0.05} y={top} width={C * 0.1} height={t.floors * row} fill={light.trim} opacity={0.55} />
            <g transform={`translate(0 ${top})`}>
              <Roof perFloor={t.perFloor} light={light} accent={accent} />
            </g>
            <Stilts perFloor={t.perFloor} light={light} accent={accent} name={names ? t.name : undefined} />
          </g>
        )
      })}
    </>
  )
})
export const Glass = memo(function Glass({ panes, light }: { panes: Pane[]; light: Light }) {
  const pane = (list: Pane[]) => list.map((p) => box(p.x, p.y, paneW, paneH)).join('')
  const slab = (list: Pane[]) => list.map((p) => box(p.x - C * 0.08, p.y + paneH, paneW + C * 0.16, C * 0.1)).join('')
  const sun = panes.filter((p) => !p.inShade)
  const dim = panes.filter((p) => p.inShade)
  return (
    <>
      <path d={pane(sun)} fill={light.glass} />
      <path d={pane(dim)} fill={light.glassShade} />
      <path d={slab(sun)} fill={light.trim} />
      <path d={slab(dim)} fill={shade(light.wallShade, 0.12)} />
    </>
  )
})

const WAVES = 5
/** Lamplight, brighter by day so that it still reads against a white wall, and the red of the barrier's lamp. */
export const lampColour = (light: Light): string => (light.dark ? light.lit : '#ffc21f')
export const redLamp = (light: Light): string => (light.dark ? '#ff6a4d' : '#e0301a')

/**
 * The lit windows. When the numbers change, only the flats that changed switch on or off, a few at a time, the way a real
 * street does at dusk.
 */
function Lamps({ panes, glow, light, wait }: { panes: Pane[]; glow: Glow[]; light: Light; wait: number | null }) {
  const key = glow.join('')
  const [turn, setTurn] = useState<{ n: number; key: string; now: Glow[]; before: Glow[] }>({ n: 0, key, now: glow, before: wait === null ? glow : glow.map(() => 0) })
  if (turn.key !== key) setTurn({ n: turn.n + 1, key, now: glow, before: turn.now.length === glow.length ? turn.now : glow.map(() => 0) })
  const { now, before, n } = turn.key === key ? turn : { now: glow, before: glow, n: turn.n }
  const draw = (keep: (i: number) => boolean) => {
    let d = ''
    panes.forEach((p, i) => keep(i) && (d += box(p.x - 0.35, p.y - 0.35, paneW + 0.7, paneH + 0.7)))
    return d
  }
  const colour = { 1: lampColour(light), 2: redLamp(light) }
  const parts = [1, 2] as const
  return (
    <>
      {parts.map((c) => {
        const d = draw((i) => now[i] === c && before[i] === c)
        return d && <path key={`stay-${c}`} d={d} fill={colour[c]} />
      })}
      {Array.from({ length: WAVES }, (_, wave) =>
        parts.map((c) => {
          const mine = (i: number) => Math.floor(panes[i]!.order * 97) % WAVES === wave && now[i] !== before[i]
          const on = draw((i) => mine(i) && now[i] === c)
          const off = draw((i) => mine(i) && before[i] === c)
          const at = { duration: 0.16, delay: (wait ?? 0) + wave * 0.055 }
          return (
            <g key={`${n}-${wave}-${c}`}>
              {off && <motion.path d={off} fill={colour[c]} initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={at} />}
              {on && <motion.path d={on} fill={colour[c]} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={at} />}
            </g>
          )
        }),
      )}
    </>
  )
}

export interface BuildingsProps {
  id: string
  towers: readonly Block[]
  tree: TreeId
  light: Light
  lights: Lights
  /** Painted tower names, when the picture is large enough to read them. */
  names?: boolean
  /** Seconds before the first lights come on. Null when they have been on all along. */
  wait?: number | null
}
/** The towers alone, standing on y = 0. Put it inside an `<svg>` with `viewBox={frame(towers)}`. */
export const Buildings = memo(function Buildings({ id, towers, tree, light, lights, names, wait = 0 }: BuildingsProps) {
  const shape = towers.map((t) => `${t.name}.${t.floors}.${t.perFloor}`).join()
  // The list is rebuilt on every refetch although the towers are the same ones.
  const still = useMemo(() => towers, [shape]) // eslint-disable-line react/exhaustive-deps
  const panes = useMemo(() => panesOf(still, seedOf(id)), [still, id])
  const { lit, red } = lights
  const lineUp = typeof lit === 'number' ? lit : lit.join()
  const glow = useMemo(() => glowOf(panes, { lit, red }), [panes, lineUp, red]) // eslint-disable-line react/exhaustive-deps
  return (
    <>
      <Shells towers={still} light={light} accent={TREES[tree].bloom} names={names} />
      <Glass panes={panes} light={light} />
      <Lamps panes={panes} glow={glow} light={light} wait={wait} />
    </>
  )
})
export const frame = (towers: readonly Block[]): string => {
  const h = groupHeight(towers)
  return `${-C * 0.12} ${-h} ${groupWidth(towers) + C * 0.24} ${h}`
}
