import { AnimatePresence, motion } from 'motion/react'
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { dayPart, istMinutes } from '@shared/time'
import { lights, steady, type Light } from '@/art/light'
import { Cloud, FarCity, Sky, SkyLight, Stars, Tree } from '@/art/parts'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { spring } from '@/motion/tokens'
import { Plate } from '@/ui/Plate'
import { Buildings, C, GAP, Glass, groupCells, groupWidth, panesOf, Roof, shapeOf, Stilts, type Block } from './buildings'
import { labelOf, MOST, type Draft, type TowerDraft } from './draft'
import { Bench, Crane, NameGate, Pegs, Pool, Sapling, Swing } from './siteParts'

const clamp = (n: number | null, most: number) => Math.min(most, Math.max(1, n ?? 1))
/** Scaling from the corner of the whole picture. Motion only takes an SVG origin as `originX` and `originY`. */
const view = { originX: 0, originY: 0, transformBox: 'view-box' } as const

/**
 * The society going up while its form is filled in. Every tower, floor and flat that is typed is built here, to scale, and the
 * tree, the name on the gate and the way of living come with it. When it has been created the crane leaves and the lights come on.
 */
export function Site({ draft: d, stage, onTower, children, className }: { draft: Draft; stage: 'plot' | 'towers' | 'rest' | 'done'; onTower?: (id: number) => void; children?: ReactNode; className?: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const box = useRef<HTMLDivElement>(null)
  const [{ W, H }, setSize] = useState({ W: 0, H: 0 })
  const now = useNow(60_000)
  const light = lights[dayPart(now)]
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => el.clientWidth && setSize({ W: el.clientWidth, H: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const small = H < 320
  const base = H - (small ? 30 : Math.min(156, H * 0.24))
  const blocks = useMemo(() => d.towers.map((t): Block & { id: number } => ({ id: t.id, name: t.name.trim(), floors: clamp(t.floors, MOST.floors), perFloor: clamp(t.perFloor, MOST.perFloor) })), [d.towers])
  const { across, up } = groupCells(blocks)
  // Room above for the crane and the count, and on both sides for the plates.
  const k = Math.max(0.05, Math.min(2.7, small ? (base - 10) / (up * C + 58) : (base - 150) / (up * C), (W - (small ? 40 : 150)) / (across * C)))
  const left = (W - across * C * k) / 2
  const accent = d.tree ? TREES[d.tree].bloom : light.trim
  const total = blocks.reduce((n, b) => n + b.floors * b.perFloor, 0)
  const at = blocks.findIndex((b) => b.id === d.at)
  const active = blocks[at] ?? blocks[0]!
  const offset = blocks.slice(0, Math.max(0, at)).reduce((x, b) => x + shapeOf(b).w + GAP, 0)
  const built = stage !== 'plot'

  return (
    <div ref={box} className={cx('relative overflow-hidden', className)} style={{ background: light.ground }}>
      {W > 0 && (
        <>
          <Land id={id} light={light} minutes={istMinutes(now)} W={W} H={H} base={base} small={small} />
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="absolute inset-0" aria-hidden>
            <Row tree={d.tree} light={light} y={base + 2} size={small ? 0.5 : 0.8} spots={sides(W, left, across * C * k, small)} />
            <motion.g initial={false} animate={{ x: left, y: base, scale: k }} transition={spring.calm} style={view}>
              {!built && <Pegs width={groupWidth(blocks)} light={light} />}
              {stage === 'done' ? (
                <Buildings id="new" towers={blocks} tree={d.tree ?? 'neem'} light={light} lights={{ lit: total * (light.dark ? 0.72 : 0.6) }} names={k > 0.7} wait={0.25} />
              ) : (
                built && <Towers blocks={blocks} at={active.id} light={light} accent={accent} names={k > 0.7} onTower={onTower} />
              )}
              <AnimatePresence>
                {stage === 'towers' && (
                  <motion.g key="crane" initial={{ opacity: 0, x: offset + shapeOf(active).w + 90 }} animate={{ opacity: 1, x: offset + shapeOf(active).w }} exit={{ opacity: 0, x: offset + shapeOf(active).w + 90, transition: { duration: 0.24, ease: 'easeIn' } }} transition={spring.calm}>
                    <Crane top={-shapeOf(active).top} reach={shapeOf(active).w} turn={`${active.id}.${active.floors}`} />
                  </motion.g>
                )}
              </AnimatePresence>
            </motion.g>
            {!small && (
              <>
                <g transform={`translate(${Math.max(64, W * 0.12)} ${H - 26})`}>{d.kind === 'family' ? <Swing key="f" light={light} /> : d.kind === 'senior' ? <Bench key="s" light={light} /> : <Pool key="p" light={light} />}</g>
                <Row tree={d.tree} light={light} y={H - 18} size={1.25} spots={[W * 0.9, W * 0.98]} />
                <NameGate x={W / 2} y={H - 20} width={Math.min(330, W * 0.54)} name={d.name.trim()} place={[d.city.trim(), d.state].filter(Boolean).join(', ')} light={light} />
              </>
            )}
          </svg>
          {/* On a phone a plate would lie on the tower next door. There the form underneath shows the first and the last number. */}
          {stage === 'towers' && !(small && blocks.length > 1) && <Numbers tower={d.towers.find((t) => t.id === active.id)!} block={active} x={left + offset * k} y={base} k={k} W={W} small={small} />}
        </>
      )}
      <div className={cx('relative', light.dark ? 'text-white' : 'text-[#14201a]')}>{children}</div>
    </div>
  )
}

/** Where trees fit beside the towers. */
function sides(W: number, left: number, width: number, small: boolean): number[] {
  const step = small ? 34 : 54
  const out: number[] = []
  for (let x = left - step * 0.6; x > 0; x -= step) out.push(x)
  for (let x = left + width + step * 0.6; x < W; x += step) out.push(x)
  return out.slice(0, 14)
}

/** Trees of the chosen kind, growing where the last kind stood. Saplings while nothing is chosen. */
const Row = memo(function Row({ tree, light, y, size, spots }: { tree: TreeId | null; light: Light; y: number; size: number; spots: number[] }) {
  return (
    <>
      {spots.map((x, i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <motion.g key={tree ?? 'none'} initial={{ scale: tree ? 0.12 : 1 }} animate={{ scale: 1 }} transition={{ ...spring.lively, delay: i * 0.03 }} style={{ originX: 0.5, originY: 1 }}>
            {tree ? <Tree x={0} kind={tree} size={size * (0.86 + steady(i + 2) * 0.28)} light={light} seed={i + 5} sway={false} /> : <Sapling size={size} light={light} />}
          </motion.g>
        </g>
      ))}
    </>
  )
})

const Towers = memo(function Towers({ blocks, at, light, accent, names, onTower }: { blocks: (Block & { id: number })[]; at: number; light: Light; accent: string; names: boolean; onTower?: (id: number) => void }) {
  // The first tower goes up as the page turns to it. After that only what changes moves.
  const [first] = useState(() => blocks.length)
  let left = 0
  return (
    <AnimatePresence>
      {blocks.map((b, i) => {
        const x = left
        left += shapeOf(b).w + GAP
        return (
          <motion.g key={b.id} initial={{ x, y: 40, opacity: 0 }} animate={{ x, y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0, transition: { duration: 0.16, ease: 'easeIn' } }} transition={{ ...spring.calm, delay: first > 1 && i < first ? i * 0.04 : 0 }} onClick={() => onTower?.(b.id)} className={cx(onTower && 'cursor-pointer')}>
            <Rising block={b} live={b.id === at} light={light} accent={accent} name={names ? b.name : undefined} />
          </motion.g>
        )
      })}
    </AnimatePresence>
  )
})

/** One tower, floor on floor. New floors come down from the crane one after another, and the roof rides up on them. */
const Rising = memo(function Rising({ block: b, live, light, accent, name }: { block: Block; live: boolean; light: Light; accent: string; name?: string }) {
  const { row } = shapeOf(b)
  const before = useRef(0)
  const from = before.current
  useEffect(() => {
    before.current = b.floors
  }, [b.floors])
  const slices = useMemo(() => panesByFloor(b), [b.floors, b.perFloor]) // eslint-disable-line react/exhaustive-deps
  const lay = (f: number) => Math.max(0, f - from) * Math.min(0.03, 0.5 / Math.max(1, b.floors - from))
  return (
    <>
      <Stilts perFloor={b.perFloor} light={light} accent={accent} name={name} />
      <AnimatePresence>
        {slices.map((panes, f) => (
          <motion.g key={f} initial={live ? { y: -16, opacity: 0 } : false} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0, transition: { duration: 0.1 } }} transition={{ ...spring.base, delay: lay(f) }}>
            <Slice block={b} f={f} light={light} />
            <Glass panes={panes} light={light} />
          </motion.g>
        ))}
      </AnimatePresence>
      <motion.g initial={{ y: live ? shapeOf({ floors: 0, perFloor: b.perFloor }).top : shapeOf(b).top }} animate={{ y: shapeOf(b).top }} transition={{ ...spring.base, delay: b.floors > from ? Math.max(0, lay(b.floors - 1) - 0.02) : 0 }}>
        <Roof perFloor={b.perFloor} light={light} accent={accent} />
      </motion.g>
      {/* The whole of it can be pointed at, gaps included. */}
      <rect x={-GAP / 2} y={-(b.floors * row + 30)} width={shapeOf(b).w + GAP} height={b.floors * row + 34} fill="transparent" />
    </>
  )
})
const panesByFloor = (b: Block) => {
  const all = panesOf([b], 1)
  return Array.from({ length: b.floors }, (_, f) => all.slice(f * b.perFloor, (f + 1) * b.perFloor))
}
const Slice = memo(function Slice({ block: b, f, light }: { block: Block; f: number; light: Light }) {
  const { w, side, mid, row, stilt } = shapeOf(b)
  const y = -(stilt + (f + 1) * row)
  return (
    <>
      <rect y={y} width={w} height={row + 0.3} fill={light.wall} />
      <rect x={w - side} y={y} width={side} height={row + 0.3} fill={light.wallShade} />
      <rect x={C * 0.45 + mid * C - C * 0.05} y={y} width={C * 0.1} height={row + 0.3} fill={light.trim} opacity={0.55} />
    </>
  )
})

/** The first and last flats of the tower being built, on their plates, so that the numbering needs no explaining. */
function Numbers({ tower: t, block: b, x, y, k, W, small }: { tower: TowerDraft; block: Block; x: number; y: number; k: number; W: number; small: boolean }) {
  const { w, row, stilt } = shapeOf(b)
  const level = (floor: number) => y - (stilt + floor * row - row * 0.48) * k
  const spots = [
    { key: 'low', label: labelOf(t, 1, 1), at: level(1), right: false },
    ...(b.floors > 1 ? [{ key: 'top', label: labelOf(t, b.floors, 1), at: level(b.floors), right: false }] : []),
    ...(b.perFloor > 1 && !small ? [{ key: 'end', label: labelOf(t, 1, b.perFloor), at: level(1), right: true }] : []),
  ]
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {spots.map((s) => {
        const edge = s.right ? x + w * k + 12 : x - 12
        // Near the edge of the picture the plate comes in over the tower rather than being cut off, however long the tower's name.
        const plate = 26 + s.label.length * 7.2
        const px = s.right ? Math.min(edge, W - plate) : Math.max(edge, plate)
        return (
          <motion.div key={s.key} initial={{ x: px, y: s.at, opacity: 0, scale: 0.6 }} animate={{ x: px, y: s.at, opacity: 1, scale: 1 }} transition={spring.calm} className="absolute left-0 top-0">
            <span className={cx('absolute flex -translate-y-1/2 items-center', s.right ? 'left-0' : 'right-0 flex-row-reverse')}>
              <span className="h-[1.5px] w-3 bg-current opacity-70" />
              <Plate label={s.label} size="s" />
            </span>
          </motion.div>
        )
      })}
    </div>
  )
}

const Land = memo(function Land({ id, light, minutes, W, H, base, small }: { id: string; light: Light; minutes: number; W: number; H: number; base: number; small: boolean }) {
  const road = base + (small ? 9 : 34)
  const wide = small ? 11 : 24
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="absolute inset-0" aria-hidden>
      <Sky id={`si${id}`} light={light} width={W} height={base + 2} />
      {light.dark && <Stars width={W} height={base} />}
      {/* In a low picture the words have the left of the sky, and the sun and the moon the right. */}
      <g transform={small ? `translate(${W * 0.5} 0)` : undefined}>
        <SkyLight minutes={minutes} width={small ? W * 0.5 : W} height={base * 0.8} light={light} />
      </g>
      <Cloud y={base * 0.16} scale={small ? 0.8 : 1.3} seconds={170} delay={30} light={light} width={W} />
      <Cloud y={base * 0.34} scale={small ? 0.6 : 1} seconds={140} delay={80} light={light} width={W} />
      <g transform={`translate(0 ${base}) scale(${small ? 1 : 1.7})`}>
        <FarCity width={W / (small ? 1 : 1.7)} base={0} light={light} seed={8} />
      </g>
      <rect y={base - 1} width={W} height={H - base + 1} fill={light.ground} />
      <rect y={base - 1} width={W} height={3} fill={light.groundEdge} />
      <rect y={road} width={W} height={wide} fill={light.road} />
      {/* The drive in from the gate. */}
      {!small && <path d={`M${W / 2 - 70} ${H}L${W / 2 - 34} ${base + 4}h68L${W / 2 + 70} ${H}z`} fill={light.road} />}
      <g fill={light.mark} opacity={0.75}>
        {Array.from({ length: Math.ceil(W / 40) }, (_, i) => (
          <rect key={i} x={i * 40 + 8} y={road + wide / 2 - 1} width={18} height={small ? 1.2 : 2} />
        ))}
      </g>
    </svg>
  )
})
