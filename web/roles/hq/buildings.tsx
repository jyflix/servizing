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
const C = 10
const GAP = C * 1.06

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

interface Pane {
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

function panesOf(towers: readonly Block[], seed: number): Pane[] {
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
  // Turn the random numbers into places in line, one line for the society and one inside each tower.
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

/** The walls, roofs and dark glass. None of it depends on the numbers, so it is drawn once. */
const Shells = memo(function Shells({ towers, light, accent, names }: { towers: readonly Block[]; light: Light; accent: string; names?: boolean }) {
  let left = 0
  return (
    <>
      {towers.map((t, k) => {
        const x = left
        const w = towerWidth(t.perFloor, C)
        left += w + GAP
        const top = -(t.floors * row + stilt)
        const body = t.floors * row + stilt * 0.18
        const side = Math.min(w * 0.26, C * 1.5)
        const mid = Math.floor(t.perFloor / 2)
        const step = (w - C * 0.3) / t.perFloor
        const posts = Array.from({ length: t.perFloor + 1 }, (_, i) => i)
        return (
          <g key={k} transform={`translate(${x} 0)`}>
            <path d={box(w * 0.56, top - C * 0.85, C * 1.5, C * 0.9)} fill={light.wallShade} />
            <path d={box(w * 0.56, top - C * 0.85, C * 0.8, C * 0.9)} fill={light.wall} />
            <rect x={w * 0.2} y={top - C * 0.78} width={C * 0.95} height={C * 0.62} rx={C * 0.14} fill={light.dark ? '#0d1220' : '#2b2f36'} />
            <path d={box(w * 0.2 + C * 0.08, top - C * 0.18, C * 0.12, C * 0.18) + box(w * 0.2 + C * 0.75, top - C * 0.18, C * 0.12, C * 0.18)} fill={light.trim} />
            <rect y={top} width={w} height={body} fill={light.wall} />
            <rect x={w - side} y={top} width={side} height={body} fill={light.wallShade} />
            <rect x={-C * 0.12} y={top - C * 0.14} width={w + C * 0.24} height={C * 0.24} fill={light.trim} />
            <rect x={C * 0.45 + mid * C - C * 0.14} y={top + C * 0.1} width={C * 0.28} height={t.floors * row - C * 0.02} fill={accent} />
            <path d={posts.filter((i) => i <= t.perFloor * 0.72).map((i) => box(i * step, -stilt, C * 0.3, stilt)).join('')} fill={light.wall} />
            <path d={posts.filter((i) => i > t.perFloor * 0.72).map((i) => box(i * step, -stilt, C * 0.3, stilt)).join('')} fill={light.wallShade} />
            <rect x={C * 0.3} y={-stilt * 0.86} width={w - C * 0.6} height={stilt * 0.86} fill={light.dark ? '#0b1020' : '#4b4f57'} opacity={0.55} />
            {names && (
              <text x={(w - side) / 2} y={-stilt * 0.24} textAnchor="middle" fontSize={C * 0.68} fontWeight={800} fill="#fff" style={{ fontStretch: '85%' }}>
                {t.name.slice(0, 2)}
              </text>
            )}
          </g>
        )
      })}
    </>
  )
})
const Glass = memo(function Glass({ panes, light }: { panes: Pane[]; light: Light }) {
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
function Lamps({ panes, glow, light, wait }: { panes: Pane[]; glow: Glow[]; light: Light; wait: number }) {
  const key = glow.join('')
  const [turn, setTurn] = useState<{ n: number; key: string; now: Glow[]; before: Glow[] }>({ n: 0, key, now: glow, before: glow.map(() => 0) })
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
          const at = { duration: 0.16, delay: wait + wave * 0.055 }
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
  /** Seconds before the first lights come on. */
  wait?: number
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
