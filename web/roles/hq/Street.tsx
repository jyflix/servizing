import { CaretLeft, CaretRight, Check } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import type { TreeId } from '@shared/catalog'
import { dayPart, istMinutes } from '@shared/time'
import { lights, onSky, seedOf, steady, type Light } from '@/art/light'
import { Cloud, FarCity, Sky, SkyLight, Stars, Tree } from '@/art/parts'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useNow } from '@/lib/hooks'
import { spring } from '@/motion/tokens'
import { IconButton } from '@/ui/Button'
import { Lamp, type Tone } from '@/ui/Lamp'
import { Buildings, frame, groupCells, type Block, type Lights } from './buildings'

export interface Plot {
  id: string
  name: string
  city: string
  tree: TreeId
  towers: readonly Block[]
  lights: Lights
  figure: string
  tone: Tone | null
}

/** How tall the words above the street are. They grow with larger text and longer names, and the roofs have to make room for them. */
export function useTall<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [tall, setTall] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setTall(el.offsetHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, tall] as const
}

const ROAD = 20
/** Room for a name on two lines, and for `209 homes` with its tick. */
const NAME = 100
const SMALLEST = 4

/** How large a window can be so that the whole street fits, and where each society then stands. `letter` is 1, or more where letters are larger. */
function layOut(plots: readonly Plot[], width: number, sky: number, headroom: number, letter: number) {
  const cells = plots.map((p) => groupCells(p.towers))
  const tallest = Math.max(1, ...cells.map((c) => c.up))
  const plot = (across: number, cell: number) => Math.max(across * cell + cell * 5, NAME * letter)
  const need = (cell: number) => cells.reduce((w, c) => w + plot(c.across, cell) + 4, 12)
  const most = Math.min(13, (sky - headroom) / tallest)
  let cell = most
  if (need(cell) > width) {
    let [lo, hi] = [SMALLEST, cell]
    // Too many for one screen: keep them readable and let the street run on sideways.
    if (need(lo) > width) cell = Math.min(most, width < 700 ? 5.6 : 4.7)
    else {
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2
        if (need(mid) > width) hi = mid
        else lo = mid
      }
      cell = lo
    }
  }
  // Names are set on one line where all of them fit, and on two where they do not.
  const lines = plots.some((p, i) => p.name.length * 5.5 * letter + 8 > plot(cells[i]!.across, cell)) ? 2 : 1
  const total = Math.max(width, need(cell))
  const gap = (total - cells.reduce((w, c) => w + plot(c.across, cell), 0)) / (plots.length + 1)
  let x = gap
  const places = cells.map((c) => {
    const w = plot(c.across, cell)
    const at = { x, width: w, building: c.across * cell, height: c.up * cell }
    x += w + gap
    return at
  })
  return { cell, total, gap, places, foot: Math.round((lines === 2 ? 76 : 61) * letter) }
}

/**
 * Every society on one road, to one scale, with its own towers and its own trees. The lit windows carry whatever is being
 * looked at. It keeps the whole street on a desk's screen and runs on sideways on a phone.
 */
export function Street({ plots, picked, onPick, onOver, over, away, focus, many, still = false, label, headroom = 26, children, className }: { plots: readonly Plot[]; picked: readonly string[]; onPick: (id: string) => void; onOver?: (id: string | null) => void; over?: string | null; /** The one whose building has just left for the panel below. */ away?: string | null; /** Brought into view when nobody is picked. */ focus?: string; many?: boolean; /** Somebody has only been away for a moment: everything stands as they left it, with its lights on. */ still?: boolean; label: string; /** Sky kept clear above the tallest tower, for a title. */ headroom?: number; children?: ReactNode; className?: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const frameRef = useRef<HTMLDivElement>(null)
  const road = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [letter, setLetter] = useState(1)
  const now = useNow(60_000)
  const light = lights[dayPart(now)]
  useLayoutEffect(() => {
    const el = frameRef.current!
    const measure = () => {
      setWidth(el.clientWidth)
      setLetter(parseFloat(getComputedStyle(document.documentElement).fontSize) / 16)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const sky = headroom + (width > 1300 ? 190 : 152)
  const shape = plots.map((p) => `${p.id}${p.towers.map((t) => `${t.floors}x${t.perFloor}`).join()}`).join()
  const plan = useMemo(() => layOut(plots, width, sky, headroom, letter), [shape, width, sky, headroom, letter]) // eslint-disable-line react/exhaustive-deps

  // A society chosen somewhere else on the page is brought into view. Whoever comes back finds the street already there.
  const first = picked[0] ?? focus
  const settled = useRef(!still)
  useLayoutEffect(() => {
    if (many || !first || !width || plan.total <= width) return
    const i = plots.findIndex((p) => p.id === first)
    const at = plan.places[i]
    if (at) road.current?.scrollTo({ left: at.x + at.width / 2 - width / 2, behavior: settled.current ? 'smooth' : 'instant' })
    settled.current = true
  }, [first, many, width, plan]) // eslint-disable-line react/exhaustive-deps

  const walk = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null
    const next = to === null ? null : road.current?.querySelectorAll<HTMLButtonElement>('[data-plot]')[to]
    if (!next) return
    e.preventDefault()
    next.focus()
  }

  return (
    <div ref={frameRef} className={cx('relative overflow-hidden', onSky(light), className)} style={{ height: sky + ROAD + plan.foot, background: light.ground }}>
      {width > 0 && (
        <div ref={road} className="scroll-x absolute inset-0 overflow-y-hidden overscroll-x-contain">
          <div className="relative h-full overflow-clip" style={{ width: plan.total }}>
            <Backdrop id={id} light={light} minutes={istMinutes(now)} width={plan.total} sky={sky} height={sky + ROAD + plan.foot} clear={headroom} />
            <Verge gap={plan.gap} places={plan.places} light={light} sky={sky} total={plan.total} />
            <div role="group" aria-label={label} className="isolate">
              {plots.map((p, i) => {
                const at = plan.places[i]!
                const on = picked.includes(p.id)
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-plot={p.id}
                    role={many ? 'checkbox' : undefined}
                    aria-checked={many ? on : undefined}
                    aria-pressed={many ? undefined : on}
                    aria-label={`${p.name}, ${p.city}: ${p.figure}`}
                    title={`${p.name}, ${p.city}`}
                    onClick={() => {
                      haptic('tap')
                      onPick(p.id)
                    }}
                    onKeyDown={(e) => walk(e, i)}
                    onPointerEnter={() => onOver?.(p.id)}
                    onPointerLeave={() => onOver?.(null)}
                    onFocus={() => onOver?.(p.id)}
                    onBlur={() => onOver?.(null)}
                    className="absolute inset-y-0 block touch-manipulation text-left outline-offset-[-4px]"
                    style={{ left: at.x, width: at.width }}
                  >
                    {/* The ground lights up under the one being pointed at. */}
                    <span className={cx('absolute inset-x-[-8%] rounded-[50%] transition-opacity duration-150', over === p.id || (on && !many) ? 'opacity-100' : 'opacity-0')} style={{ top: sky - 9, height: 26, background: `radial-gradient(closest-side, ${light.dark ? 'rgb(255 214 120 / 0.55)' : 'rgb(255 255 255 / 0.8)'}, transparent)` }} />
                    <Standing plot={p} at={at} sky={sky} cell={plan.cell} light={light} order={i} away={away === p.id} still={still} />
                    <span className={cx('absolute inset-x-0 flex flex-col items-center px-1 pb-2 pt-2 text-center', on ? (many ? 'text-white' : 'text-ink') : light.dark ? 'text-white' : 'text-[#14201a]')} style={{ top: sky + ROAD }}>
                      {on && <motion.span layoutId={many ? undefined : `on-${id}`} initial={many ? { opacity: 0, scale: 0.9 } : false} animate={{ opacity: 1, scale: 1 }} transition={spring.lively} className={cx('absolute inset-0 rounded-xl', many ? 'bg-enamel enamelled' : 'bg-card shadow-lift')} />}
                      {/* Above the plate, also while it slides past on its way to somebody else. */}
                      <span className="relative z-[1] flex max-w-full items-center gap-1.5 text-[0.9375rem] font-[760] leading-tight t-num">
                        {many ? on && <Check size={15} weight="bold" aria-hidden className="shrink-0" /> : p.tone && <Lamp tone={p.tone} size={9} />}
                        <span className="truncate [font-stretch:92%]">{p.figure}</span>
                      </span>
                      <span className="relative z-[1] mt-0.5 line-clamp-2 max-w-full text-balance t-small font-[600] leading-[1.18] [font-stretch:90%]">{p.name}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
      {width >= 700 && plan.total > width + 4 && <Along road={road} top={sky - 60} />}
      {children}
    </div>
  )
}

/** A mouse cannot swipe: two arrows to walk along a street that is longer than the screen. */
function Along({ road, top }: { road: RefObject<HTMLDivElement | null>; top: number }) {
  const [at, setAt] = useState<'start' | 'middle' | 'end'>('start')
  useEffect(() => {
    const el = road.current
    if (!el) return
    const look = () => setAt(el.scrollLeft < 8 ? 'start' : el.scrollLeft + el.clientWidth > el.scrollWidth - 8 ? 'end' : 'middle')
    look()
    el.addEventListener('scroll', look, { passive: true })
    return () => el.removeEventListener('scroll', look)
  }, [road])
  const go = (by: 1 | -1) => road.current?.scrollBy({ left: by * road.current.clientWidth * 0.6, behavior: 'smooth' })
  return (
    <>
      {at !== 'start' && <IconButton icon={CaretLeft} label="Along the street, left" tone="card" onClick={() => go(-1)} className="!absolute left-3 z-[1]" style={{ top, width: 44, height: 44 }} />}
      {at !== 'end' && <IconButton icon={CaretRight} label="Along the street, right" tone="card" onClick={() => go(1)} className="!absolute right-3 z-[1]" style={{ top, width: 44, height: 44 }} />}
    </>
  )
}

/** One society on its plot: the towers come up out of the ground, then their lights come on. */
const Standing = memo(function Standing({ plot: p, at, sky, cell, light, order, away, still }: { plot: Plot; at: { width: number; building: number; height: number }; sky: number; cell: number; light: Light; order: number; away: boolean; still: boolean }) {
  const seed = seedOf(p.id + p.name)
  const tree = cell / 13.5
  const side = (at.width - at.building) / 2
  return (
    <motion.span aria-hidden initial={still ? false : { y: 26, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring.calm, delay: order * 0.035 }} className="pointer-events-none absolute inset-x-0 top-0 block" style={{ height: sky }}>
      <motion.span initial={false} animate={away ? { opacity: 0, y: 12 } : { opacity: 1, y: 0 }} transition={away ? { duration: 0 } : spring.calm} className="absolute bottom-0 block" style={{ left: side, width: at.building, height: at.height }}>
        <svg data-building={p.id} viewBox={frame(p.towers)} className="block size-full overflow-visible">
          <Buildings id={p.id} towers={p.towers} tree={p.tree} light={light} lights={p.lights} wait={still ? null : 0.12 + order * 0.035} />
        </svg>
      </motion.span>
      <svg className="absolute bottom-0 left-0 overflow-visible" width={at.width} height={1} viewBox={`0 0 ${at.width} 1`}>
        <Tree x={side - 17 * tree} kind={p.tree} size={tree * 1.05} light={light} seed={seed} sway={false} />
        <Tree x={at.width - side + 15 * tree} kind={p.tree} size={tree * 0.88} light={light} seed={seed + 3} sway={false} />
      </svg>
    </motion.span>
  )
})

const Backdrop = memo(function Backdrop({ id, light, minutes, width, sky, height: h, clear }: { id: string; light: Light; minutes: number; width: number; sky: number; height: number; clear: number }) {
  return (
    <svg width={width} height={h} viewBox={`0 0 ${width} ${h}`} className="absolute inset-0" aria-hidden>
      <Sky id={`st${id}`} light={light} width={width} height={sky + 2} />
      {light.dark && <Stars width={width} height={sky} />}
      {/* Below the title, behind the roofs. */}
      <g transform={`translate(0 ${clear + 6})`}>
        <SkyLight minutes={minutes} width={width} height={sky - clear} light={light} />
        <Cloud y={4} seconds={170} delay={20} light={light} width={width} />
        <Cloud y={30} scale={0.7} seconds={140} delay={90} light={light} width={width} />
      </g>
      <g opacity={0.8}>
        <FarCity width={width} base={sky} light={light} seed={11} />
      </g>
      <rect y={sky - 1} width={width} height={h - sky + 1} fill={light.ground} />
      <rect y={sky - 1} width={width} height={2.5} fill={light.groundEdge} />
      <rect y={sky + 5} width={width} height={11} fill={light.road} />
      <g fill={light.mark} opacity={0.7}>
        {Array.from({ length: Math.ceil(width / 28) }, (_, i) => (
          <rect key={i} x={i * 28 + 6} y={sky + 10} width={12} height={1.2} />
        ))}
      </g>
    </svg>
  )
})

/** Neem trees along the road where nothing has been built yet, so a street of one still looks like a street. */
const Verge = memo(function Verge({ gap, places, light, sky, total }: { gap: number; places: { x: number; width: number }[]; light: Light; sky: number; total: number }) {
  if (gap < 74) return null
  const spots: number[] = []
  const starts = [0, ...places.map((p) => p.x + p.width)]
  for (const [i, from] of starts.entries()) {
    const to = places[i]?.x ?? total
    for (let x = from + 34; x < to - 30; x += 52) spots.push(x + steady(x) * 14)
  }
  return (
    <svg width={total} height={sky} viewBox={`0 0 ${total} ${sky}`} className="absolute left-0 top-0 overflow-visible" aria-hidden>
      <g transform={`translate(0 ${sky})`}>
        {spots.map((x, i) => (
          <Tree key={i} x={x} kind="neem" size={0.5 + steady(i + 4) * 0.22} light={light} seed={i + 2} sway={false} />
        ))}
      </g>
    </svg>
  )
})
