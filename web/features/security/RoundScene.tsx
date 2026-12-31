import { motion } from 'motion/react'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { dayPart, istMinutes } from '@shared/time'
import { useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { lights, seedOf } from '@/art/light'
import { FarCity, Sky, SkyLight, Stars, Tower, Tree, Walker } from '@/art/parts'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { spring } from '@/motion/tokens'

const H = 212
const GROUND = 176
/** Where the footpath leaves the picture: right above the first lamp of the path under it. */
const DOOR = 46

/**
 * The top of the patrol page: the grounds at this hour, and the guard with a torch where the footpath starts. The painted line
 * is drawn the moment a round begins, and carries on into the list of points below.
 */
export function RoundScene({ started, lit, wide, title, children }: { started: boolean; /** Seconds until the light reaches the gate, once every point is checked. */ lit: number | null; wide: boolean; title: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  // Larger text makes the header taller, and a notch does too. The sky grows, the ground stays where it is.
  const [{ width, more }, setSize] = useState({ width: 390, more: 0 })
  const now = useNow(60_000)
  const society = useSociety()
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const light = lights[dayPart(now)]
  const accent = TREES[society.tree as TreeId].bloom
  const seed = seedOf(society.name)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => el.clientWidth && setSize({ width: el.clientWidth, more: Math.max(0, el.clientHeight - H) })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const way = `M168 ${GROUND + 8}H${DOOR + 14}Q${DOOR} ${GROUND + 8} ${DOOR} ${GROUND + 22}V${H + 2}`

  return (
    <header ref={box} className={cx('relative overflow-hidden', wide ? 'rounded-card' : 'min-[720px]:rounded-b-card')} style={{ height: `calc(${H / 16}rem + var(--safe-top))` }}>
      <svg width={width} height={H + more} viewBox={`0 ${-more} ${width} ${H + more}`} className="absolute inset-x-0 bottom-0" aria-hidden>
        <g transform={`translate(0 ${-more})`}>
          <Sky id={`r${id}`} light={light} width={width} height={GROUND + 4 + more} />
          {light.dark && <Stars width={width} height={GROUND + more} />}
        </g>
        <g transform={`translate(${width * 0.5} 44)`}>
          <SkyLight minutes={istMinutes(now)} width={width * 0.34} height={GROUND * 0.7} light={light} />
        </g>
        <FarCity width={width} base={GROUND} light={light} seed={seed} />
        <rect y={GROUND - 3} width={width} height={H - GROUND + 3} fill={light.ground} />
        <rect y={GROUND - 3} width={width} height={2.5} fill={light.groundEdge} />
        <g transform={`translate(0 ${GROUND})`}>
          <Tower x={width - 62} floors={9} perFloor={3} cell={11} light={light} accent={accent} seed={seed} />
          <Tower x={width - 118} floors={7} perFloor={3} cell={11} light={light} accent={accent} seed={seed + 4} />
          <Tree x={width - 128} kind={society.tree as TreeId} size={0.62} light={light} seed={seed} sway={false} />
          <Tree x={width - 66} kind={society.tree as TreeId} size={0.5} light={light} seed={seed + 2} sway={false} />
        </g>
        <path d={way} fill="none" stroke="var(--slab)" strokeWidth={22} strokeLinecap="round" />
        <path d={way} fill="none" stroke="var(--slab-2)" strokeWidth={3.5} strokeDasharray="0.1 10" strokeLinecap="round" />
        {lit !== null && <motion.path d={way} fill="none" stroke="var(--bay)" strokeWidth={22} strokeLinecap="round" initial={{ opacity: 0 }} animate={{ opacity: 0.34 }} transition={{ ...spring.calm, delay: lit }} />}
        <motion.path d={way} fill="none" stroke="var(--bay)" strokeWidth={5} strokeLinecap="round" initial={false} animate={{ pathLength: started ? 1 : 0, opacity: started ? 1 : 0 }} transition={spring.calm} />
        {/* the torch shows the way */}
        <g transform={`translate(184 ${GROUND + 10})`}>
          {light.dark && (
            <>
              <linearGradient id={`t${id}`} x1="1" x2="0">
                <stop offset="0" stopColor="#ffe9a6" stopOpacity={0.75} />
                <stop offset="1" stopColor="#ffe9a6" stopOpacity={0} />
              </linearGradient>
              <path d="M-9-19L-104 9V-24z" fill={`url(#t${id})`} />
            </>
          )}
          <g transform="scale(-1.12 1.12)">
            <Walker shirt="#33415c" trouser="#26304a" vest />
            <rect x={6} y={-19} width={6.5} height={2.8} rx={1} fill="#20252c" />
          </g>
        </g>
      </svg>
      {light.dark && <div className="absolute inset-0 bg-gradient-to-r from-[rgb(8_14_34/0.5)] to-transparent to-75%" aria-hidden />}
      <div className={cx('relative px-5 pt-[calc(0.75rem+var(--safe-top))]', light.dark ? 'text-white' : 'text-[#14201a]')}>
        <div className={cx('flex min-h-11 items-center justify-between', light.dark ? '[&_button:first-of-type]:text-white [&_button:first-of-type:hover]:bg-white/15' : '[&_button:first-of-type]:text-[#14201a]')}>
          <h1 className="t-heading">{title}</h1>
          <div className="flex items-center gap-1.5"><TopActions /></div>
        </div>
        <div className="mt-1">{children}</div>
      </div>
    </header>
  )
}
