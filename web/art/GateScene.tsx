import { AnimatePresence, motion } from 'motion/react'
import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { dayPart, istMinutes, present } from '@shared/time'
import type { VisitKind } from '@shared/visits'
import { spring } from '@/motion/tokens'
import { lights, shade } from './light'
import { FarCity, Sky, SkyLight, Stars, Stripes } from './parts'

/** `kept` is a delivery the flat wants left with the guard: the arm stays down, the rider goes, and the parcel stays. */
export type GateState = 'waiting' | 'allowed' | 'refused' | 'kept' | 'quiet'

const W = 390
const H = 330
const GROUND = 262

/** How much of the picture is seen between the two posts, and how much with half of each post. */
const BETWEEN = 250
const WITH_POSTS = 288
/** On a tall phone the sides are cut off. Where the cut would leave a thin strip of post at both edges, this comes a step closer. */
function useStepCloser(ref: RefObject<SVGSVGElement | null>): number {
  const [k, setK] = useState(1)
  useLayoutEffect(() => {
    const look = () => {
      const { width, height } = ref.current!.getBoundingClientRect()
      const seen = height ? (width / height) * H : W
      setK(seen > BETWEEN && seen < WITH_POSTS ? seen / BETWEEN : 1)
    }
    look()
    const watch = new ResizeObserver(look)
    watch.observe(ref.current!)
    return () => watch.disconnect()
  }, [ref])
  return k
}

/** Back the way they came. Whoever leaves a parcel hands it over first. */
const leaves = { gone: (state: GateState) => ({ opacity: 0, scale: 0.5, y: -36, transition: { duration: 0.7, ease: 'easeIn' as const, delay: state === 'kept' ? 0.45 : 0 } }) }

/**
 * The gate, seen from inside. The arm across the front is the answer: it lifts when someone is let in and stays down when not.
 */
export function GateScene({ kind, state, at = present(), className, company }: { kind: VisitKind; state: GateState; at?: number; className?: string; company?: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const box = useRef<SVGSVGElement>(null)
  const closer = useStepCloser(box)
  const light = lights[dayPart(at)]
  const lamp = { waiting: '#ffc430', allowed: '#4be08a', refused: '#ff5a43', kept: '#ffc430', quiet: '#ff5a43' }[state]
  const pillar = (x: number) => (
    <g transform={`translate(${x} 0)`}>
      <rect x={-19} y={GROUND - 148} width={38} height={148} fill={light.wall} />
      <rect x={7} y={GROUND - 148} width={12} height={148} fill={light.wallShade} />
      <rect x={-24} y={GROUND - 158} width={48} height={12} fill="#1d3ba8" />
      <rect x={-19} y={GROUND - 26} width={38} height={26} fill={shade('#1d3ba8', 0.15)} />
      <circle cx={0} cy={GROUND - 169} r={9} fill={light.dark ? light.lit : '#fdfdf6'} />
      {light.dark && <circle cx={0} cy={GROUND - 169} r={22} fill={light.lit} opacity={0.22} />}
    </g>
  )
  return (
    <svg ref={box} viewBox={`0 0 ${W} ${H}`} className={className} aria-hidden preserveAspectRatio="xMidYMax slice">
      <g transform={closer === 1 ? undefined : `translate(${W / 2} ${H}) scale(${closer}) translate(${-W / 2} ${-H})`}>
        <Sky id={`g${id}`} light={light} width={W} height={GROUND + 4} />
        {light.dark && <Stars width={W} height={GROUND} />}
        {/* A phone cuts off the sides, and has a button in the left corner and the countdown in the right one. */}
        <SkyLight minutes={istMinutes(at)} width={W} height={GROUND} light={light} between={[132, 228]} />
        <FarCity width={W} base={GROUND} light={light} seed={5} />
        {/* the road runs away from us */}
        <rect y={GROUND - 2} width={W} height={H - GROUND + 2} fill={light.ground} />
        <path d={`M150 ${GROUND - 2}h90L352 ${H}H38z`} fill={light.road} />
        <path d={`M193 ${GROUND}h4l3 22h-10zM189 ${GROUND + 32}h12l5 36h-22z`} fill={light.mark} opacity={0.8} />
        {pillar(46)}
        {pillar(344)}

        <AnimatePresence custom={state}>
          {state !== 'refused' && state !== 'kept' && (
            <motion.g
              key="visitor"
              initial={{ opacity: 0, scale: 0.55, y: -34 }}
              animate={state === 'allowed' ? { opacity: [1, 1, 0], scale: 1.42, y: 76 } : { opacity: 1, scale: 1, y: 0 }}
              exit="gone"
              variants={leaves}
              transition={state === 'allowed' ? { duration: 1.25, delay: 0.42, ease: [0.4, 0, 0.7, 0.4], times: [0, 0.72, 1] } : { type: 'spring', stiffness: 70, damping: 15 }}
              style={{ originX: 0.5, originY: 1 }}
            >
              <g transform={`translate(${W / 2} ${GROUND + 22})`}>
                <Front kind={kind} company={company} idle={state === 'waiting' || state === 'quiet'} />
              </g>
            </motion.g>
          )}
        </AnimatePresence>

        {/* the barrier */}
        <rect x={40} y={GROUND - 24} width={26} height={66} rx={4} fill="#f5b51b" />
        <rect x={57} y={GROUND - 24} width={9} height={66} rx={4} fill="#cf9410" />
        <motion.g initial={false} animate={{ rotate: state === 'allowed' ? -76 : 0, x: state === 'refused' ? [0, -5, 5, -3, 2, 0] : 0 }} transition={state === 'refused' ? { duration: 0.4 } : spring.barrier} style={{ originX: 0.026, originY: 0.5 }}>
          <Stripes x={46} y={GROUND - 17} width={306} height={18} id={`arm${id}`} />
          <circle cx={344} cy={GROUND - 8} r={4.5} fill={lamp} />
        </motion.g>
        <circle cx={53} cy={GROUND - 34} r={9} fill="#20252c" />
        <motion.circle cx={53} cy={GROUND - 34} r={6.4} initial={false} animate={{ fill: lamp }} transition={spring.quick} />
        {state === 'waiting' && <circle cx={53} cy={GROUND - 34} r={6.4} fill={lamp} className="animate-ripple" style={{ transformOrigin: `53px ${GROUND - 34}px`, transformBox: 'view-box' }} />}
        <rect x={324} y={GROUND - 4} width={16} height={46} rx={4} fill="#f5b51b" />
        <rect x={334} y={GROUND - 4} width={6} height={46} rx={3} fill="#cf9410" />
        {state === 'kept' && (
          <motion.g initial={{ opacity: 0, y: -62, scale: 0.7 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ ...spring.lively, opacity: { duration: 0.12 } }} style={{ originX: 0.5, originY: 1 }}>
            <Parcel x={W / 2} y={GROUND + 47} company={company} />
          </motion.g>
        )}
      </g>
    </svg>
  )
}

const brands: Record<string, string> = { Amazon: '#2f3b52', Flipkart: '#2a62c9', Swiggy: '#ef7a1a', Zomato: '#d0342c', Blinkit: '#e6b412', Zepto: '#6a2fa0', BigBasket: '#5f9a35', Myntra: '#d64a86' }

/** A parcel set down on our side of the arm, with its sender's label. */
function Parcel({ x, y, company }: { x: number; y: number; company?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={0} cy={0} rx={40} ry={5} fill="#000" opacity={0.22} />
      <rect x={-35} y={-47} width={70} height={47} rx={3} fill="#c99a62" />
      <rect x={13} y={-47} width={22} height={47} rx={3} fill="#a87a45" />
      <path d="M-35-44.500c0-1.600 1.200-2.500 3-2.500h64c1.800 0 3 .9 3 2.500v5h-70z" fill="#dcb27a" />
      <rect x={-8} y={-47} width={13} height={47} fill="#ecd6a8" />
      <rect x={-29} y={-29} width={17} height={12} rx={1.500} fill="#fff" />
      <rect x={-29} y={-29} width={17} height={4.500} rx={1.500} fill={brands[company ?? ''] ?? '#e2452b'} />
    </g>
  )
}

/** Whoever it is, facing us. Feet at y = 0. */
export function Front({ kind, company, idle }: { kind: VisitKind; company?: string; idle?: boolean }) {
  const breathe: React.CSSProperties | undefined = idle ? { animation: 'bob 2.6s ease-in-out infinite' } : undefined
  if (kind === 'delivery') {
    const box = brands[company ?? ''] ?? '#e2452b'
    return (
      <g>
        <ellipse cx={0} cy={1} rx={40} ry={5} fill="#000" opacity={0.2} />
        <g style={breathe}>
          <rect x={-31} y={-122} width={62} height={54} rx={6} fill={box} />
          <rect x={14} y={-122} width={17} height={54} rx={6} fill={shade(box, 0.18)} />
          <path d="M-22-60c-3-24 4-42 22-42s25 18 22 42z" fill="#3b6ea8" />
          <path d="M6-101c12 5 18 20 16 41H6z" fill={shade('#3b6ea8', 0.16)} />
          <circle cx={0} cy={-118} r={18} fill="#c22e1d" />
          <path d="M-13.500-120c2-7 7-10 13.500-10s11.500 3 13.500 10c.6 6-1 12-4 15H-9.500c-3-3-4.600-9-4-15z" fill="#22303f" />
          <path d="M-9-119c1.600-4 4-6 8-6.400l-7 14c-1.200-2-1.600-5-1-7.600z" fill="#53697f" />
          <path d="M-20-88L-37-62l6 5 17-18zM20-88l17 26-6 5-17-18z" fill="#2f5985" />
        </g>
        <path d="M-40-63h80" stroke="#2b2f36" strokeWidth={5} strokeLinecap="round" />
        <path d="M-19-66h38l6 36c0 8-6 13-25 13s-25-5-25-13z" fill="#e8ecef" />
        <path d="M6-66h13l6 36c0 8-6 12-19 13z" fill="#ccd3d8" />
        <circle cx={0} cy={-47} r={9.500} fill="#fff4c4" stroke="#b9c1c7" strokeWidth={2.500} />
        <rect x={-15} y={-28} width={30} height={8} rx={2} fill="#fff" stroke="#b9c1c7" />
        <rect x={-7} y={-22} width={14} height={23} rx={6} fill="#22262d" />
      </g>
    )
  }
  if (kind === 'cab') {
    return (
      <g>
        <ellipse cx={0} cy={1} rx={76} ry={6} fill="#000" opacity={0.2} />
        <rect x={-15} y={-101} width={30} height={12} rx={3.500} fill="#f5b51b" />
        <path d="M-46-54l11-30c1.600-4.600 5-7 10-7h50c5 0 8.400 2.400 10 7l11 30z" fill="#f4f5f2" />
        <path d="M-38-54l8.600-25c1-2.800 3-4 6-4h46.800c3 0 5 1.200 6 4L38-54z" fill="#33475c" />
        <path d="M-38-54l8.600-25c1-2.800 3-4 6-4h14L-24-54z" fill="#5c7690" />
        <circle cx={-15} cy={-66} r={6.500} fill="#a9744f" />
        <path d="M-26-54c.6-5 4-7.600 11-7.600S-4.600-59-4-54z" fill="#e8ecef" />
        <path d="M-68-14c-1.600-22 2-36 12-40H56c10 4 13.600 18 12 40z" fill="#f4f5f2" />
        <path d="M-68.600-26h137.200c.4 4 .3 8-.6 12h-136c-.9-4-1-8-.6-12z" fill="#d9ddd8" />
        <rect x={-60} y={-43} width={20} height={11} rx={5} fill="#fff4c4" stroke="#c3cad1" strokeWidth={1.500} />
        <rect x={40} y={-43} width={20} height={11} rx={5} fill="#fff4c4" stroke="#c3cad1" strokeWidth={1.500} />
        <rect x={-26} y={-42} width={52} height={9} rx={3} fill="#2b323b" />
        <rect x={-19} y={-25} width={38} height={10} rx={2} fill="#fff3b8" stroke="#8b8f86" />
        <rect x={-62} y={-15} width={21} height={16} rx={5} fill="#22262d" />
        <rect x={41} y={-15} width={21} height={16} rx={5} fill="#22262d" />
      </g>
    )
  }
  const child = kind === 'child_exit'
  const service = kind === 'service'
  const shirt = child ? '#f0b429' : service ? '#1f7a6d' : '#b0418c'
  return (
    <g transform={child ? 'scale(0.78)' : undefined}>
      <ellipse cx={0} cy={1} rx={27} ry={4.500} fill="#000" opacity={0.2} />
      <path d="M-15-58h13.500l-1 58H-14zM1.500-58H15L14 0H2.500z" fill={child ? '#2f54a8' : '#3b4660'} />
      <path d="M1.500-58H15L14 0H8z" fill={child ? '#25428a' : '#2f394f'} />
      <g style={breathe}>
        {child && <path d="M-22-108h44c4 0 6 3 6 8v30h-56v-30c0-5 2-8 6-8z" fill="#1d3ba8" />}
        <path d="M-18-54c-2.600-24-2-42 4-50 4-4.600 24-4.600 28 0 6 8 6.600 26 4 50z" fill={shirt} />
        <path d="M6-107c5 .4 7 1.400 8 3 6 8 6.600 26 4 50H6z" fill={shade(shirt, 0.15)} />
        <path d="M-17-101c-7 9-11 22-12 38l7 1.500c1.600-13 4-22 8-28zM17-101c7 9 11 22 12 38l-7 1.500c-1.600-13-4-22-8-28z" fill={shade(shirt, 0.08)} />
        <circle cx={-26} cy={-59} r={4.600} fill="#c18e66" />
        <circle cx={26} cy={-59} r={4.600} fill="#c18e66" />
        <rect x={-6} y={-114} width={12} height={12} fill="#a9744f" />
        <ellipse cx={0} cy={-125} rx={14.500} ry={16.500} fill="#c18e66" />
        {service ? (
          <>
            <path d="M-16-129c0-11 7-17 16-17s16 6 16 17z" fill="#1f7a6d" />
            <path d="M-17-130.500h34c1.600 0 2.600 1.200 2.600 2.600H-19.600c0-1.400 1-2.600 2.600-2.600z" fill="#155a50" />
          </>
        ) : (
          <path d="M-15.500-124c-3-14 4-23 15.500-23s18.500 9 15.500 23c-2-6-4.600-9.600-8-11.600-6 3-14 4-19 3.200-2 2-3.400 4.800-4 8.400z" fill="#241b17" />
        )}
        <circle cx={-5.500} cy={-124} r={1.500} fill="#241b17" />
        <circle cx={5.500} cy={-124} r={1.500} fill="#241b17" />
        <path d="M-5-116.500c2.600 2.600 7.400 2.600 10 0" fill="none" stroke="#7a3f2c" strokeWidth={1.800} strokeLinecap="round" />
        {service && (
          <g transform="translate(27 -58)">
            <path d="M-7 2v-4h14v4" fill="none" stroke="#5b2016" strokeWidth={2.600} />
            <rect x={-14} y={2} width={28} height={17} rx={2.500} fill="#c22e1d" />
            <rect x={-14} y={8} width={28} height={3} fill="#8e1d10" />
          </g>
        )}
        {kind === 'guest' && (
          <g transform="translate(-27 -56)">
            <rect x={-12} y={0} width={24} height={21} rx={2} fill="#1d3ba8" />
            <path d="M-2 0h4v21h-4zM-12 7h24v4h-24z" fill="#ffd98a" />
            <path d="M0 0c-3-7-10-6-8-1.500C-7 1-3 0 0 0c3 0 7 1 8-1.500C10-6 3-7 0 0z" fill="none" stroke="#ffd98a" strokeWidth={2.400} />
          </g>
        )}
      </g>
    </g>
  )
}
