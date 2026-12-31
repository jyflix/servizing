import { AnimatePresence, motion } from 'motion/react'
import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { TreeId } from '@shared/catalog'
import { dayPart, istMinutes } from '@shared/time'
import { lights as daylight, seedOf, steady, type Light } from '@/art/light'
import { Cloud, FarCity, Sky, SkyLight, Stars, Tree } from '@/art/parts'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { spring } from '@/motion/tokens'
import { Buildings, frame, groupCells, type Block, type Lights } from './buildings'

export interface Portrayed {
  id: string
  name: string
  tree: TreeId
  towers: readonly Block[]
}
/** Where a building was standing when it was called, on the screen. */
export type From = { left: number; top: number; width: number } | null

const GROUND = 34
/** Under this the name is set smaller and has the whole width to itself. */
export const NARROW = 480
/** `calm`, for something as heavy as a building with a whole page to cross. */
const journey = { ...spring.calm, stiffness: 150, damping: 22.5 } as const

/** The name has the upper left of the sky. The building stands beside it where there is room, or below it where there is not, whichever lets it be larger. */
function place(s: Portrayed, width: number, height: number) {
  const { across, up } = groupCells(s.towers)
  const edge = width * 0.05
  const narrow = width < NARROW
  // A long name takes a second line, which leaves less room under it and no less beside it.
  const long = s.name.length * (narrow ? 13.5 : 15.8)
  const most = narrow ? width - 92 : width * 0.62 - 40
  const words = 34 + Math.min(long, most)
  const under = (narrow ? 82 : 106) + (Math.ceil(long / most) - 1) * (narrow ? 25 : 29)
  const free = width - words - edge
  const beside = Math.min(13, (height - GROUND - 18) / up, free / across)
  const below = Math.min(13, (height - GROUND - under) / up, (width * 0.84) / across)
  const cell = Math.max(3, beside, below)
  const w = across * cell
  return { cell, w, words, under, right: beside >= below ? edge + Math.max(0, free - w) / 2 : narrow ? (width - w) / 2 : Math.min(width - w - edge, Math.max(edge, width * 0.62 - w)) }
}

/**
 * One society brought forward. Its building is the very one from the street: it leaves its plot, grows on the way and settles
 * here with the same windows lit, and its own trees come up around it.
 */
export function Stage({ society: s, lights, from, still = false, onLanded, height = 212, children, className }: { society: Portrayed; lights: Lights; from: From; /** It was standing here when we left, so it neither arrives nor lights up again. */ still?: boolean; /** The building stands in its new place, so the street can fill the gap it left. */ onLanded?: () => void; height?: number; children?: ReactNode; className?: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const now = useNow(60_000)
  const light = daylight[dayPart(now)]
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setWidth(el.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const { cell, w, words, under, right } = place(s, width, height)
  // Drawing the new panel is the heavy part. The building waits at its plot until that is on the screen and sets off then, or on
  // a slow phone it would already have arrived by the first picture anybody sees.
  const [off, setOff] = useState<string | null>(still ? s.id : null)
  // Only for the one that was here before. Whoever is called forward next makes the journey as ever.
  const [stood] = useState(still ? s.id : null)
  const rests = stood === s.id && !from
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setOff(s.id))
    })
    return () => cancelAnimationFrame(frame)
  }, [s.id])
  const { up } = groupCells(s.towers)
  return (
    <div ref={box} className={cx('relative', className)} style={{ height }}>
      <div className="absolute inset-0 overflow-hidden rounded-t-card" style={{ background: light.sky[2] }}>{width > 0 && <Ground id={id} light={light} minutes={istMinutes(now)} width={width} height={height} words={words} under={under} />}</div>
      {width > 0 && (
        <>
          <AnimatePresence initial={false}>
            <Traveller key={s.id} from={from} rests={rests} go={off === s.id} onLanded={onLanded} style={{ right, bottom: GROUND - 3, width: w, height: up * cell }}>
              <svg viewBox={frame(s.towers)} className="block size-full overflow-visible">
                <Buildings id={s.id} towers={s.towers} tree={s.tree} light={light} lights={lights} names={cell > 8} wait={rests ? null : 0} />
              </svg>
            </Traveller>
          </AnimatePresence>
          <Grove key={`trees-${s.id}`} rests={rests} go={off === s.id} wait={from ? 0.22 : 0.06} tree={s.tree} light={light} width={width} height={height} left={width - right - w} right={width - right} seed={seedOf(s.id)} />
        </>
      )}
      <div className={cx('relative h-full', light.dark ? 'text-white' : 'text-[#14201a]')}>{children}</div>
    </div>
  )
}

function Traveller({ from, rests, go, onLanded, style, children }: { from: From; rests: boolean; go: boolean; onLanded?: () => void; style: CSSProperties; children: ReactNode }) {
  const probe = useRef<HTMLDivElement>(null)
  const [start, setStart] = useState<{ x: number; y: number; scale: number; opacity: number } | null>(rests ? { x: 0, y: 0, scale: 1, opacity: 1 } : null)
  // Measured before anything is painted: where it is going, against where it was.
  useLayoutEffect(() => {
    if (!probe.current) return
    const to = probe.current.getBoundingClientRect()
    setStart(from ? { x: from.left - to.left, y: from.top - to.top, scale: from.width / to.width, opacity: 1 } : { x: 0, y: 26, scale: 1, opacity: 0 })
  }, []) // eslint-disable-line react/exhaustive-deps
  if (!start) return <div ref={probe} className="invisible absolute" style={style} />
  return (
    <motion.div
      aria-hidden
      initial={start}
      animate={go ? { x: 0, y: 0, scale: 1, opacity: 1 } : start}
      onAnimationComplete={() => go && onLanded?.()}
      exit={{ y: 22, opacity: 0, transition: { duration: 0.13, ease: 'easeIn' } }}
      transition={{ ...(from ? journey : spring.calm), opacity: { duration: 0.12 } }}
      className="pointer-events-none absolute z-10 will-change-transform"
      style={{ ...style, transformOrigin: '0 0' }}
    >
      {children}
    </motion.div>
  )
}

/** Its own trees, in front of the building and along the road. They come up just as it lands. */
const Grove = memo(function Grove({ rests, go, wait, tree, light, width, height, left, right, seed }: { rests: boolean; go: boolean; wait: number; tree: TreeId; light: Light; width: number; height: number; left: number; right: number; seed: number }) {
  const spots: { x: number; size: number }[] = [{ x: left - 24, size: 0.92 }, { x: right + 16, size: 1.02 }]
  for (let x = left - 66, i = 0; x > 8; x -= 44, i++) spots.push({ x: x - steady(seed + i) * 12, size: 0.62 + steady(seed + i * 3) * 0.2 })
  for (let x = right + 60, i = 0; x < width; x += 44, i++) spots.push({ x, size: 0.62 + steady(seed + i * 5) * 0.2 })
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden>
      <g transform={`translate(0 ${height - GROUND + 4})`}>
        {spots.map(({ x, size }, i) => (
          <g key={i} transform={`translate(${x} ${i > 1 ? -2 : 0})`}>
            <motion.g initial={rests ? false : { scale: 0 }} animate={{ scale: go ? 1 : 0 }} transition={{ ...spring.lively, delay: wait + Math.min(i, 6) * 0.035 }} style={{ originX: 0.5, originY: 1 }}>
              <Tree x={0} kind={tree} size={size} light={light} seed={seed + i * 4} sway={i < 2} />
            </motion.g>
          </g>
        ))}
      </g>
    </svg>
  )
})

const Ground = memo(function Ground({ id, light, minutes, width, height, words, under }: { id: string; light: Light; minutes: number; width: number; height: number; /** How far the name reaches, across and down. */ words: number; under: number }) {
  // The sun and the moon keep to the right of the name, or under it where it takes the whole width.
  const beside = width - words > 130
  const from = beside ? Math.max(words, width * 0.6) : width * 0.55
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <Sky id={`sg${id}`} light={light} width={width} height={height} />
      {light.dark && <Stars width={width} height={height * 0.8} />}
      <g transform={`translate(${from} ${beside ? 0 : under - 48})`}>
        <SkyLight minutes={minutes} width={width * 0.96 - from} height={height * 0.8} light={light} />
      </g>
      {/* Lower than the words, so that nothing drifts behind the name. */}
      <Cloud y={92} scale={0.9} seconds={150} delay={30} light={light} width={width} />
      <Cloud y={112} scale={0.6} seconds={120} delay={80} light={light} width={width} />
      <FarCity width={width} base={height - GROUND} light={light} seed={4} />
      <rect y={height - GROUND} width={width} height={GROUND} fill={light.ground} />
      <rect y={height - GROUND} width={width} height={2.5} fill={light.groundEdge} />
      <rect y={height - 22} width={width} height={14} fill={light.road} />
      <g fill={light.mark} opacity={0.75}>
        {Array.from({ length: Math.ceil(width / 30) }, (_, i) => (
          <rect key={i} x={i * 30 + 6} y={height - 15.7} width={13} height={1.4} />
        ))}
      </g>
    </svg>
  )
})
