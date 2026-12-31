import type { ReactNode } from 'react'

export type AmenityKind = 'pool' | 'gym' | 'badminton' | 'tennis' | 'squash' | 'table_tennis' | 'basketball' | 'clubhouse' | 'hall' | 'guest_room' | 'theatre' | 'yoga' | 'bbq' | 'library'

const L = ({ d, w = 1.6, c = '#fff', o = 1 }: { d: string; w?: number; c?: string; o?: number }) => <path d={d} fill="none" stroke={c} strokeWidth={w} opacity={o} strokeLinejoin="round" strokeLinecap="round" />

/** Each amenity as an architect draws it: from above. 160 by 100. */
const plans: Record<AmenityKind, { ground: string; art: ReactNode }> = {
  pool: {
    ground: '#dcd6c6',
    art: (
      <>
        <rect x={14} y={14} width={132} height={72} rx={9} fill="#f3efe3" />
        <rect x={19} y={19} width={122} height={62} rx={6} fill="#1f93c4" />
        <rect x={19} y={19} width={122} height={14} rx={6} fill="#167aa8" opacity={0.55} />
        {[34.5, 50, 65.5].map((y) => <L key={y} d={`M23 ${y}h114`} w={1.3} o={0.65} />)}
        <g style={{ animation: 'drift 7s linear infinite' }}><L d="M10 28q6-5 12 0t12 0 12 0M70 43q6-5 12 0t12 0M30 58q6-5 12 0t12 0 12 0M86 73q6-5 12 0t12 0" w={2} o={0.55} /></g>
        <L d="M134 24v10M129 24v10M129 28h5M129 32h5" c="#e8edf0" w={1.8} />
        {[24, 44].map((x) => <rect key={x} x={x} y={87.5} width={14} height={6} rx={2} fill="#e2452b" />)}
        <circle cx={118} cy={91} r={6.500} fill="#f5b51b" /><circle cx={118} cy={91} r={1.400} fill="#7a5300" />
      </>
    ),
  },
  badminton: {
    ground: '#1c6b4b',
    art: (
      <>
        <rect x={16} y={13} width={128} height={74} fill="#26845d" />
        <L d="M18 15h124v70H18zM18 21h124M18 79h124M26 15v70M134 15v70M62 15v70M98 15v70M18 50h44M98 50h44" />
        <L d="M80 9v82" w={2.600} c="#fff" /><circle cx={80} cy={9} r={2.600} fill="#14201a" /><circle cx={80} cy={91} r={2.600} fill="#14201a" />
        <g transform="translate(113 34) rotate(28)"><circle r={3} fill="#fff" /><path d="M-3 0L-6.500 10h13L3 0z" fill="#fff" opacity={0.8} /></g>
      </>
    ),
  },
  tennis: {
    ground: '#2c6a94',
    art: (
      <>
        <rect x={13} y={12} width={134} height={76} fill="#b4552f" />
        <L d="M20 18h120v64H20zM20 27h120M20 73h120M48 27v46M112 27v46M48 50h64M20 50h3M140 50h-3" />
        <L d="M80 11v78" w={2.600} /><circle cx={103} cy={39} r={3.400} fill="#dff05a" />
      </>
    ),
  },
  squash: {
    ground: '#4a3a30',
    art: (
      <>
        <rect x={36} y={10} width={88} height={80} fill="#d7a868" />
        {[24, 38, 52, 66, 80].map((y) => <L key={y} d={`M36 ${y}h88`} c="#c08f50" w={0.8} />)}
        <L d="M36 54h88M80 54v36M36 54v20h20V54M124 54v20h-20V54" c="#c22e1d" w={2} /><rect x={36} y={8} width={88} height={5} fill="#f7f3e9" />
        <circle cx={66} cy={32} r={2.800} fill="#14201a" />
      </>
    ),
  },
  table_tennis: {
    ground: '#b9854f',
    art: (
      <>
        {[18, 36, 54, 72, 90].map((y) => <L key={y} d={`M0 ${y}h160`} c="#a5733f" w={1} />)}
        <rect x={31} y={22} width={100} height={58} rx={2} fill="#000" opacity={0.18} />
        <rect x={28} y={19} width={104} height={58} rx={2} fill="#1d3ba8" /><L d="M31 22h98v52H31zM31 48h98" w={1.400} />
        <L d="M80 14v68" w={2.200} c="#f3efe3" /><circle cx={100} cy={36} r={2.600} fill="#fff" />
        <g transform="translate(24 58) rotate(-30)"><ellipse rx={6.500} ry={7.500} fill="#c22e1d" /><rect x={-1.700} y={7} width={3.400} height={8} rx={1} fill="#7a5a45" /></g>
      </>
    ),
  },
  basketball: {
    ground: '#7a5e4a',
    art: (
      <>
        <rect x={12} y={12} width={136} height={76} fill="#d98f4e" />
        <L d="M16 16h128v68H16zM80 16v68M16 34h27v32H16M144 34h-27v32h27M16 22c44 0 44 56 0 56M144 22c-44 0-44 56 0 56" /><circle cx={80} cy={50} r={11} fill="none" stroke="#fff" strokeWidth={1.600} />
        <circle cx={80} cy={50} r={5} fill="#e2652b" /><L d="M75 50h10M80 45v10" c="#7a2f12" w={0.9} />
      </>
    ),
  },
  gym: {
    ground: '#39424c',
    art: (
      <>
        <rect x={12} y={12} width={136} height={76} rx={3} fill="#4a5560" />
        {[24, 52, 80].map((x) => <g key={x} transform={`translate(${x} 19)`}><rect width={18} height={30} rx={2.500} fill="#14201a" /><rect x={2.500} y={7} width={13} height={20} fill="#2c353d" /><rect y={0} width={18} height={5} rx={1.500} fill="#f5b51b" /></g>)}
        <g transform="translate(26 70)"><rect y={-1.300} width={42} height={2.600} fill="#d7dde2" />{[2, 6, 33, 37].map((x) => <rect key={x} x={x} y={-9} width={3.600} height={18} rx={1} fill="#c22e1d" />)}</g>
        <rect x={112} y={19} width={26} height={11} rx={3} fill="#1d3ba8" /><rect x={119} y={36} width={12} height={40} rx={3} fill="#1d3ba8" />
        <g transform="translate(82 62)">{[0, 11].map((x) => <g key={x} transform={`translate(${x} 0)`}><rect width={6} height={17} rx={1.500} fill="#8a949d" /><rect x={-1} width={8} height={5} rx={1} fill="#14201a" /><rect x={-1} y={12} width={8} height={5} rx={1} fill="#14201a" /></g>)}</g>
      </>
    ),
  },
  yoga: {
    ground: '#cfa06b',
    art: (
      <>
        {[20, 40, 60, 80].map((y) => <L key={y} d={`M0 ${y}h160`} c="#bd8d57" w={1} />)}
        {[['#7c6bc9', 24], ['#1f93c4', 54], ['#e2452b', 84], ['#16803f', 114]].map(([c, x]) => <g key={String(x)}><rect x={Number(x)} y={22} width={20} height={54} rx={2.500} fill={String(c)} /><rect x={Number(x)} y={22} width={20} height={5} rx={2.500} fill="#fff" opacity={0.35} /></g>)}
      </>
    ),
  },
  clubhouse: {
    ground: '#5d8a4b',
    art: (
      <>
        <rect x={18} y={14} width={124} height={72} rx={2} fill="#efe6d2" /><L d="M18 14h124v72H18zM74 14v44H18M74 58v8M74 76v10M74 40h28M112 40h30" c="#4a5560" w={2.600} />
        <rect x={26} y={22} width={38} height={9} rx={3} fill="#1d3ba8" /><rect x={26} y={34} width={9} height={17} rx={3} fill="#1d3ba8" /><circle cx={51} cy={43} r={6} fill="#b9854f" />
        <rect x={86} y={52} width={40} height={24} rx={2} fill="#16703f" /><rect x={89} y={55} width={34} height={18} rx={1} fill="#1f8a50" /><circle cx={100} cy={64} r={1.800} fill="#fff" /><circle cx={108} cy={61} r={1.800} fill="#c22e1d" />
        <circle cx={92} cy={27} r={5.500} fill="#c98d1c" /><circle cx={124} cy={27} r={5.500} fill="#c98d1c" />
      </>
    ),
  },
  hall: {
    ground: '#8e2f2a',
    art: (
      <>
        <rect x={14} y={12} width={132} height={76} fill="#a93b34" /><rect x={50} y={14} width={60} height={13} rx={2} fill="#f5b51b" /><rect x={54} y={17} width={52} height={7} rx={1.500} fill="#e2652b" />
        {[34, 66, 98, 130].flatMap((x) => [46, 72].map((y) => <g key={`${x}${y}`}>{[0, 60, 120, 180, 240, 300].map((a) => <circle key={a} cx={x - 2 + Math.cos((a * Math.PI) / 180) * 9.500} cy={y + Math.sin((a * Math.PI) / 180) * 9.500} r={2.300} fill="#fbe3c2" />)}<circle cx={x - 2} cy={y} r={6.300} fill="#fffaf0" /></g>))}
      </>
    ),
  },
  guest_room: {
    ground: '#b8a78c',
    art: (
      <>
        <rect x={20} y={12} width={120} height={76} fill="#e9dfc9" /><L d="M20 12h120v76H20zM98 12v34h42" c="#4a5560" w={2.600} />
        <rect x={30} y={24} width={46} height={52} rx={3} fill="#fff" /><rect x={30} y={42} width={46} height={34} rx={3} fill="#1c8aa6" /><rect x={34} y={27} width={17} height={11} rx={3} fill="#dfe8ee" /><rect x={55} y={27} width={17} height={11} rx={3} fill="#dfe8ee" />
        <rect x={108} y={20} width={12} height={16} rx={5} fill="#fff" /><circle cx={130} cy={24} r={4.500} fill="#bcd9e6" /><rect x={96} y={62} width={36} height={14} rx={2} fill="#9a6f42" />
      </>
    ),
  },
  theatre: {
    ground: '#1a1d26',
    art: (
      <>
        <path d="M44 13h72L132 26H28z" fill="#dfe8f5" opacity={0.18} /><rect x={42} y={10} width={76} height={5} rx={1} fill="#eef4ff" />
        {[34, 50, 66, 82].map((y, r) => Array.from({ length: 7 + r }, (_, i) => <rect key={`${y}${i}`} x={80 - (7 + r) * 6.500 + i * 13 + 1.500} y={y} width={10} height={9.500} rx={2.500} fill={(i + r) % 5 === 0 ? '#e2452b' : '#8e2f2a'} />))}
      </>
    ),
  },
  bbq: {
    ground: '#6fa35c',
    art: (
      <>
        <circle cx={80} cy={50} r={37} fill="#d9cdb4" /><circle cx={80} cy={50} r={12} fill="#39424c" /><circle cx={80} cy={50} r={8.500} fill="#e2652b" /><L d="M72 46h16M71 50h18M72 54h16" c="#14201a" w={1.300} />
        {[20, 100, 200, 280].map((a) => <rect key={a} x={-11} y={-4.500} width={22} height={9} rx={3.500} fill="#9a6f42" transform={`translate(${80 + Math.cos((a * Math.PI) / 180) * 26} ${50 + Math.sin((a * Math.PI) / 180) * 26}) rotate(${a + 90})`} />)}
        <circle cx={18} cy={20} r={10} fill="#4c8a42" /><circle cx={143} cy={80} r={12} fill="#4c8a42" />
      </>
    ),
  },
  library: {
    ground: '#6b4f3a',
    art: (
      <>
        <rect x={12} y={12} width={136} height={76} fill="#a98359" />{[16, 76].map((y) => Array.from({ length: 15 }, (_, i) => <rect key={`${y}${i}`} x={17 + i * 8.500} y={y} width={6.500} height={9} fill={['#1d3ba8', '#c22e1d', '#16803f', '#f5b51b', '#efe6d2'][(i * 3 + y) % 5]} />))}
        {[48, 112].map((x) => <g key={x}><rect x={x - 17} y={38} width={34} height={24} rx={3} fill="#efe6d2" /><rect x={x - 9} y={44} width={18} height={12} rx={1} fill="#fff" /><L d={`M${x} 44v12`} c="#c9bfa8" w={1} /><circle cx={x - 22} cy={50} r={4} fill="#1d3ba8" /><circle cx={x + 22} cy={50} r={4} fill="#1d3ba8" /></g>)}
      </>
    ),
  },
}

export function Plan({ kind, className }: { kind: AmenityKind; className?: string }) {
  const p = plans[kind]
  return (
    <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      <rect width={160} height={100} fill={p.ground} />
      {p.art}
    </svg>
  )
}
