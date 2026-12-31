import { motionValue, useMotionValueEvent, type MotionValue } from 'motion/react'
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { lights, seedOf } from '@/art/light'
import { FarCity, Sky, Stars, Tower, Tree, towerHeight, towerWidth, windowAt } from '@/art/parts'
import { cx } from '@/lib/cx'

export interface FacadeTower {
  id: string
  name: string
  floors: number
  perFloor: number
  flats: { id: string; floor: number; place: number }[]
}

const CELL = 10
const GAP = 13
const FOOT = 34
/** Always early evening, when people come home and lights go on: that is what this picture is about. */
const light = lights.dusk
const dark = () => false

/**
 * The society's own towers with a window for every flat. A lit window has its bill. As `progress` climbs, the flats in `next` light
 * up one after another, straight on the drawing, so the page around it does not redraw.
 */
export function Facade({ towers, tree, lit, next = NONE, progress, className, children }: { towers: readonly FacadeTower[]; tree: TreeId; lit: ReadonlySet<string>; next?: readonly string[]; progress?: MotionValue<number>; className?: string; children?: ReactNode }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const box = useRef<HTMLDivElement>(null)
  const windows = useRef(new Map<string, SVGGElement>())
  const [aspect, setAspect] = useState(3)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setAspect(el.clientWidth / Math.max(1, el.clientHeight))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const { spots, inner, tall } = useMemo(() => {
    let x = 0
    const placed = towers.map((t) => {
      const spot = { t, x }
      x += towerWidth(t.perFloor, CELL) + GAP
      return spot
    })
    return { spots: placed, inner: x - GAP, tall: Math.max(60, ...towers.map((t) => towerHeight(t.floors, CELL))) }
  }, [towers])
  // Fill the frame whatever its shape: more sky when it is tall, more street when it is wide.
  const height = Math.max(tall + FOOT + 22, (inner + 44) / aspect)
  const width = Math.max(inner + 44, height * aspect)
  // On a wide frame the words sit in the sky at the left, so the towers stand to the right of them.
  const left = width > inner * 1.7 ? width - inner - Math.min(70, width * 0.06) : (width - inner) / 2
  const seed = seedOf(towers[0]?.id ?? 'x')

  // What is lit is written on the windows directly, both here and as `progress` runs.
  const done = useRef(0)
  useEffect(() => {
    done.current = 0
    for (const [flat, el] of windows.current) el.style.opacity = lit.has(flat) ? '1' : '0'
  }, [lit, next, towers])
  const turnOn = (upTo: number) => {
    const n = Math.min(next.length, Math.floor(upTo))
    for (let i = done.current; i < n; i++) {
      const el = windows.current.get(next[i]!)
      if (!el) continue
      el.style.opacity = '1'
      // A tube light catches, drops, and holds.
      el.animate?.([{ opacity: 0 }, { opacity: 0.95, offset: 0.22 }, { opacity: 0.2, offset: 0.4 }, { opacity: 1 }], { duration: 300 })
    }
    for (let i = n; i < done.current; i++) windows.current.get(next[i]!)?.style.setProperty('opacity', '0')
    done.current = n
  }
  useMotionValueEvent(progress ?? STILL, 'change', turnOn)

  return (
    <div ref={box} className={cx('relative overflow-hidden', className)} style={{ background: light.sky[1] }}>
      <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 size-full" preserveAspectRatio="xMidYMax slice" aria-hidden>
        <Street id={id} width={width} height={height} left={left} inner={inner} tree={tree} seed={seed} />
        <g transform={`translate(${left} ${height - FOOT + 2})`}>
          {spots.map(({ t, x }) => (
            <g key={t.id}>
              <Tower x={x} floors={t.floors} perFloor={t.perFloor} cell={CELL} light={light} accent={TREES[tree].bloom} name={t.name.slice(0, 2)} window={dark} />
              {t.flats.map((f) => {
                const at = windowAt(f.floor, f.place, t.perFloor, CELL)
                return (
                  <g
                    key={f.id}
                    ref={(el) => {
                      if (el) windows.current.set(f.id, el)
                      else windows.current.delete(f.id)
                    }}
                    transform={`translate(${x + at.x} ${at.y})`}
                    style={{ opacity: lit.has(f.id) ? 1 : 0 }}
                  >
                    <rect x={-CELL * 0.43} y={-CELL * 0.4} width={CELL * 0.86} height={CELL * 0.8} rx={1.4} fill={light.lit} opacity={0.28} />
                    <rect x={-CELL * 0.31} y={-CELL * 0.274} width={CELL * 0.62} height={CELL * 0.549} fill={light.lit} />
                  </g>
                )
              })}
            </g>
          ))}
        </g>
      </svg>
      {children && <div className="scheme-dark relative">{children}</div>}
    </div>
  )
}
const NONE: readonly string[] = []
/** A value that never moves, for a picture that only stands there. */
const STILL = motionValue(0)

const Street = memo(function Street({ id, width, height, left, inner, tree, seed }: { id: string; width: number; height: number; left: number; inner: number; tree: TreeId; seed: number }) {
  const ground = height - FOOT
  // The words stand here on a wide frame, so nothing grows behind them.
  const clear = left > inner * 0.5 ? width * 0.4 : 0
  const trees = Array.from({ length: Math.ceil(width / 52) }, (_, i) => i * 52 + 14).filter((x) => (x < left - 34 && x > clear) || x > left + inner + 34)
  return (
    <>
      <Sky id={`f${id}`} light={light} width={width} height={height} />
      <Stars width={width} height={height * 0.5} />
      <FarCity width={width} base={ground + 4} light={light} seed={seed} />
      <rect y={ground} width={width} height={FOOT} fill={light.ground} />
      <rect y={ground} width={width} height={2} fill={light.groundEdge} />
      <rect y={ground + 11} width={width} height={13} fill={light.road} />
      <g fill={light.mark} opacity={0.6}>
        {Array.from({ length: Math.ceil(width / 30) }, (_, i) => (
          <rect key={i} x={i * 30 + 6} y={ground + 16.8} width={13} height={1.3} />
        ))}
      </g>
      <g transform={`translate(0 ${ground + 2})`}>
        {trees.map((x, i) => (
          <Tree key={x} x={x} kind={tree} size={0.42 + (i % 3) * 0.07} light={light} seed={seed + i} sway={false} />
        ))}
        <Tree x={left - 15} kind={tree} size={0.66} light={light} seed={seed + 20} />
        <Tree x={left + inner + 14} kind={tree} size={0.74} light={light} seed={seed + 27} />
      </g>
    </>
  )
})
