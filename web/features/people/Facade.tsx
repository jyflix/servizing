import { memo, useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { dayPart, istMinutes } from '@shared/time'
import { lights, seedOf, type Light } from '@/art/light'
import { Cloud, FarCity, Sky, SkyLight, Stars, Tower, towerHeight, towerWidth, Tree, windowAt } from '@/art/parts'
import { useSociety } from '@/app/me'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { useMorph } from '@/lib/nav'
import { Plate } from '@/ui/Plate'

export interface FacadeFlat {
  id: string
  label: string
  number: string
  floor: number
  place: number
}
export interface FacadeTower<F extends FacadeFlat = FacadeFlat> {
  id: string
  name: string
  floors: number
  perFloor: number
  flats: F[]
}
type Paint = string | boolean

/** Puts a flat list back into its buildings. */
export function buildingsOf<F extends FacadeFlat & { towerId: string; tower: string }>(flats: readonly F[]): FacadeTower<F>[] {
  const towers = new Map<string, FacadeTower<F>>()
  for (const f of flats) {
    const t = towers.get(f.towerId) ?? { id: f.towerId, name: f.tower, floors: 0, perFloor: 0, flats: [] }
    t.floors = Math.max(t.floors, f.floor)
    t.perFloor = Math.max(t.perFloor, f.place)
    t.flats.push(f)
    towers.set(f.towerId, t)
  }
  return [...towers.values()]
}

const GAP = 1.1
const SKY = 24
const STREET = 26
const EDGE = 1.6
const spread = (towers: readonly FacadeTower[]) => towers.reduce((w, t) => w + towerWidth(t.perFloor, 1), 0) + Math.max(0, towers.length - 1) * GAP + EDGE * 2
const tallest = (towers: readonly FacadeTower[]) => Math.max(1, ...towers.map((t) => towerHeight(t.floors, 1)))
/** The largest windows that still let every tower fit in this space. */
export const cellFor = (towers: readonly FacadeTower[], width: number, height: number, most = 46): number => Math.min(most, width / spread(towers), (height - SKY - STREET) / tallest(towers))
export const facadeHeight = (towers: readonly FacadeTower[], cell: number): number => Math.round(tallest(towers) * cell + SKY + STREET)

const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
/** Between two colours: 0 is the first, 1 the second. */
export const mix = (a: string, b: string, by: number): string => `#${[0, 1, 2].map((i) => Math.round(channel(a, i) * (1 - by) + channel(b, i) * by).toString(16).padStart(2, '0')).join('')}`
/** A window with somebody home. By day the lamplight has to be stronger to be seen. */
export const lamplight = (light: Light): string => (light.dark ? light.lit : '#ffc93f')
/** A window that is not part of the question being asked: almost wall. */
export const faded = (light: Light, lit: boolean): string => mix(light.wall, lit ? lamplight(light) : light.glass, light.dark ? 0.26 : 0.2)

interface Props<F extends FacadeFlat> {
  towers: FacadeTower<F>[]
  paint: (flat: F, light: Light) => Paint
  /** Said beside the plate, and to screen readers. */
  say: (flat: F) => string
  onPick: (flat: F) => void
  cell: number
  /** This flat's window is ringed. */
  ring?: string | null
  /** The window that is named at first, as if the mouse were on it. */
  start?: string | null
  /** Writes the number in each window. For windows a thumb can hit. */
  numbers?: boolean
  /** Where a flat's page is, so its plate can travel there. */
  to?: (flat: F) => string
  /** Low towers under a sky as tall as the box they are given. */
  fill?: boolean
  className?: string
}

/** The society's own towers. Every window is a flat, says who it is, and opens. */
export function Facade<F extends FacadeFlat>({ towers, paint, say, onPick, cell, ring, start = null, numbers, to, fill, className }: Props<F>) {
  const society = useSociety()
  const tree = society.tree as TreeId
  const box = useRef<HTMLDivElement>(null)
  const [{ width, room }, setSize] = useState({ width: 0, room: 0 })
  const [over, setOver] = useState<string | null>(start)
  const now = useNow(60_000)
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const light = lights[dayPart(now)]
  const seed = seedOf(society.id)

  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setSize({ width: el.clientWidth, room: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const height = Math.max(facadeHeight(towers, cell), fill ? room : 0)
  const ground = height - STREET
  const need = spread(towers) * cell
  const full = Math.max(width, need)
  const spots = useMemo(() => {
    let x = (full - need) / 2 + EDGE * cell
    return towers.map((t) => {
      const spot = { t, x }
      x += towerWidth(t.perFloor, cell) + GAP * cell
      return spot
    })
  }, [towers, cell, full, need])
  const flats = useMemo(() => new Map(towers.flatMap((t) => t.flats.map((f) => [f.id, { flat: f, tower: t }] as const))), [towers])
  const colours = useMemo(() => new Map(towers.flatMap((t) => t.flats.map((f) => [f.id, paint(f, light)] as const))), [towers, paint, light])
  const words = useMemo(() => new Map(towers.flatMap((t) => t.flats.map((f) => [f.id, `${f.label}, ${say(f)}`] as const))), [towers, say])
  const latest = useRef(onPick)
  latest.current = onPick
  const pick = useCallback((flatId: string) => {
    const found = flats.get(flatId)
    if (found) latest.current(found.flat)
  }, [flats])

  const at = (flatId: string | null | undefined) => {
    const found = flatId ? flats.get(flatId) : undefined
    const spot = found && spots.find((s) => s.t === found.tower)
    if (!found || !spot) return null
    const w = windowAt(found.flat.floor, found.flat.place, found.tower.perFloor, cell)
    return { ...found, x: spot.x + w.x, y: ground + w.y }
  }
  const shown = at(over)
  const ringed = at(ring)
  const left = spots[0]?.x ?? 0
  const last = spots.at(-1)
  const right = last ? last.x + towerWidth(last.t.perFloor, cell) : full
  return (
    <div className={cx('scroll-x relative overflow-y-hidden', className)} style={{ background: light.sky[2], minHeight: height }} ref={box} onPointerLeave={() => setOver(null)}>
      {width > 0 && (
        <div className="relative" style={{ width: full, height }}>
          <svg width={full} height={height} className="block" role="group" aria-label={`Flats in ${society.name}. Use the arrow keys to move between windows.`}>
            <Sky id={`fs${id}`} light={light} width={full} height={ground + 2} />
            {light.dark && <Stars width={full} height={ground} />}
            <SkyLight minutes={istMinutes(now)} width={full} height={ground * 0.8} light={light} />
            <Cloud y={16} seconds={170} delay={30} light={light} width={full} />
            <FarCity width={full} base={ground} light={light} seed={seed} />
            <rect y={ground - 2} width={full} height={STREET + 2} fill={light.ground} />
            <rect y={ground - 2} width={full} height={2.5} fill={light.groundEdge} />
            <rect y={ground + 8} width={full} height={STREET} fill={light.road} />
            <g transform={`translate(0 ${ground})`}>
              {Array.from({ length: Math.ceil(full / 58) }, (_, i) => i * 58 + 18)
                .filter((x) => x < left - 34 || x > right + 34)
                .map((x, i) => <Tree key={x} x={x} kind={tree} size={0.56 + (i % 3) * 0.12} light={light} seed={seed + i} />)}
              {spots.map(({ t, x }) => <Building key={t.id} tower={t} x={x} cell={cell} light={light} accent={TREES[tree].bloom} colours={colours} words={words} numbers={numbers} onOver={setOver} onPick={pick} />)}
              <Tree x={left - 14} kind={tree} size={0.62} light={light} seed={seed + 51} />
              <Tree x={right + 14} kind={tree} size={0.7} light={light} seed={seed + 57} />
            </g>
            {ringed && <Ring at={ringed} cell={cell} light={light} />}
            {shown && shown.flat.id !== ring && <Ring at={shown} cell={cell} light={light} soft />}
          </svg>
          {shown && (
            <Tip key={shown.flat.id} flat={shown.flat} say={say(shown.flat)} to={to?.(shown.flat)} x={Math.min(Math.max(shown.x, 96), full - 96)} y={shown.y - cell * 0.62} below={shown.y < 84} drop={cell * 1.2} />
          )}
        </div>
      )}
    </div>
  )
}

/** Around the window that is meant. White on a wall at night, and dark on a white one by day. */
const Ring = ({ at, cell, light, soft }: { at: { x: number; y: number }; cell: number; light: Light; soft?: boolean }) => (
  <rect x={at.x - cell * 0.43} y={at.y - cell * 0.38} width={cell * 0.86} height={cell * 0.78} rx={cell * 0.08} fill="none" stroke={light.dark ? '#fff' : '#14201a'} strokeWidth={soft ? 2 : 2.6} style={{ filter: `drop-shadow(0 0 3px ${light.dark ? 'rgb(10 18 14 / 0.75)' : 'rgb(255 255 255 / 0.9)'})` }} pointerEvents="none" />
)

function Tip({ flat, say, to, x, y, below, drop }: { flat: FacadeFlat; say: string; to?: string; x: number; y: number; below: boolean; drop: number }) {
  const morph = useMorph(to ?? '-')
  return (
    <div className="scheme-dark pointer-events-none absolute z-10 flex max-w-60 items-center gap-2.5 rounded-xl bg-raised py-2 pl-2 pr-3 shadow-lift" style={{ left: x, top: below ? y + drop : y, transform: `translate(-50%, ${below ? '8px' : 'calc(-100% - 6px)'})` }}>
      <Plate label={flat.label} style={morph} />
      <span className="t-small leading-tight">{say}</span>
    </div>
  )
}

const Building = memo(function Building({ tower, x, cell, light, accent, colours, words, numbers, onOver, onPick }: { tower: FacadeTower; x: number; cell: number; light: Light; accent: string; colours: Map<string, Paint>; words: Map<string, string>; numbers?: boolean; onOver: (id: string | null) => void; onPick: (id: string) => void }) {
  const places = useMemo(() => new Map(tower.flats.map((f) => [`${f.floor}.${f.place}`, f])), [tower.flats])
  const window = useCallback((floor: number, place: number) => colours.get(places.get(`${floor}.${place}`)?.id ?? '') ?? false, [colours, places])
  const group = useRef<SVGGElement>(null)
  const row = cell * 0.98
  const idOf = (e: { target: EventTarget }) => (e.target as Element).getAttribute('data-id')
  const move = (e: KeyboardEvent) => {
    const el = e.target as SVGRectElement
    const flat = tower.flats.find((f) => f.id === el.getAttribute('data-id'))
    if (!flat) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onPick(flat.id)
      return
    }
    const [up, across] = ({ ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, [number, number]>)[e.key] ?? [0, 0]
    const next = places.get(`${flat.floor + up}.${flat.place + across}`)
    if (!(up || across) || !next) return
    e.preventDefault()
    const to = group.current?.querySelector<SVGRectElement>(`[data-id="${next.id}"]`)
    if (!to) return
    el.tabIndex = -1
    to.tabIndex = 0
    to.focus()
  }
  const lead = tower.flats.reduce((a, b) => (b.floor > a.floor || (b.floor === a.floor && b.place < a.place) ? b : a), tower.flats[0]!)
  return (
    <g>
      <Tower x={x} floors={tower.floors} perFloor={tower.perFloor} cell={cell} light={light} accent={accent} window={window} name={tower.name} />
      {cell >= 17 &&
        Array.from({ length: tower.floors }, (_, i) => i + 1)
          .filter((f) => cell >= 26 || f % 2 === 0)
          .map((f) => (
            <text key={f} x={x - 5} y={windowAt(f, 1, tower.perFloor, cell).y + 3.5} textAnchor="end" fontSize={numbers ? 12 : 10} fontWeight={640} fill={light.dark ? '#fff' : '#14201a'} opacity={0.6} aria-hidden>
              {f}
            </text>
          ))}
      <g ref={group} transform={`translate(${x} 0)`} onClick={(e) => { const id = idOf(e); if (id) onPick(id) }} onPointerOver={(e) => e.pointerType === 'mouse' && onOver(idOf(e))} onFocus={(e) => (e.target as Element).matches(':focus-visible') && onOver(idOf(e))} onBlur={() => onOver(null)} onKeyDown={move}>
        {tower.flats.map((f) => {
          const at = windowAt(f.floor, f.place, tower.perFloor, cell)
          const colour = colours.get(f.id)
          return (
            <g key={f.id}>
              {numbers && (
                <text x={at.x} y={at.y + cell * 0.06} textAnchor="middle" fontSize={f.number.length > 3 ? cell * 0.235 : cell * 0.27} fontWeight={760} fill={colour === false || colour === light.glass ? '#fff' : '#2a1f00'} opacity={0.92} style={{ fontStretch: '80%' }} aria-hidden>
                  {f.number}
                </text>
              )}
              <rect data-id={f.id} x={at.x - cell / 2} y={at.y - row * 0.48} width={cell} height={row} fill="transparent" role="button" tabIndex={f === lead ? 0 : -1} aria-label={words.get(f.id)} className="cursor-pointer outline-none" />
            </g>
          )
        })}
      </g>
    </g>
  )
})
