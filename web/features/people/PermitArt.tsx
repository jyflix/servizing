import { memo } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import type { PermitKind } from '@shared/security'
import { shade } from '@/art/light'
import { Walker } from '@/art/parts'
import { useSociety } from '@/app/me'
import { dayNight } from '@/lib/dayNight'

const day = (light: string, dark: string) => ({ fill: dayNight(light, dark) })

/** What the day will look like: the truck coming in or going out, the ladder, the sofa on its way. */
export const PermitArt = memo(function PermitArt({ kind, className }: { kind: PermitKind; className?: string }) {
  const accent = TREES[useSociety().tree as TreeId].bloom
  return (
    <svg viewBox="0 0 168 92" className={className} preserveAspectRatio="xMidYMax slice" aria-hidden>
      <rect width={168} height={92} style={day('#dfe8f7', '#1a2438')} />
      <rect y={78} width={168} height={14} style={day('#b9c4b5', '#2c3732')} />
      <rect y={77} width={168} height={2} style={day('#93a08f', '#1f2925')} />
      <g transform="translate(0 79)">
        {kind === 'move_in' && <><Block x={122} accent={accent} /><Truck x={8} /></>}
        {kind === 'move_out' && <><Block x={-4} accent={accent} /><Truck x={50} /></>}
        {kind === 'renovation' && <Works accent={accent} />}
        {kind === 'goods_out' && <Carried />}
      </g>
    </svg>
  )
})

const Block = ({ x, accent }: { x: number; accent: string }) => (
  <g transform={`translate(${x} 0)`}>
    <rect y={-84} width={50} height={84} style={day('#fff8ea', '#46557f')} />
    <rect x={36} y={-84} width={14} height={84} style={day('#e2dbcb', '#334069')} />
    <rect x={21} y={-84} width={4.5} height={84} fill={accent} />
    {[0, 1, 2].map((r) => [6, 29].map((wx) => <rect key={`${r}${wx}`} x={wx} y={-77 + r * 19} width={11} height={10} style={day('#8db3d3', '#ffcf6b')} />))}
    <path d="M8 0v-17h12V0z" style={day('#6d7a83', '#141d33')} />
  </g>
)

/** The little truck every Indian family moves house in, with the cupboard, the mattress and the plant on it. */
const Truck = ({ x }: { x: number }) => (
  <g transform={`translate(${x} 0)`}>
    <ellipse cx={55} cy={0.5} rx={54} ry={2.6} fill="#000" opacity={0.16} />
    <rect x={8} y={-58} width={20} height={36} rx={1.5} fill="#8b5730" />
    <path d="M18-57v34" stroke="#6b4023" strokeWidth={1.2} />
    <circle cx={16} cy={-41} r={0.9} fill="#f0d690" />
    <circle cx={20} cy={-41} r={0.9} fill="#f0d690" />
    <rect x={29} y={-50} width={7} height={29} rx={2.5} fill="#f1ece0" />
    <path d="M29-44h7M29-37h7M29-30h7" stroke="#c9beaa" strokeWidth={1} />
    <path d="M38-22v-15c0-3 2-5 5-5h11c3 0 5 2 5 5v15z" fill="#c2553a" />
    <path d="M36-22v-8c0-2 4-2 4 0v3h17v-3c0-2 4-2 4 0v8z" fill="#a8432b" />
    <path d="M62-22l1.500-9h7l1.500 9z" fill="#d98a4e" />
    <path d="M67-31c-5-3-6-8-4-12 2 2 3 4 3.500 7 .3-5 2-8 5-10 .8 4-.2 8-3 11 1.600-2 3.600-3 6-3-.6 4-3.500 7-7.500 7z" fill="#3f8a4e" />
    <rect x={4} y={-24} width={71} height={15} fill="#1d3ba8" />
    <path d="M4-19.500h71M4-14.500h71" stroke="#3a5bdb" strokeWidth={1.3} />
    <rect x={3} y={-25} width={73} height={2.4} fill="#152c80" />
    <path d="M78-9v-27c0-2.500 1.500-4 4-4h10c2 0 3.500 1 4.500 2.700L103-25l5 1.800c1.500.5 2.300 1.600 2.300 3.200v11z" fill="#f5b51b" />
    <path d="M83-36h8.500c.9 0 1.600.4 2.100 1.200l4.900 8.800H83z" fill="#33475c" />
    <path d="M83-36h4l-3 10h-1z" fill="#5c7690" />
    <rect x={106} y={-17} width={4.500} height={4} rx={1.2} fill="#fff3c4" />
    <rect x={2} y={-9.500} width={109} height={3.600} fill="#2b3138" />
    {[24, 92].map((c) => <g key={c} transform={`translate(${c} -6.500)`}><circle r={8} fill="#1f2328" /><circle r={3.4} fill="#aeb6bf" /></g>)}
  </g>
)

const Works = ({ accent }: { accent: string }) => (
  <g>
    <rect x={20} y={-70} width={96} height={70} style={day('#f7f0e2', '#3a4653')} />
    <path d="M20-70h58c-3 9 3 15 0 26s-4 20-1 44H20z" fill={accent} opacity={0.82} />
    <path d="M20-70h58c-3 9 3 15 0 26s-4 20-1 44H67c-4-24-1-34 1-44s-2-17 1-26z" fill={shade(accent, 0.18)} opacity={0.6} />
    <g stroke="#b9824d" strokeWidth={3} strokeLinecap="round" fill="none"><path d="M92-1l13-58M124-1l-13-58" /><path d="M94.500-11h27M97-23h22M99.500-35h17M102-47h12" strokeWidth={2.400} /></g>
    <rect x={102} y={-62} width={13} height={4} rx={1.5} fill="#8b5730" />
    <g transform="translate(78 -52) rotate(8)"><rect x={-4} y={-13} width={9} height={26} rx={3} fill="#f4f1ea" /><rect x={-4} y={-13} width={9} height={26} rx={3} fill={accent} opacity={0.35} /><path d="M5 0h6v13" stroke="#6d757c" strokeWidth={2} fill="none" /><rect x={9} y={12} width={4.500} height={13} rx={2} fill="#c22e1d" /></g>
    <g transform="translate(140 0)"><path d="M-9-17h18L7 0H-7z" fill="#dfe4e6" /><path d="M2-17h7L7 0H1z" fill="#c1c8cb" /><ellipse cy={-17} rx={9} ry={2.6} fill={accent} /><path d="M-9-17c1-9 17-9 18 0" fill="none" stroke="#8f979d" strokeWidth={1.2} /></g>
    <g fill="#b5532c"><rect x={3} y={-6} width={13} height={6} /><rect x={17} y={-6} width={13} height={6} /><rect x={9} y={-12.500} width={13} height={6} /></g>
    <g fill="#8e3f1f"><rect x={3} y={-1.200} width={27} height={1.2} /><rect x={9} y={-7.700} width={13} height={1.2} /></g>
  </g>
)

const Carried = () => (
  <g>
    <g transform="translate(34 0) scale(1.500)"><Walker shirt="#3b6ea8" vest /></g>
    <g transform="translate(130 0) scale(1.500)"><Walker shirt="#b36a00" skinTone={2} /></g>
    <g transform="translate(82 -20)">
      <path d="M-36-6v-13c0-5 3-8 8-8h56c5 0 8 3 8 8v13z" fill="#1c8a6b" />
      <path d="M-28-6v-9c0-2 1.500-3.500 3.500-3.500H-1.500V-6zM1.500-6v-12.500h23c2 0 3.500 1.500 3.500 3.500v9z" fill="#27a681" />
      <path d="M-44 6v-14c0-6 9-6 9 0v5h70v-5c0-6 9-6 9 0V6z" fill="#167357" />
      <rect x={-41} y={6} width={4} height={5} fill="#5b3519" /><rect x={37} y={6} width={4} height={5} fill="#5b3519" />
    </g>
  </g>
)
