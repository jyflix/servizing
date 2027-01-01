import { CaretRight } from '@phosphor-icons/react'
import { memo, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import type { Light } from '@/art/light'
import { seedOf } from '@/art/light'
import { Cloud, FarCity, Sky, SkyLight, Stars, Tower, Tree } from '@/art/parts'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useCalm } from '@/lib/hooks'
import { useMorph } from '@/lib/nav'
import { Plate } from '@/ui/Plate'
import { questions, type FacadeData, type FlatData, type Lens } from './lens'
import { Lights, type Pane } from './Lights'
import { flatAt, neighbour, windowBox, type Spot } from './street'

export interface Point {
  spot: Spot
  flat: FlatData
}

/** Dark glass, so that a window with nothing to say recedes and one with something stands out, by day as well. */
const dayGlass = () => '#1a3044'
const nightGlass = () => '#101a3c'

/**
 * Sky, sun or moon and far houses: everything that stays when the towers change. Clouds and stars stand still here. This page
 * is open all day in an office, and only the light in the windows has a reason to move.
 */
export const Backdrop = memo(function Backdrop({ width, height, above, ground, light, minutes, seed, beside }: { width: number; height: number; above: number; ground: number; light: Light; minutes: number; seed: number; /** How much sky is free at the left of a tower that fills the middle. */ beside?: number }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const roomy = beside !== undefined && beside >= 40
  return (
    <svg width={width} height={height} className="absolute inset-0 [&_*]:[animation-play-state:paused]!" aria-hidden>
      <Sky id={`f${id}`} light={light} width={width} height={ground + 4} />
      {light.dark && <Stars width={width} height={ground * 0.8} />}
      {/* Under the words, so that nothing drifts behind them. */}
      <g transform={`translate(0 ${above * 0.72})`}>
        {!roomy && <SkyLight minutes={minutes} width={width} height={(ground - above) * 0.8} light={light} />}
        <Cloud y={above * 0.28} scale={1.2} seconds={190} delay={60} light={light} width={Math.ceil(width / 200) * 200} />
        <Cloud y={above * 0.28 + 44} scale={0.8} seconds={150} delay={20} light={light} width={Math.ceil(width / 200) * 200} />
      </g>
      {roomy && <g transform={`translate(0 ${above})`}><SkyLight minutes={minutes} width={width} height={(ground - above) * 0.8} light={light} between={[18, beside! - 16]} /></g>}
      <FarCity width={width} base={ground} light={light} seed={seed} />
      <rect y={ground - 3} width={width} height={height - ground + 3} fill={light.ground} />
      <rect y={ground - 3} width={width} height={3} fill={light.groundEdge} />
    </svg>
  )
})

/** The buildings themselves. Drawn once: what changes is only the light in their windows. */
const Buildings = memo(function Buildings({ spots, width, height, light, tree, seed, floors }: { spots: readonly Spot[]; width: number; height: number; light: Light; tree: TreeId; seed: number; floors: boolean }) {
  const grounds = [...new Set(spots.map((s) => s.ground))]
  return (
    <svg width={width} height={height} className="absolute inset-0" aria-hidden>
      {grounds.map((g, r) => {
        const row = spots.filter((s) => s.ground === g)
        const tall = row.reduce((a, b) => (b.height > a.height ? b : a))
        const between = row.map((s, i) => s.left - (i ? (s.left - row[i - 1]!.left - row[i - 1]!.width) / 2 : 14))
        const last = row[row.length - 1]!
        return (
          <g key={g}>
            {r > 0 && <rect y={g - 3} width={width} height={3} fill={light.groundEdge} />}
            <g transform={`translate(0 ${g})`}>
              {/* Trees stand behind the towers, so no leaf ever hides a window. */}
              {[...between, last.left + last.width + 14].map((x, i) => (
                <Tree key={i} x={x} kind={tree} size={Math.min(1.15, tall.height / 190) * (0.86 + ((i * 7 + r) % 3) * 0.12)} light={light} seed={seed + i * 3 + r} sway={false} />
              ))}
              {row.map((s) => (
                <g key={s.tower.id} transform={`translate(${s.left} 0) scale(${s.wide} 1)`}>
                  <Tower x={0} floors={s.tower.floors} perFloor={s.tower.perFloor} cell={s.cell} light={light} accent={TREES[tree].bloom} seed={seed + s.index} window={light.dark ? nightGlass : dayGlass} />
                </g>
              ))}
              {floors &&
                Array.from({ length: Math.floor(tall.tower.floors / 3) }, (_, i) => (i + 1) * 3).map((f) => (
                  <text key={f} x={row[0]!.left - 12} y={windowBox(tall, f, 1).y - g + tall.cell * 0.4} textAnchor="end" fontSize={12} fontWeight={600} fill={light.dark ? '#c3cbe0' : '#33485c'} stroke={light.sky[1]} strokeWidth={3.5} strokeLinejoin="round" paintOrder="stroke" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {f}
                  </text>
                ))}
            </g>
          </g>
        )
      })}
    </svg>
  )
})

/**
 * The society itself as the picture of how it is doing. Every tower has its real floors, and a window's light is that flat's
 * answer to the question on the switch. Point at a window, tap it, or walk with the arrow keys: it says which flat and why.
 */
export function Facade({ spots, width, height, light, tree, seed, data, lens, waiting, only, still, floors, onOpen, onNear, link }: { spots: readonly Spot[]; width: number; height: number; light: Light; tree: TreeId; seed: string; data: FacadeData; lens: Lens; waiting: boolean; only: number | null; still?: boolean; floors?: boolean; onOpen: (flat: FlatData) => void; /** Somebody has stopped at this window, and may well open it. */ onNear: (flat: FlatData) => void; link: (flat: FlatData) => string }) {
  const calm = useCalm()
  const box = useRef<HTMLDivElement>(null)
  const id = useId()
  const [at, setAt] = useState<Point | null>(null)
  const [touch, setTouch] = useState(false)
  const n = seedOf(seed)

  const panes = useMemo<Pane[]>(() => {
    const most = Math.max(...spots.map((s) => s.tower.floors))
    return spots.flatMap((s) => s.tower.flats.map((f) => ({ ...windowBox(s, f.floor, f.place), turn: Math.min(1, ((f.floor - 1) / Math.max(1, most - 1)) * 0.86 + (s.index / spots.length) * 0.09 + ((f.place * 5 + f.floor * 3) % 4) * 0.0166) })))
  }, [spots])
  const flats = useMemo(() => new Map(data.towers.flatMap((t) => t.flats).map((f) => [f.id, f])), [data])
  const levels = useMemo(() => (waiting ? null : spots.flatMap((s) => s.tower.flats.map((f) => flats.get(f.id)?.level ?? 0))), [spots, flats, waiting])
  const q = questions[data.lens]
  // The spot remembers the flat as it was when the street was laid out. What it says must be what is true now.
  const now = at && !waiting ? { ...at, flat: flats.get(at.flat.id) ?? at.flat } : null

  const near = at?.flat
  useEffect(() => {
    if (!near) return
    // Not for every window a mouse crosses on its way.
    const timer = setTimeout(() => onNear(near), 90)
    return () => clearTimeout(timer)
  }, [near, onNear])

  const find = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect()
    return flatAt(spots, e.clientX - r.left, e.clientY - r.top)
  }
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    const next = find(e)
    if (touch) setTouch(false)
    if (next?.flat.id !== at?.flat.id) setAt(next)
  }
  const keys = (e: KeyboardEvent) => {
    if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      setTouch(false)
      setAt(neighbour(spots, at, e.key))
    } else if (e.key === 'Enter' && now) onOpen(now.flat)
    else if (e.key === 'Escape' && at) {
      e.stopPropagation()
      setAt(null)
    }
  }
  return (
    <>
    <div
      ref={box}
      // One stop for the keyboard, not three hundred: the arrows walk from window to window inside it.
      role="listbox"
      aria-label={`The building, by ${q.label.toLowerCase()}. Use the arrow keys to go from flat to flat, and Enter to open one.`}
      aria-activedescendant={now ? id : undefined}
      tabIndex={0}
      onKeyDown={keys}
      onPointerMove={move}
      onPointerLeave={(e) => e.pointerType !== 'touch' && setAt(null)}
      onPointerDown={(e) => setTouch(e.pointerType === 'touch')}
      onBlur={() => !touch && setAt(null)}
      onClick={(e) => {
        const next = find(e)
        if (!next) return setAt(null)
        // A finger covers what it points at, so the first tap says which flat it hit and the second one opens it.
        if (touch && next.flat.id !== at?.flat.id) {
          haptic('tap')
          return setAt(next)
        }
        onOpen(next.flat)
      }}
      className={cx('absolute left-0 top-0 rounded-[1.1rem] focus-visible:outline-3 focus-visible:-outline-offset-6', light.dark ? 'focus-visible:outline-white' : 'focus-visible:outline-[#14201a]', now && !touch && 'cursor-pointer')}
      style={{ width, height }}
    >
      <Buildings spots={spots} width={width} height={height} light={light} tree={tree} seed={n} floors={Boolean(floors)} />
      <Lights width={width} height={height} panes={panes} question={lens} levels={levels} colours={q.lights} flash={q.flash} alarm={q.alarm} glow={light.dark} only={only} still={calm || Boolean(still)} />
      {!waiting && data.lens === 'complaints' && spots.flatMap((s) => s.tower.flats.filter((f) => flats.get(f.id)?.level === 4).map((f) => <Alarm key={f.id} box={windowBox(s, f.floor, f.place)} />))}
      {now && <Finger point={now} width={width} touch={touch} to={link(now.flat)} onOpen={() => onOpen(now.flat)} />}
      {now && <span id={id} role="option" aria-selected className="sr-only">{now.flat.label}: {now.flat.reason}</span>}
    </div>
    <span className="sr-only" aria-live="polite">{now && touch && `${now.flat.label}: ${now.flat.reason}`}</span>
    </>
  )
}

/** Something is wrong in this flat at this minute. The one thing on the building that moves by itself. */
const Alarm = ({ box }: { box: { x: number; y: number; w: number; h: number } }) => <span aria-hidden className="pointer-events-none absolute animate-lamp rounded-[3px] bg-[#ec2b36]" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />

/** A ring round the window and what it says. */
function Finger({ point: { spot, flat }, width, touch, to, onOpen }: { point: Point; width: number; touch: boolean; to: string; onOpen: () => void }) {
  const morph = useMorph(to)
  const w = windowBox(spot, flat.floor, flat.place)
  const below = w.y < 92
  // About as wide as its words, which is close enough to keep it inside the picture.
  const half = Math.min(width / 2 - 8, 52 + flat.reason.length * 3.7)
  const middle = Math.min(width - half - 6, Math.max(half + 6, w.x + w.w / 2))
  return (
    <>
      <span className="pointer-events-none absolute rounded-[4px] shadow-[0_0_0_2.5px_#fff,0_0_0_4px_rgb(10_18_40/0.75)]" style={{ left: w.x - 2, top: w.y - 2, width: w.w + 4, height: w.h + 4 }} aria-hidden />
      <span aria-hidden className={cx('pointer-events-none absolute z-10 flex w-max -translate-x-1/2', !below && '-translate-y-full')} style={{ left: middle, top: below ? w.y + w.h + 9 : w.y - 9, maxWidth: width - 12 }}>
        <button type="button" tabIndex={-1} onClick={(e) => { e.stopPropagation(); onOpen() }} className={cx('scheme-dark flex min-h-11 items-center gap-2.5 rounded-xl bg-raised py-2 pl-2.5 pr-3.5 text-left shadow-lift', touch && 'pointer-events-auto active:scale-[0.98]')}>
          <Plate label={flat.label} size="s" style={morph} />
          <span className="t-label leading-snug">{flat.reason}</span>
          {touch && <CaretRight size={16} weight="bold" className="-mr-1 shrink-0 text-ink-2" aria-hidden />}
        </button>
      </span>
    </>
  )
}
