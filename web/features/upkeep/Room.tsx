import { motion } from 'motion/react'
import { memo, useId, type ReactNode } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { dayPart } from '@shared/time'
import type { AssetKind } from '@shared/upkeep'
import { useSociety } from '@/app/me'
import { lights, seedOf, type Light } from '@/art/light'
import { FarCity, Sky, Stars, Tower, Tree } from '@/art/parts'
import { cx } from '@/lib/cx'
import { dayNight } from '@/lib/dayNight'
import { useNow } from '@/lib/hooks'
import { spring } from '@/motion/tokens'
import type { Tone } from '@/ui/Lamp'
import { PilotLamp, RatingPlate } from './fittings'
import { MachineArt } from './machineArt'

const YARD = new Set<AssetKind>(['solar', 'transformer', 'gate', 'pool', 'stp', 'hvac'])
/** The wall, the paint up to the shoulder, the line where that ends, the floor and its edge. */
export const walls = {
  room: { wall: dayNight('#eef0e5', '#18221d'), low: dayNight('#bcd2c3', '#1e382c'), line: dayNight('#6d957f', '#2f5a45'), floor: dayNight('#a6b5a9', '#212c27'), edge: dayNight('#879a8d', '#121915') },
  lobby: { wall: dayNight('#f4ecdc', '#25201a'), low: dayNight('#e6d6bd', '#332a20'), line: dayNight('#b6936a', '#5a4530'), floor: dayNight('#b9b2a3', '#2c2822'), edge: dayNight('#968e7d', '#17140f') },
}
const pipe = `linear-gradient(${dayNight('#e4e9e5', '#4a5751')}, ${dayNight('#a3aea8', '#2d3833')})`
const clamp = dayNight('#7b8882', '#1c2521')
const box = `linear-gradient(150deg, ${dayNight('#dfe5e1', '#46534c')}, ${dayNight('#b1bcb6', '#2a352f')})`
const wire = dayNight('#5a685f', '#c3ccc7')

interface LampState {
  /** `off` is a lamp that has not said anything yet. */
  tone: Tone
  /** One flash, as it comes on. */
  flash?: boolean
  /** For the moment it is about: a large lamp whose light falls on everything around it. */
  large?: boolean
}
const LIGHT: Partial<Record<Tone, string>> = { go: '72 222 140', stop: '255 92 66', bay: '255 194 51' }

/**
 * Where a machine stands: a plant room with its green paint and Kota-stone floor, a lift lobby, or out in the yard at this hour. A
 * round that has no machine shows the grounds it goes around. Its lamp and its plate are always at the right.
 */
export function Room({ kind, lamp, code, height = 190, children, className }: { kind: AssetKind | null; lamp?: LampState; code?: string | null; height?: number | string; /** Hangs from the lamp. */ children?: ReactNode; className?: string }) {
  const outside = !kind || YARD.has(kind)
  const c = walls[kind === 'lift' ? 'lobby' : 'room']
  const glow = lamp?.large ? LIGHT[lamp.tone] : undefined
  return (
    <div className={cx('relative isolate overflow-hidden [container-type:size]', className)} style={{ height }}>
      {outside ? (
        <Outside grounds={!kind} />
      ) : (
        <>
          <span className="absolute inset-0" style={{ background: c.wall }} aria-hidden />
          {kind !== 'lift' && (
            <span className="absolute inset-x-0 top-[9%]" aria-hidden>
              <span className="block h-[9px]" style={{ background: pipe }} />
              {[12, 46, 80].map((x) => <span key={x} className="absolute -top-[4px] h-[17px] w-[6px] rounded-[1.5px]" style={{ left: `${x}%`, background: clamp }} />)}
            </span>
          )}
          <span className="absolute inset-x-0 bottom-[17%] h-[36%]" style={{ background: c.low, borderTop: `3px solid ${c.line}` }} aria-hidden />
          <span className="absolute inset-x-0 bottom-0 h-[17%]" style={{ background: c.floor, borderTop: `2px solid ${c.edge}` }} aria-hidden>
            {[14, 38, 62, 86].map((x) => <span key={x} className="absolute inset-y-0 w-px origin-top" style={{ left: `${x}%`, background: c.edge, opacity: 0.5, transform: `skewX(${(50 - x) * 0.9}deg)` }} />)}
          </span>
        </>
      )}
      {kind && (
        <svg viewBox="-106 -134 212 138" className="absolute bottom-[7%] left-[4%] h-[72%] w-auto max-w-[60%]" preserveAspectRatio="xMidYMax meet" aria-hidden>
          <ellipse cx={0} cy={0} rx={98} ry={3.6} fill="#000" opacity={0.2} />
          <MachineArt kind={kind} />
        </svg>
      )}
      {glow && (
        <motion.span
          key={glow}
          className="absolute inset-0"
          style={{ background: `radial-gradient(circle at 78% 27%, rgb(${glow} / 0.62), rgb(${glow} / 0.24) 38%, rgb(${glow} / 0.06) 78%)` }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 0.62] }}
          transition={{ duration: 0.9, times: [0, 0.28, 1], ease: 'easeOut' }}
          aria-hidden
        />
      )}
      {(lamp || code) && (
        <div className={cx('absolute flex flex-col items-center', lamp?.large ? 'right-[4%] top-[8%] h-[92%] w-[36%] max-w-44' : 'right-[5%] top-[15%] h-[85%] w-[34%] max-w-40 [@container(max-height:7rem)]:top-[4%]')}>
          {/* Out of doors there is no wall to hang it on, so it stands on a post. */}
          {outside && <span className="absolute bottom-[8%] top-8 w-2 rounded-full" style={{ background: 'linear-gradient(90deg,#c3ccc7,#76837d)' }} aria-hidden />}
          {lamp && (
            <span className={cx('relative z-[1] grid shrink-0 place-items-center rounded-xl', lamp.large ? 'size-[6.75rem]' : 'size-[4.25rem]')} style={{ background: box, boxShadow: 'inset 0 1px 0 rgb(255 255 255 / 0.35), 0 2px 5px rgb(0 0 0 / 0.25)' }}>
              <PilotLamp tone={lamp.tone} flash={lamp.flash} size={lamp.large ? 78 : 44} />
            </span>
          )}
          {code && <RatingPlate code={code} size={code.length > 9 ? 's' : 'm'} fit={42} className="mt-3 [@container(max-height:8.25rem)]:hidden" />}
          {children}
        </div>
      )}
    </div>
  )
}

/** The inspection tag on its wire. It swings once, as anything does that has just been hung up. */
export function InspectionTag({ children }: { children: ReactNode }) {
  return (
    <motion.div style={{ originX: 0.5, originY: 0 }} initial={{ rotate: 34, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} transition={{ ...spring.barrier, opacity: { duration: 0.12 } }} className="relative -mt-3 flex flex-col items-center">
      <svg width="28" height="46" viewBox="0 0 28 46" className="-mb-[1.05rem]" aria-hidden>
        <path d="M14 0C3 12 6 26 14 36 22 26 25 12 14 0z" fill="none" style={{ stroke: wire }} strokeWidth={2} />
      </svg>
      <span className="relative block min-w-[6.25rem] rounded-xl bg-[#fffaf0] px-3 pb-2.5 pt-6 text-center text-[#14201a] shadow-[0_6px_16px_-4px_rgb(0_0_0/0.45)]">
        <span className="absolute left-1/2 top-2 size-3 -translate-x-1/2 rounded-full bg-[#2d3732] shadow-[0_0_0_3px_#d8b35a]" aria-hidden />
        {children}
      </span>
    </motion.div>
  )
}

/** The society at this hour, seen from the ground. */
function Outside({ grounds }: { grounds: boolean }) {
  const part = dayPart(useNow(300_000))
  const { name, tree } = useSociety()
  return <Grounds light={lights[part]} name={name} tree={tree as TreeId} grounds={grounds} />
}
const W = 390
const Grounds = memo(function Grounds({ light, name, tree, grounds }: { light: Light; name: string; tree: TreeId; grounds: boolean }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const seed = seedOf(name)
  const accent = TREES[tree].bloom
  const base = 152
  return (
    <svg viewBox={`0 0 ${W} 184`} preserveAspectRatio="xMidYMax slice" className="absolute inset-0 size-full" aria-hidden>
      <g transform="translate(-400 -120)"><Sky id={id} light={light} width={W + 800} height={base + 124} /></g>
      {light.dark && <Stars width={W} height={base} />}
      <g transform="translate(-300 0)"><FarCity width={W + 600} base={base} light={light} seed={seed} /></g>
      <rect x={-400} y={base - 2} width={W + 800} height={60} fill={light.ground} />
      <rect x={-400} y={base - 2} width={W + 800} height={2.5} fill={light.groundEdge} />
      {grounds ? (
        <g transform={`translate(0 ${base})`}>
          <Tower x={16} floors={8} perFloor={3} cell={11.5} light={light} accent={accent} seed={seed} />
          <Tower x={76} floors={9} perFloor={4} cell={11.5} light={light} accent={accent} seed={seed + 3} />
          <Tower x={150} floors={6} perFloor={3} cell={11.5} light={light} accent={accent} seed={seed + 7} />
          <Tree x={68} kind={tree} size={0.62} light={light} seed={seed} sway={false} />
          <Tree x={202} kind={tree} size={0.72} light={light} seed={seed + 1} sway={false} />
          <path d="M8 22C60 6 92 26 140 15s70 4 106-2" fill="none" stroke={light.mark} strokeWidth={4} strokeLinecap="round" strokeDasharray="0.1 9" />
        </g>
      ) : (
        <g transform={`translate(0 ${base})`}>
          <Tree x={-6} kind={tree} size={0.9} light={light} seed={seed} sway={false} />
          <Tree x={258} kind={tree} size={0.66} light={light} seed={seed + 1} sway={false} />
        </g>
      )}
    </svg>
  )
})
