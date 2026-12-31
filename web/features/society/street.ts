import { towerHeight, towerWidth, windowAt } from '@/art/parts'
import type { FlatData, TowerData } from './lens'

/**
 * Where everything stands. `Tower` draws with one measure for both directions; a 22-floor tower would then be too narrow to
 * point at, so it is widened by `wide`. All positions are in CSS pixels, with the ground line of each row at `ground`.
 */
export interface Spot {
  tower: TowerData
  /** From the left, over all rows: the light reaches the first tower first. */
  index: number
  left: number
  ground: number
  cell: number
  wide: number
  width: number
  height: number
}
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

const ROW = 0.98
const STILT = 1.05

export function windowBox(s: Spot, floor: number, place: number): Box {
  const at = windowAt(floor, place, s.tower.perFloor, s.cell)
  const w = s.cell * 0.62 * s.wide
  const h = s.cell * ROW * 0.56
  return { x: s.left + at.x * s.wide - w / 2, y: s.ground + at.y - h / 2, w, h }
}

/** The flat under the finger, or the nearest one: the gaps between windows belong to the windows. */
export function flatAt(spots: readonly Spot[], x: number, y: number): { spot: Spot; flat: FlatData } | null {
  const spot = spots.find((s) => x >= s.left - 6 && x <= s.left + s.width + 6 && y >= s.ground - s.height && y <= s.ground)
  if (!spot) return null
  const { cell, wide, tower } = spot
  const row = cell * ROW
  const floor = clamp(Math.round((spot.ground - y - cell * STILT + row * 0.48) / row), 1, tower.floors)
  const place = clamp(Math.floor(((x - spot.left) / wide - cell * 0.45) / cell) + 1, 1, tower.perFloor)
  const flat = tower.flats.find((f) => f.floor === floor && f.place === place)
  return flat ? { spot, flat } : null
}
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

export interface Street {
  spots: Spot[]
  height: number
}
export interface Room {
  width: number
  /** The tallest a tower may be drawn, in one row. */
  tall: number
  /** Space above the roofs, for words and sky. */
  above: number
  /** Space under each row, for the names. */
  below: number
  side: number
  gap: number
  /** Windows are never drawn smaller than this unless there is no other way, nor larger. */
  small: number
  large: number
  /** How much wider than its natural shape a tower may get. */
  stretch: number
}

/** Puts the towers in one row, or in two or three when they would get too small to read. */
export function layOut(towers: readonly TowerData[], room: Room): Street {
  const usable = room.width - room.side * 2
  let best: { rows: TowerData[][]; cell: number } | null = null
  for (let n = 1; n <= Math.min(3, towers.length); n++) {
    const size = Math.ceil(towers.length / n)
    const rows = Array.from({ length: n }, (_, i) => towers.slice(i * size, (i + 1) * size)).filter((r) => r.length)
    const cell = Math.min(
      room.large,
      ...rows.map((r) => (usable - room.gap * (r.length - 1)) / r.reduce((w, t) => w + towerWidth(t.perFloor, 1), 0)),
      ...rows.map((r) => (n === 1 ? room.tall : room.tall * 0.72) / Math.max(...r.map((t) => towerHeight(t.floors, 1)))),
    )
    if (!best || cell > best.cell) best = { rows, cell }
    if (cell >= room.small) break
  }
  const { rows, cell } = best!
  const spots: Spot[] = []
  let ground = room.above
  let index = 0
  for (const row of rows) {
    const natural = row.reduce((w, t) => w + towerWidth(t.perFloor, cell), 0)
    const wide = clamp((usable - room.gap * (row.length - 1)) / natural, 1, room.stretch)
    const total = natural * wide + room.gap * (row.length - 1)
    ground += Math.max(...row.map((t) => towerHeight(t.floors, cell)))
    let left = (room.width - total) / 2
    for (const tower of row) {
      const width = towerWidth(tower.perFloor, cell) * wide
      spots.push({ tower, index: index++, left, ground, cell, wide, width, height: towerHeight(tower.floors, cell) })
      left += width + room.gap
    }
    ground += room.below
  }
  return { spots, height: ground }
}

/** The flat one step away, for arrow keys. Sideways goes on into the next tower. */
export function neighbour(spots: readonly Spot[], from: { spot: Spot; flat: FlatData } | null, key: string): { spot: Spot; flat: FlatData } | null {
  if (!from) return spots[0] ? find(spots[0], 1, 1) : null
  const { spot, flat } = from
  if (key === 'ArrowUp') return find(spot, Math.min(spot.tower.floors, flat.floor + 1), flat.place)
  if (key === 'ArrowDown') return find(spot, Math.max(1, flat.floor - 1), flat.place)
  const place = flat.place + (key === 'ArrowRight' ? 1 : -1)
  if (place >= 1 && place <= spot.tower.perFloor) return find(spot, flat.floor, place)
  const next = spots[spot.index + (key === 'ArrowRight' ? 1 : -1)]
  return next ? find(next, Math.min(next.tower.floors, flat.floor), key === 'ArrowRight' ? 1 : next.tower.perFloor) : from
}
function find(spot: Spot, floor: number, place: number) {
  const flat = spot.tower.flats.find((f) => f.floor === floor && f.place === place)
  return flat ? { spot, flat } : null
}
