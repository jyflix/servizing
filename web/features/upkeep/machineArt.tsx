import { memo, type ReactNode } from 'react'
import type { AssetKind } from '@shared/upkeep'

/**
 * The machines themselves, as they stand in a plant room. Drawn from the floor up: y = 0 is the floor, x = 0 the middle, and none is
 * wider than 200 or taller than 132, so they can stand beside each other. Paint is paint, day or night, so these are not theme colours.
 */
const C = {
  steel: '#cfd7d2', steel2: '#a8b3ad', steel3: '#7b8882', iron: '#47534d', iron2: '#2d3732', black: '#1a201d', white: '#fbfcf9', white2: '#dfe5dd',
  blue: '#3b62d6', blue2: '#2547b5', blue3: '#17317f', red: '#d2402d', red2: '#a42a1a', yellow: '#f5b51b', yellow2: '#c48a08', green: '#2f8b57', green2: '#1f6a3f', green3: '#174f2f', water: '#4aa7c2', water2: '#2f87a4', brown: '#8a4b2c', stone: '#c5cbc1', stone2: '#a3ab9f',
}

const Box = ({ x, y, w, h, r = 0, fill, o }: { x: number; y: number; w: number; h: number; r?: number; fill: string; o?: number }) => <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} opacity={o} />
const Lines = ({ d, w = 2, stroke = C.black, o = 0.28 }: { d: string; w?: number; stroke?: string; o?: number }) => <path d={d} fill="none" stroke={stroke} strokeWidth={w} opacity={o} strokeLinecap="round" />
const repeat = (n: number, draw: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => draw(i))
/** A round pressure gauge screwed to a pipe. */
const Clock = ({ x, y, r = 12 }: { x: number; y: number; r?: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <circle r={r} fill={C.iron2} />
    <circle r={r * 0.78} fill={C.white} />
    <path d={`M${-r * 0.5} ${r * 0.3}A${r * 0.58} ${r * 0.58} 0 1 1 ${r * 0.5} ${r * 0.3}`} fill="none" stroke={C.green} strokeWidth={r * 0.17} />
    <path d={`M0 0L${r * 0.32} ${-r * 0.44}`} stroke={C.red} strokeWidth={r * 0.14} strokeLinecap="round" />
    <circle r={r * 0.12} fill={C.black} />
  </g>
)
/** The wheel that opens a valve, seen from the side of the pipe. */
const Wheel = ({ x, y, r = 11 }: { x: number; y: number; r?: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <circle r={r} fill="none" stroke={C.red} strokeWidth={r * 0.34} />
    <path d={`M${-r} 0H${r}M0 ${-r}V${r}`} stroke={C.red} strokeWidth={r * 0.24} />
    <circle r={r * 0.3} fill={C.red2} />
  </g>
)

const Pump = () => (
  <>
    <Box x={-96} y={-10} w={192} h={10} r={2} fill={C.iron2} />
    <Box x={-78} y={-18} w={56} h={9} fill={C.iron} />
    <Box x={14} y={-18} w={40} h={9} fill={C.iron} />
    {/* motor, with its cooling ribs and the box the cable goes into */}
    <Box x={-97} y={-61} w={15} h={42} r={5} fill={C.blue3} />
    <Lines d="M-94-52h9M-94-45h9M-94-38h9M-94-31h9" stroke="#fff" w={1.6} o={0.35} />
    <Box x={-84} y={-66} w={70} h={50} r={9} fill={C.blue} />
    <path d="M-84-32h70v7a9 9 0 0 1-9 9h-52a9 9 0 0 1-9-9z" fill={C.blue2} />
    <Lines d="M-76-58h54M-76-50h54M-76-42h54M-76-34h54M-76-26h54" stroke={C.blue3} w={2.4} o={0.5} />
    <Box x={-66} y={-79} w={30} h={14} r={3} fill={C.blue2} />
    {/* the guard over the coupling */}
    <Box x={-15} y={-53} w={18} h={26} r={4} fill={C.yellow} />
    <Lines d="M-10-49v18M-4-49v18" stroke={C.yellow2} w={2} o={0.9} />
    {/* pump, suction and delivery */}
    <Box x={44} y={-120} w={22} h={66} fill={C.steel} />
    <Box x={59} y={-120} w={7} h={66} fill={C.steel2} />
    <Box x={58} y={-54} w={42} h={20} fill={C.steel} />
    <Box x={58} y={-40} w={42} h={6} fill={C.steel2} />
    <circle cx={32} cy={-44} r={33} fill={C.blue} />
    <path d="M65-44a33 33 0 0 1-62 15A33 33 0 0 0 61-59a33 33 0 0 1 4 15z" fill={C.blue2} />
    <circle cx={32} cy={-44} r={17} fill={C.blue3} />
    <circle cx={32} cy={-44} r={7} fill={C.steel} />
    <Box x={38} y={-72} w={34} h={7} r={1.5} fill={C.steel3} />
    <Box x={38} y={-111} w={34} h={7} r={1.5} fill={C.steel3} />
    <Box x={68} y={-61} w={7} h={34} r={1.5} fill={C.steel3} />
    <Box x={66} y={-95} w={13} h={4} fill={C.steel3} />
    <Wheel x={85} y={-93} />
    <Box x={33} y={-93} w={12} h={4} fill={C.steel3} />
    <Clock x={22} y={-94} r={13} />
  </>
)

const Lift = () => (
  <>
    <Box x={-66} y={-130} w={132} h={130} r={3} fill={C.steel3} />
    <Box x={-60} y={-124} w={120} h={124} fill={C.steel2} />
    <Box x={-48} y={-103} w={96} h={103} fill={C.iron2} />
    <Box x={-46} y={-102} w={45} h={102} fill={C.steel} />
    <Box x={1} y={-102} w={45} h={102} fill={C.white2} />
    <Lines d="M-38-96v90M-10-96v90M10-96v90M38-96v90" w={1.4} o={0.16} />
    <Box x={-1} y={-102} w={2} h={102} fill={C.iron} />
    <Box x={-22} y={-119} w={44} h={13} r={2} fill={C.black} />
    <path d="M-12-109.5l4-6 4 6z" fill="#ff9d4a" />
    <text x={8} y={-108.7} textAnchor="middle" fontSize={11} fontWeight={800} fill="#ff9d4a">3</text>
    <Box x={72} y={-70} w={16} h={34} r={3} fill={C.steel} />
    <circle cx={80} cy={-61} r={4.4} fill={C.yellow} />
    <circle cx={80} cy={-46} r={4.4} fill={C.steel3} />
  </>
)

const Generator = () => (
  <>
    <Box x={-100} y={-11} w={200} h={11} r={2} fill={C.iron2} />
    <Box x={-62} y={-118} w={12} h={36} fill={C.iron} />
    <path d="M-66-118h20l-3-7h-14z" fill={C.iron2} />
    <Box x={-96} y={-88} w={192} h={78} r={6} fill={C.green} />
    <path d="M-96-24h192v8a6 6 0 0 1-6 6H-90a6 6 0 0 1-6-6z" fill={C.green2} />
    <Box x={-96} y={-88} w={192} h={9} r={4} fill={C.green2} />
    {repeat(7, (i) => <Box key={i} x={-86} y={-69 + i * 6.6} w={40} h={3.2} r={1.6} fill={C.green3} />)}
    <Lines d="M-36-76v62M22-76v62" w={2} o={0.35} />
    <Box x={-12} y={-48} w={12} h={4} r={2} fill={C.black} />
    <Box x={32} y={-72} w={54} h={42} r={3} fill={C.black} />
    <Clock x={45} y={-58} r={9} />
    <Clock x={67} y={-58} r={9} />
    <Box x={39} y={-42} w={26} h={7} r={1} fill="#7fe3a6" />
    <circle cx={75} cy={-38.5} r={4} fill={C.red} />
    <Lines d="M88-20h12" w={5} stroke={C.steel3} o={1} />
  </>
)

const Sewage = () => (
  <>
    <Box x={-98} y={-66} w={92} h={66} fill={C.stone} />
    <Box x={-32} y={-66} w={26} h={66} fill={C.stone2} />
    <ellipse cx={-52} cy={-66} rx={46} ry={12} fill={C.stone2} />
    <ellipse cx={-52} cy={-65} rx={40} ry={9} fill={C.water2} />
    <path d="M-88-66c10 5 18-3 28 1s18-4 26 0 14-2 20 1a40 9 0 0 1-74-2z" fill={C.water} />
    {[[-70, -63, 3], [-60, -68, 2.4], [-46, -61, 2.8], [-34, -66, 2.2], [-52, -66, 1.8]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#fff" opacity={0.75} />)}
    <Box x={8} y={-46} w={62} h={46} fill={C.stone} />
    <Box x={52} y={-46} w={18} h={46} fill={C.stone2} />
    <ellipse cx={39} cy={-46} rx={31} ry={8} fill={C.stone2} />
    <ellipse cx={39} cy={-45.5} rx={26} ry={5.6} fill={C.water} />
    {/* air goes in, clear water comes out */}
    <path d="M-52-70v-38a10 10 0 0 1 10-10h122a10 10 0 0 1 10 10V-26" fill="none" stroke={C.blue} strokeWidth={8} />
    <path d="M-6-34h14" stroke={C.steel3} strokeWidth={9} />
    <Box x={74} y={-30} w={26} h={30} r={3} fill={C.blue2} />
    <Lines d="M79-23h16M79-16h16M79-9h16" stroke="#fff" w={1.8} o={0.4} />
    <Lines d="M-94-70v70M-84-68v68M-94-52h10M-94-38h10M-94-24h10M-94-10h10" stroke={C.yellow} w={2.6} o={1} />
  </>
)

const Softener = () => (
  <>
    <Box x={-66} y={-10} w={56} h={10} r={2} fill={C.iron2} />
    <Box x={-60} y={-112} w={44} h={104} r={21} fill={C.blue} />
    <path d="M-30-108.5a21 21 0 0 1 14 17.5v62a21 21 0 0 1-21 21c8-5 11-12 11-21v-60c0-8-1-14-4-19.5z" fill={C.blue2} />
    <Box x={-53} y={-92} w={5} h={62} r={2.5} fill="#fff" o={0.35} />
    <Box x={-50} y={-128} w={24} h={18} r={4} fill={C.black} />
    <Box x={-45} y={-123} w={14} h={5} r={1} fill="#7fe3a6" />
    <path d="M-26-120h42a8 8 0 0 1 8 8v52" fill="none" stroke={C.steel3} strokeWidth={5} />
    <path d="M-50-119h-26a8 8 0 0 0-8 8V0" fill="none" stroke={C.steel2} strokeWidth={8} />
    <Box x={4} y={-60} w={62} h={60} r={7} fill={C.iron} />
    <Box x={46} y={-60} w={20} h={60} r={7} fill={C.iron2} />
    <Box x={0} y={-66} w={70} h={10} r={4} fill={C.black} />
    <Box x={14} y={-44} w={24} h={28} r={3} fill={C.white} />
    <Lines d="M19-36h14M19-30h14M19-24h9" w={2} o={0.4} />
    <Clock x={-84} y={-74} r={11} />
  </>
)

const Transformer = () => (
  <>
    <Box x={-58} y={-12} w={116} h={6} fill={C.iron2} />
    {[-40, 40].map((x) => <circle key={x} cx={x} cy={-6} r={6} fill={C.black} />)}
    {repeat(5, (i) => <Box key={i} x={-88 + i * 8} y={-68} w={5} h={50} r={2} fill={i % 2 ? C.steel3 : C.steel2} />)}
    {repeat(5, (i) => <Box key={i} x={51 + i * 8} y={-68} w={5} h={50} r={2} fill={i % 2 ? C.steel3 : C.iron} />)}
    <Box x={-88} y={-71} w={176} h={5} fill={C.steel3} />
    <Box x={-48} y={-76} w={96} h={64} r={3} fill={C.steel2} />
    <Box x={24} y={-76} w={24} h={64} r={3} fill={C.steel3} />
    <Box x={-54} y={-81} w={108} h={7} r={2} fill={C.iron} />
    {[-30, 0, 30].map((x) => (
      <g key={x} transform={`translate(${x} -81)`}>
        {repeat(4, (i) => <ellipse key={i} cy={-3 - i * 7} rx={8 - i * 1.3} ry={3.6} fill={i % 2 ? '#a45a35' : C.brown} />)}
        <path d="M0-26v-10" stroke={C.yellow2} strokeWidth={3} strokeLinecap="round" />
      </g>
    ))}
    <Box x={56} y={-104} w={40} h={17} r={8} fill={C.steel2} />
    <path d="M62-88l-10 12" stroke={C.steel3} strokeWidth={4} />
    <path d="M-12-62l17 28h-34z" fill={C.yellow} stroke={C.black} strokeWidth={2} strokeLinejoin="round" />
    <path d="M-11-56l-5 11h4l-2 8 7-11h-4z" fill={C.black} />
  </>
)

const Panel = () => (
  <>
    <Box x={-94} y={-8} w={188} h={8} fill={C.iron2} />
    {repeat(4, (i) => (
      <g key={i} transform={`translate(${-92 + i * 46} 0)`}>
        <Box x={0} y={-124} w={46} h={116} r={2} fill={i > 2 ? C.white2 : C.white} />
        <Box x={0} y={-124} w={46} h={116} r={2} fill={C.iron} o={0.07} />
        <Lines d="M1-86h44" w={1.6} o={0.3} />
        <Box x={38} y={-54} w={3.5} h={16} r={1.7} fill={C.iron2} />
      </g>
    ))}
    <Lines d="M-46-123V-9M0-123V-9M46-123V-9" w={2} o={0.35} />
    {/* the three phases */}
    {[C.red, C.yellow, C.blue].map((f, i) => <circle key={f} cx={-81 + i * 12} cy={-112} r={4.2} fill={f} />)}
    <Clock x={-69} y={-96} r={8} />
    <Clock x={-23} y={-104} r={12} />
    <Clock x={23} y={-104} r={12} />
    <Box x={56} y={-114} w={28} h={18} r={2} fill={C.black} />
    <Box x={60} y={-110} w={20} h={6} fill="#ff9d4a" />
    {repeat(3, (i) => <Box key={i} x={-83 + i * 46} y={-76} w={20} h={14} r={2} fill={C.black} />)}
    <path d="M69-70l12 20H57z" fill={C.yellow} stroke={C.black} strokeWidth={1.6} strokeLinejoin="round" />
  </>
)

const Fire = () => (
  <>
    <Box x={14} y={-130} w={13} h={130} fill={C.red} />
    <Box x={22} y={-130} w={5} h={130} fill={C.red2} />
    <Box x={10} y={-72} w={21} h={6} r={1} fill={C.red2} />
    <Box x={27} y={-62} w={14} h={8} fill={C.yellow2} />
    <Wheel x={46} y={-58} r={9} />
    <Box x={-84} y={-108} w={84} h={82} r={4} fill={C.red} />
    <Box x={-84} y={-34} w={84} h={8} r={3} fill={C.red2} />
    <Box x={-76} y={-100} w={68} h={60} r={2} fill="#f3e9dd" />
    {[25, 19, 13].map((r) => <circle key={r} cx={-42} cy={-70} r={r} fill="none" stroke={r === 19 ? '#c9b79c' : '#b39c7a'} strokeWidth={5.4} />)}
    <circle cx={-42} cy={-70} r={7} fill={C.red2} />
    <path d="M-17-70c6 8 2 20-4 24" fill="none" stroke="#b39c7a" strokeWidth={5} strokeLinecap="round" />
    <Box x={62} y={-66} w={26} h={66} r={10} fill={C.red} />
    <path d="M78-65a10 10 0 0 1 10 10v45A10 10 0 0 1 78 0z" fill={C.red2} />
    <Box x={65} y={-44} w={17} h={24} r={2} fill={C.white} />
    <Lines d="M68-38h11M68-32h11M68-26h7" w={1.8} o={0.45} />
    <Box x={70} y={-75} w={10} h={11} fill={C.black} />
    <path d="M66-78h20M80-72c12 0 14 6 14 22" fill="none" stroke={C.black} strokeWidth={4} strokeLinecap="round" />
  </>
)

const Pool = () => (
  <>
    <Box x={-60} y={-14} w={54} h={14} r={3} fill={C.iron2} />
    <Box x={-76} y={-88} w={86} h={78} r={36} fill={C.stone} />
    <path d="M-20-88a36 36 0 0 1 30 36v6a36 36 0 0 1-36 36h-10c22-6 32-20 32-42 0-18-6-30-16-36z" fill={C.stone2} />
    <path d="M-76-50h86" stroke={C.iron} strokeWidth={4} opacity={0.5} />
    <Box x={-46} y={-108} w={26} h={22} r={4} fill={C.black} />
    <path d="M-33-106V-122M-46-122h26" stroke={C.black} strokeWidth={5} strokeLinecap="round" />
    <Clock x={-2} y={-98} r={11} />
    <path d="M-20-97h10M-46-97h-32a8 8 0 0 0-8 8V-20" fill="none" stroke={C.white} strokeWidth={7} />
    {/* the edge of the pool and its ladder */}
    <Box x={26} y={-20} w={74} h={20} fill={C.water2} />
    <path d="M26-20q9-6 18.5 0t18.5 0 18.5 0 18.5 0v9H26z" fill={C.water} />
    <path d="M58-14v-34a9 9 0 0 1 18 0M80-14v-34a9 9 0 0 1 18 0" fill="none" stroke={C.steel} strokeWidth={4} strokeLinecap="round" />
    <path d="M58-30h22M58-20h22" stroke={C.steel2} strokeWidth={3.5} />
  </>
)

const Cameras = () => (
  <>
    <Box x={-30} y={-10} w={128} h={10} r={2} fill={C.iron2} />
    <Box x={24} y={-22} w={20} h={13} fill={C.iron} />
    <Box x={-28} y={-104} w={124} h={82} r={5} fill={C.black} />
    {[0, 1, 2, 3].map((i) => {
      const [x, y] = [-22 + (i % 2) * 57, -98 + Math.floor(i / 2) * 36]
      return (
        <g key={i} transform={`translate(${x} ${y})`}>
          <Box x={0} y={0} w={55} h={33} fill={['#5f7f92', '#4f6b5c', '#7a6a55', '#54617d'][i]!} />
          {i === 0 && <path d="M0 33V20h14v-8h16v10h25v11z" fill="#2b3d48" />}
          {i === 1 && <path d="M0 33l20-18h12l23 18z" fill="#2e4437" />}
          {i === 2 && <path d="M8 33V9h16v24M32 33V14h14v19" stroke="#3f3427" strokeWidth={3} fill="none" />}
          {i === 3 && <><Box x={6} y={18} w={20} h={9} r={3} fill="#26304a" /><Box x={31} y={16} w={19} h={11} r={3} fill="#8c96b5" /></>}
        </g>
      )
    })}
    <circle cx={90} cy={-27.5} r={2.2} fill="#7fe3a6" />
    {/* the camera itself, looking down from the wall */}
    <Box x={-98} y={-128} w={7} h={34} r={2} fill={C.steel3} />
    <path d="M-92-112h16" stroke={C.steel3} strokeWidth={7} />
    <g transform="translate(-66 -106) rotate(18)">
      <Box x={-20} y={-12} w={44} h={22} r={7} fill={C.white} />
      <Box x={-20} y={0} w={44} h={10} r={5} fill={C.white2} />
      <Box x={20} y={-10} w={9} h={18} r={3} fill={C.black} />
      <circle cx={25} cy={-1} r={3} fill={C.water} />
      <Box x={-24} y={-16} w={54} h={5} r={2} fill={C.steel2} />
    </g>
  </>
)

const Barrier = () => (
  <>
    <Box x={-96} y={-8} w={44} h={8} r={2} fill={C.iron2} />
    <Box x={-90} y={-72} w={32} h={66} r={4} fill={C.yellow} />
    <Box x={-68} y={-72} w={10} h={66} r={4} fill={C.yellow2} />
    <Box x={-86} y={-40} w={14} h={20} r={2} fill={C.black} o={0.75} />
    <circle cx={-74} cy={-80} r={6} fill={C.red} />
    <Box x={-78} y={-76} w={8} h={5} fill={C.iron} />
    <Box x={84} y={-46} w={8} h={46} fill={C.iron} />
    <Box x={80} y={-50} w={16} h={6} r={2} fill={C.iron2} />
    <g transform="translate(-72 -58) rotate(-1.5)">
      <Box x={-16} y={-7} w={26} h={14} r={4} fill={C.iron2} />
      <Box x={4} y={-5} w={162} h={10} r={3} fill={C.white} />
      {repeat(6, (i) => <path key={i} d={`M${14 + i * 26}-5h11l-6 10h-11z`} fill={C.red} />)}
    </g>
  </>
)

const Solar = () => (
  <>
    {[-68, 0, 68].map((x) => (
      <g key={x} transform={`translate(${x} 0)`}>
        <path d="M-20-24V0M16-62V0M-20-10h36" fill="none" stroke={C.steel3} strokeWidth={4.5} />
        <path d="M-36-20l24-68h42l-24 68z" fill={C.blue3} />
        <path d="M-36-20l24-68h42l-24 68z" fill="none" stroke={C.steel} strokeWidth={3} strokeLinejoin="round" />
        <path d="M-28-42h42M-20-65h42M-15-20l24-68M-1-20" stroke="#8ea6e6" strokeWidth={1.6} opacity={0.7} />
        <path d="M-9-84l-20 58 14 1 19-59z" fill="#fff" opacity={0.13} />
      </g>
    ))}
    <Box x={-104} y={-3} w={208} h={3} fill={C.iron} />
  </>
)

const Aircon = () => (
  <>
    <path d="M-58-8v8M58-8v8" stroke={C.iron2} strokeWidth={10} />
    <Box x={-76} y={-96} w={152} h={90} r={5} fill={C.white} />
    <Box x={-76} y={-16} w={152} h={10} r={4} fill={C.white2} />
    <circle cx={-24} cy={-54} r={36} fill={C.iron2} />
    {[0, 90, 180, 270].map((a) => <path key={a} d="M-24-54c4-14 16-26 26-22-2 12-12 22-26 22z" fill={C.steel2} transform={`rotate(${a} -24 -54)`} />)}
    <circle cx={-24} cy={-54} r={7} fill={C.steel} />
    {[36, 26, 16].map((r) => <circle key={r} cx={-24} cy={-54} r={r} fill="none" stroke={C.white2} strokeWidth={1.6} opacity={0.75} />)}
    {repeat(8, (i) => <Box key={i} x={26} y={-86 + i * 8} w={40} h={3.5} r={1.7} fill={C.steel2} />)}
    <path d="M76-30h12a8 8 0 0 1 8 8V0" fill="none" stroke={C.black} strokeWidth={6} />
  </>
)

const Other = () => (
  <>
    <Box x={-84} y={-9} w={168} h={9} r={2} fill={C.iron2} />
    <Box x={-76} y={-74} w={100} h={66} r={6} fill={C.blue} />
    <path d="M-76-26H24v12a6 6 0 0 1-6 6H-70a6 6 0 0 1-6-6z" fill={C.blue2} />
    <Lines d="M-64-60h34M-64-50h34M-64-40h34" stroke="#fff" w={3} o={0.35} />
    <Clock x={2} y={-52} r={13} />
    <g transform="translate(54 -44)">
      {repeat(8, (i) => <Box key={i} x={-6} y={-36} w={12} h={14} r={2} fill={C.steel3} />)}
      {repeat(8, (i) => <rect key={i} x={-6} y={-36} width={12} height={16} rx={2} fill={C.steel3} transform={`rotate(${i * 45})`} />)}
      <circle r={27} fill={C.steel2} />
      <circle r={12} fill={C.iron2} />
    </g>
    <Box x={-60} y={-86} w={22} h={13} r={3} fill={C.blue3} />
  </>
)

const drawings: Record<AssetKind, () => ReactNode> = { pump: Pump, lift: Lift, dg: Generator, stp: Sewage, wtp: Softener, transformer: Transformer, panel: Panel, fire: Fire, pool: Pool, cctv: Cameras, gate: Barrier, solar: Solar, hvac: Aircon, other: Other }

/** One machine, to stand inside a larger drawing. */
export const MachineArt = memo(function MachineArt({ kind }: { kind: AssetKind }) {
  const Drawing = drawings[kind]
  return <Drawing />
})

/** One machine on its own. `height` is that of the tallest of them, so a row of them keeps its floor. */
export function MachinePicture({ kind, height = 96, className }: { kind: AssetKind; height?: number; className?: string }) {
  return (
    <svg viewBox="-106 -134 212 136" height={height} width={(height * 212) / 136} className={className} aria-hidden>
      <MachineArt kind={kind} />
    </svg>
  )
}
