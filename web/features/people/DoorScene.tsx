import { AnimatePresence, motion } from 'motion/react'
import { memo, useId, useLayoutEffect, useRef, useState } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { shade } from '@/art/light'
import { useSociety } from '@/app/me'
import { useWords } from '@/lib/i18n'
import { dayNight } from '@/lib/dayNight'
import { spring } from '@/motion/tokens'
import { Plate } from '@/ui/Plate'
import { mix } from './Facade'
import { first } from './words'

export interface AtDoor {
  id: string
  name: string
  child: boolean
}

const H = 196
const FLOOR = 150
/** The same cloth each person wears as an avatar, so their shoes are theirs. */
const DYE = ['#1D3BA8', '#B36A00', '#12613A', '#8A2C66', '#0F6076', '#9A2C18', '#573690', '#55601A'] as const
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
const day = (light: string, dark: string) => ({ fill: dayNight(light, dark) })

/** The front door as you come home to it: the plate, who lives here on the brass, and everybody's shoes outside. */
export function DoorScene({ label, floor, people, className }: { label: string; floor: number; people: AtDoor[]; className?: string }) {
  const { t } = useWords()
  const society = useSociety()
  const accent = TREES[society.tree as TreeId].bloom
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(358)
  const id = useId().replace(/[^a-z0-9]/gi, '')
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => el.clientWidth && setWidth(Math.max(300, el.clientWidth * (H / Math.max(1, el.clientHeight))))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const wide = width > 520
  const tight = width < 345
  const step = tight ? 35 : 38
  const door = wide ? Math.max(166, width * 0.3) : tight ? 121 : 134
  const adults = people.filter((p) => !p.child).map((p) => first(p.name))
  const perRow = Math.max(3, Math.floor((width - door - (wide ? 226 : 100)) / step))
  return (
    <div ref={box} className={className} role="img" aria-label={t(`The door of ${label}. ${people.length} ${people.length === 1 ? 'person lives' : 'people live'} here.`, `${label} का दरवाज़ा। यहां ${people.length} लोग रहते हैं।`)}>
      <svg viewBox={`0 0 ${width} ${H}`} className="block size-full" aria-hidden>
        <radialGradient id={`dl${id}`} cx="0.5" cy="0" r="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <rect width={width} height={FLOOR} style={day('#f7efdf', '#252d2a')} />
        <rect y={96} width={width} height={FLOOR - 96} style={day(mix('#ffffff', accent, 0.3), mix('#161d1a', accent, 0.3))} />
        <rect y={94} width={width} height={2.4} style={day(shade(accent, 0.2), shade(accent, 0.35))} />
        <ellipse cx={door + 43} cy={0} rx={width * 0.4} ry={120} fill={`url(#dl${id})`} className="opacity-80 dark:opacity-20" />
        {/* Kota stone, with a dark skirting. */}
        <rect y={FLOOR - 5} width={width} height={6} style={day('#39443d', '#101613')} />
        <rect y={FLOOR} width={width} height={H - FLOOR} style={day('#a3b09f', '#3d4a43')} />
        <g style={{ stroke: dayNight('#8b9988', '#2f3a34') }} strokeWidth={1.2} fill="none">
          <path d={`M0 ${FLOOR + 17}H${width}`} />
          {Array.from({ length: Math.ceil(width / 62) + 2 }, (_, i) => <path key={i} d={`M${i * 62 - 20} ${FLOOR}l${(i * 62 - width / 2) * 0.05} 17M${i * 62 + 12} ${FLOOR + 17}l${(i * 62 - width / 2) * 0.09} ${H - FLOOR}`} />)}
        </g>
        <Leaf x={door} accent={accent} />
        {wide && <Lift x={width - 122} floor={floor} />}
        {width > 640 && <Pot x={Math.max(26, door - 190)} />}
        <AnimatePresence initial={false}>
          {people.slice(0, perRow * 2).map((p, i) => {
            const row = Math.floor(i / perRow)
            return (
              <motion.g key={p.id} initial={{ y: -46, opacity: 0 }} animate={{ y: 0, opacity: 1, x: door + 111 + (i % perRow) * step + row * 16 }} exit={{ x: width + 30, opacity: 0, transition: { duration: 0.4, ease: 'easeIn' } }} transition={spring.lively}>
                <g transform={`translate(0 ${FLOOR + 13 + row * 20}) scale(${1 + row * 0.12})`}><Shoes dye={DYE[hash(p.name) % DYE.length]!} kind={hash(p.name) % 3} small={p.child} /></g>
              </motion.g>
            )
          })}
        </AnimatePresence>
      </svg>
      <div className="absolute left-3.5 top-5 flex w-[6.7rem] flex-col items-center gap-2" style={wide ? { left: `calc(${(door / width) * 100}% - 9.2rem)` } : tight ? { left: 9, width: 'min(6.2rem, 104px)' } : { width: 'min(6.7rem, 112px)' }}>
        <Plate label={label} size="l" />
        {adults.length > 0 && (
          <span className="w-full rounded-[0.3rem] bg-[linear-gradient(165deg,#f0d690,#c89a43_55%,#e3bf6d)] px-2 py-1.5 text-center font-[680] leading-tight text-[#3a2905] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.4),0_1px_3px_rgb(10_18_14/0.35)] [font-stretch:92%] t-small">
            {adults.slice(0, 3).map((n) => <span key={n} className="block truncate leading-[1.3]">{n}</span>)}
            {adults.length > 3 && <span className="block truncate">{t(`and ${adults.length - 3} more`, `और ${adults.length - 3}`)}</span>}
          </span>
        )}
      </div>
    </div>
  )
}

const Leaf = memo(function Leaf({ x, accent }: { x: number; accent: string }) {
  const wood = '#8b5730'
  return (
    <g transform={`translate(${x} 0)`}>
      <rect x={-7} y={6} width={100} height={FLOOR - 6} fill="#5b3519" />
      <rect x={0} y={13} width={86} height={FLOOR - 13} fill={wood} />
      <rect x={70} y={13} width={16} height={FLOOR - 13} fill="#000" opacity={0.08} />
      {[[10, 22, 66, 44], [10, 76, 66, 62]].map(([px, py, w, h]) => (
        <g key={py}>
          <rect x={px} y={py} width={w} height={h} rx={1.5} fill={shade(wood, 0.16)} />
          <rect x={px! + 4} y={py! + 4} width={w! - 8} height={h! - 8} rx={1} fill="#9c6539" />
          <path d={`M${px! + 4} ${py! + h! - 4}V${py! + 4}H${px! + w! - 4}`} stroke="#b57d4c" strokeWidth={1} fill="none" />
        </g>
      ))}
      <circle cx={43} cy={71} r={2.1} fill="#e8c878" />
      <circle cx={43} cy={71} r={1} fill="#241509" />
      <rect x={76.5} y={70} width={5} height={17} rx={2.5} fill="#d9b25c" />
      <path d="M79 75h-10.500a1.800 1.800 0 0 0 0 3.600H79z" fill="#f0d690" />
      {/* The mat, in the society's colour. */}
      <path d={`M4 ${FLOOR + 6}h78l9 17H-5z`} fill={shade(accent, 0.18)} />
      <path d={`M9.500 ${FLOOR + 9}h67l5.500 11H4z`} fill="none" stroke="#fff" strokeOpacity={0.55} strokeWidth={1.3} />
    </g>
  )
})

/** Steel doors, the call button, and the floor you are on in red. */
const Lift = memo(function Lift({ x, floor }: { x: number; floor: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <rect x={-6} y={26} width={90} height={FLOOR - 26} fill="#6d757c" />
      <rect x={0} y={33} width={78} height={FLOOR - 33} fill="#aeb7bd" />
      <rect x={0} y={33} width={38.3} height={FLOOR - 33} fill="#c5ccd1" />
      <rect x={38.3} y={33} width={1.6} height={FLOOR - 33} fill="#4f565c" />
      <path d={`M7 40V${FLOOR - 8}M47 40V${FLOOR - 8}`} stroke="#fff" strokeOpacity={0.45} strokeWidth={2.4} />
      <rect x={22} y={9} width={34} height={14} rx={3} fill="#14100f" />
      <text x={33} y={20} textAnchor="middle" fontSize={11.5} fontWeight={760} fill="#ff4b33" className="t-num">{floor}</text>
      <path d="M45.500 12.500l4 7h-8z" fill="#ff4b33" opacity={0.85} />
      <rect x={-21} y={82} width={9} height={17} rx={2.5} fill="#8f979d" />
      <circle cx={-16.5} cy={87} r={2.1} fill="#f5b51b" />
      <circle cx={-16.5} cy={94} r={2.1} fill="#e4e8ea" />
    </g>
  )
})

const Pot = ({ x }: { x: number }) => (
  <g transform={`translate(${x} ${FLOOR + 9})`}>
    <ellipse cx={0} cy={0} rx={13} ry={2.6} fill="#000" opacity={0.16} />
    <path d="M-9.500-20h19l-2.600 20H-6.900z" fill="#b5532c" />
    <rect x={-11} y={-23} width={22} height={5} rx={1.5} fill="#c9653c" />
    {[[-8, -34, -28], [0, -44, 0], [8, -36, 28], [-13, -26, -58], [13, -28, 56], [-3, -36, -12], [5, -40, 14]].map(([px, py, r], i) => (
      <path key={i} d="M0 0C-5-5-5-14 0-20 5-14 5-5 0 0z" transform={`translate(${px! * 0.55} ${-23 + (py! + 34) * 0.4}) rotate(${r})`} fill={i % 2 ? '#4c9a5b' : '#357a45'} />
    ))}
  </g>
)

/** A pair by the door: slippers, sandals or closed shoes. Children's are smaller. */
function Shoes({ dye, kind, small }: { dye: string; kind: number; small: boolean }) {
  const sole = 'M-3.700 6.200C-4.800 2.600-4.700-3.400-2.800-5.900-1.400-7.600 1.600-7.600 2.900-5.800c1.700 2.500 1.700 8.400.700 12C2.800 8.600-3 8.600-3.700 6.200z'
  const one = (
    <g>
      <path d={sole} fill={kind === 1 ? '#2b2320' : shade('#d9b98a', 0.12)} transform="translate(0.5 0.9)" />
      <path d={sole} fill={kind === 1 ? dye : '#ecd2a8'} />
      {kind === 0 && <path d="M0-3.600C-2.600-2.400-4 0-4.100 2.400M0-3.600C2.400-2.400 3.700 0 3.800 2.400" fill="none" stroke={dye} strokeWidth={2} strokeLinecap="round" />}
      {kind === 1 && <><path d="M-2.900 1.400C-2.300-.2 2-.2 2.700 1.400L2.600 6C1.600 7.600-2 7.600-2.900 6z" fill="#17110e" /><path d="M-1.900-2.400h3.600M-2-.7h3.800" stroke="#fff" strokeWidth={0.9} strokeLinecap="round" /></>}
      {kind === 2 && <path d="M-4.100-2.600C-2-3.900 2-3.900 3.900-2.600M-4.200 2.200C-2 .9 2 .9 3.900 2.200" fill="none" stroke={dye} strokeWidth={2.300} strokeLinecap="round" />}
    </g>
  )
  return (
    <g transform={small ? 'scale(1.12 0.84)' : 'scale(1.6 1.14)'}>
      <g transform="translate(-5 0) rotate(-7)">{one}</g>
      <g transform="translate(5.400 0.500) rotate(8) scale(-1 1)">{one}</g>
    </g>
  )
}
