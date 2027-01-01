import { MapPin } from '@phosphor-icons/react'
import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { dayPart, HOUR } from '@shared/time'
import { lights, onSky, seedOf, steady, type Light } from '@/art/light'
import { Sky, Stars } from '@/art/parts'
import { cx } from '@/lib/cx'
import { useCalm } from '@/lib/hooks'
import { spring } from '@/motion/tokens'

/** `none` is a day without a shift: only the place, and no path to follow. */
export type Phase = 'none' | 'before' | 'on' | 'after'

/** Heights in pixels, measured up from the bottom edge. */
const GROUND = 46
const LIFT = 42
/** Half above the horizon: about to come up, or just gone down. */
const LOW = 0.62
/** Slower than anything else in the app and without a bounce: it happens twice a day, and the sun does not turn back. */
const climb = { type: 'spring', stiffness: 26, damping: 9.6 } as const

/**
 * The shift as the path of the sun, or of the moon at night, from its first hour to its last. Without colour nobody is on
 * duty. Starting brings the sun up on its path and lights the sky; ending takes both away again.
 */
export function DutySky({ phase, from, to, now, place, seed, ends, top, children, className }: { phase: Phase; from: number; to: number; now: number; place: string; seed: string; ends: [string, string]; top?: ReactNode; children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 390, h: 312 })
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const calm = useCalm()
  const part = dayPart(now)
  const light = lights[part]
  const lit = phase === 'on'
  const path = phase !== 'none'
  // What will come up when duty starts: the moon after dark, else the sun.
  const dawn = dayPart(Math.max(now, from)) === 'night' ? 'var(--enamel-text)' : 'var(--bay)'
  const gone = Math.min(1, Math.max(0, (now - from) / (to - from)))
  const target = phase === 'on' ? gone : phase === 'after' ? 1 + LOW : -LOW
  const p = useMotionValue(target)
  const { w, h } = size

  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => el.clientWidth && setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // The tick of the clock moves it a hair; starting and ending send it on its way.
  const was = useRef(phase)
  useEffect(() => {
    if (was.current === phase || calm) return void p.set(target)
    was.current = phase
    const run = animate(p, target, climb)
    return () => run.stop()
  }, [target, phase, calm, p])

  const cx0 = w / 2
  const horizon = h - GROUND
  const cy = horizon - LIFT
  const rx = Math.min(w / 2 - 38, 330)
  const ry = Math.max(70, Math.min(cy - 92, 170))
  const x = useTransform(p, (v) => cx0 - rx * Math.cos(Math.PI * Math.min(1, Math.max(0, v))))
  const y = useTransform(p, (v) => (v < 0 ? cy - (v / LOW) * LIFT : v > 1 ? cy + ((v - 1) / LOW) * LIFT : cy - ry * Math.sin(Math.PI * v)))
  const drawn = useTransform(p, (v) => Math.min(1, Math.max(0, v)))
  const shown = useTransform(drawn, [0, 0.004], [0, 0.85])
  const arc = `M${cx0 - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx0 + rx} ${cy}`
  const hours = Math.round((to - from) / HOUR)
  const roofs = useMemo(() => skyline(w, horizon, seedOf(seed), [cx0 - rx, cx0 + rx]), [w, horizon, seed, cx0, rx])
  const ink = lit ? (light.dark ? '#fff' : '#14201a') : 'var(--ink)'
  const fade = { initial: false, animate: { opacity: lit ? 1 : 0 }, transition: climb } as const

  return (
    <div ref={box} className={cx('relative isolate overflow-hidden bg-slab transition-[color] duration-500', lit && onSky(light), className)} style={{ color: ink }}>
      <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 size-full" aria-hidden>
        <motion.g {...fade}>
          <Sky id={`d${id}`} light={light} width={w} height={horizon + 2} />
          {light.dark && <Stars width={w} height={horizon} />}
        </motion.g>
        {/* First light, where the sun is about to come up. */}
        <motion.g initial={false} animate={{ opacity: phase === 'before' ? 1 : 0 }} transition={climb}>
          <radialGradient id={`f${id}`}><stop offset="0" stopColor={dawn} stopOpacity="0.38" /><stop offset="1" stopColor={dawn} stopOpacity="0" /></radialGradient>
          <circle cx={cx0 - rx} cy={horizon} r={86} fill={`url(#f${id})`} />
        </motion.g>
        <motion.g style={{ x, y }}>
          {phase === 'on' && !calm && <motion.circle key="burst" r={15} fill="none" stroke={light.dark ? '#fff' : '#fff6d8'} strokeWidth={3} initial={{ scale: 1, opacity: was.current === 'on' ? 0 : 0.9 }} animate={{ scale: 4.6, opacity: 0 }} transition={{ ...spring.barrier, delay: 0.55 }} />}
          {path && <circle r={15} fill={phase === 'before' ? dawn : 'var(--ink-3)'} opacity={phase === 'before' ? 0.8 : 0.4} />}
          <motion.g {...fade}>{part === 'night' ? <MoonFace /> : <SunFace light={light} />}</motion.g>
        </motion.g>
        <path d={roofs.shape} fill="var(--slab-2)" />
        <rect y={horizon} width={w} height={GROUND} fill="var(--slab-2)" />
        <motion.g {...fade}>
          <path d={roofs.shape} fill={light.mid} />
          {light.dark && roofs.windows.map(([wx, wy], i) => <rect key={i} x={wx} y={wy} width={3} height={3.4} fill={light.lit} opacity={0.85} />)}
          <rect y={horizon} width={w} height={GROUND} fill={light.ground} />
          <rect y={horizon} width={w} height={2.5} fill={light.groundEdge} />
        </motion.g>
        {path && <g stroke="currentColor" fill="currentColor">
          <path d={arc} fill="none" strokeWidth={1.5} opacity={0.28} />
          {Array.from({ length: hours + 1 }, (_, i) => {
            const a = (Math.PI * i) / hours
            return <circle key={i} cx={cx0 - rx * Math.cos(a)} cy={cy - ry * Math.sin(a)} r={i === 0 || i === hours ? 3.6 : 2.4} stroke="none" opacity={0.75} />
          })}
          <motion.path d={arc} fill="none" strokeWidth={3} strokeLinecap="round" style={{ pathLength: drawn, opacity: shown }} />
        </g>}
        {/* Drawn again above its own path, so the line never crosses its face. */}
        {phase === 'on' && <motion.g style={{ x, y }}>{part === 'night' ? <MoonFace /> : <SunFace light={light} />}</motion.g>}
      </svg>
      {top}
      <div className="absolute inset-x-0 flex flex-col items-center justify-end px-16 text-center" style={{ bottom: GROUND + LIFT + 2, height: ry * 0.8 }}>{children}</div>
      <div className={cx('absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 px-4 t-label font-[660]', lit && !light.dark && 'text-[#14201a]')} style={{ height: GROUND }}>
        <span className="t-num">{ends[0]}</span>
        {place && <span className="flex min-w-0 items-center gap-1.5"><MapPin size={17} weight="fill" className="shrink-0" aria-hidden /><span className="truncate">{place}</span></span>}
        <span className="t-num">{ends[1]}</span>
      </div>
    </div>
  )
}

const SunFace = ({ light }: { light: Light }) => (
  <>
    <circle r={27} fill={light.dark ? '#ffd0a0' : '#fff6d8'} opacity={0.42} />
    <circle r={15} fill={light.dark ? '#ffbf7a' : '#ffcd4d'} />
  </>
)
const MoonFace = () => (
  <>
    <circle r={26} fill="#f2ecd4" opacity={0.14} />
    <circle r={14.5} fill="#f2ecd4" />
    <g fill="#d9d0b0">
      <circle cx={-4.5} cy={-3} r={2.8} />
      <circle cx={4} cy={4.6} r={3.6} />
      <circle cx={5.4} cy={-5.4} r={1.8} />
    </g>
  </>
)

/** Rooftops with their water tanks, low enough to leave the sun's path clear and open where it comes up and goes down. */
function skyline(width: number, base: number, seed: number, gaps: number[]): { shape: string; windows: [number, number][] } {
  let shape = `M0 ${base}`
  const windows: [number, number][] = []
  for (let x = 0, i = 0; x < width; i++) {
    const w = 20 + steady(seed + i * 2.1) * 26
    const open = gaps.some((g) => Math.abs(x + w / 2 - g) < w / 2 + 17)
    const top = base - (open ? 2 : 13 + steady(seed + i * 5.3) * 24)
    shape += `L${x} ${top}`
    if (!open && steady(seed + i * 9.7) > 0.4) {
      const t = x + w * 0.24
      shape += `H${t}V${top - 5}h7v5`
    }
    shape += `H${x + w}`
    if (!open) for (let k = 0; k < 3; k++) if (steady(seed + i * 3.3 + k * 7.9) > 0.45) windows.push([x + 4 + k * 7, top + 5 + steady(seed + i + k) * 7])
    x += w
  }
  return { shape: `${shape}L${width} ${base}z`, windows }
}
