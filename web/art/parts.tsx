import { motion } from 'motion/react'
import { memo, type ReactNode } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { spring } from '@/motion/tokens'
import { shade, steady, tint, type Light } from './light'

/** Everything is drawn from its base line: y = 0 is the ground, and negative y goes up. */

export interface TowerProps {
  x: number
  floors: number
  perFloor: number
  light: Light
  /** Colour of the bands that make one society's buildings its own. */
  accent: string
  cell?: number
  seed?: number
  /** Lights a window: a colour, true for lamplight, or false for dark glass. */
  window?: (floor: number, place: number) => string | boolean
  home?: { floor: number; place: number }
  name?: string
  faint?: boolean
}

export const towerWidth = (perFloor: number, cell = 14): number => perFloor * cell + cell * 0.9
export const towerHeight = (floors: number, cell = 14): number => floors * cell * 0.98 + cell * 2.1

/** One building: stilt parking at the bottom, a flat behind every window, a water tank on the roof. */
export const Tower = memo(function Tower({ x, floors, perFloor, light, accent, cell = 14, seed = 1, window: win, home, name, faint }: TowerProps) {
  const w = towerWidth(perFloor, cell)
  const row = cell * 0.98
  const stilt = cell * 1.05
  const top = -(floors * row + stilt)
  const pad = cell * 0.45
  const side = Math.min(w * 0.26, cell * 1.5)
  const glassW = cell * 0.62
  const glassH = row * 0.56
  const mid = Math.floor(perFloor / 2)
  return (
    <g transform={`translate(${x} 0)`} opacity={faint ? 0.55 : 1}>
      {/* roof: lift room and the black tank every Indian roof has */}
      <rect x={w * 0.56} y={top - cell * 0.85} width={cell * 1.5} height={cell * 0.9} fill={light.wallShade} />
      <rect x={w * 0.56} y={top - cell * 0.85} width={cell * 0.8} height={cell * 0.9} fill={light.wall} />
      <g transform={`translate(${w * 0.2} ${top})`}>
        <rect x={0} y={-cell * 0.78} width={cell * 0.95} height={cell * 0.62} rx={cell * 0.14} fill={light.dark ? '#0d1220' : '#2b2f36'} />
        <rect x={cell * 0.08} y={-cell * 0.18} width={cell * 0.12} height={cell * 0.18} fill={light.trim} />
        <rect x={cell * 0.75} y={-cell * 0.18} width={cell * 0.12} height={cell * 0.18} fill={light.trim} />
      </g>
      {/* body */}
      <rect x={0} y={top} width={w} height={floors * row + stilt * 0.18} fill={light.wall} />
      <rect x={w - side} y={top} width={side} height={floors * row + stilt * 0.18} fill={light.wallShade} />
      <rect x={-cell * 0.12} y={top - cell * 0.14} width={w + cell * 0.24} height={cell * 0.24} fill={light.trim} />
      {/* the society's colour runs up the stair core */}
      <rect x={pad + mid * cell - cell * 0.14} y={top + cell * 0.1} width={cell * 0.28} height={floors * row - cell * 0.02} fill={accent} />
      {/* stilts */}
      {Array.from({ length: perFloor + 1 }, (_, i) => (
        <rect key={i} x={i * ((w - cell * 0.3) / perFloor)} y={-stilt} width={cell * 0.3} height={stilt} fill={i > perFloor * 0.72 ? light.wallShade : light.wall} />
      ))}
      <rect x={cell * 0.3} y={-stilt * 0.86} width={w - cell * 0.6} height={stilt * 0.86} fill={light.dark ? '#0b1020' : '#4b4f57'} opacity={0.55} />
      {Array.from({ length: floors }, (_, f) =>
        Array.from({ length: perFloor }, (_, p) => {
          const floor = f + 1
          const place = p + 1
          const isHome = home?.floor === floor && home.place === place
          const lit = isHome ? true : win ? win(floor, place) : steady(seed * 97 + floor * 13 + place * 7) < light.glow
          const wx = pad + p * cell + (cell - glassW) / 2 + (p >= mid ? cell * 0.09 : -cell * 0.09)
          const wy = -(stilt + (f + 1) * row) + row * 0.2
          const inShade = wx + glassW / 2 > w - side
          return (
            <g key={`${f}-${p}`}>
              <rect x={wx} y={wy} width={glassW} height={glassH} fill={typeof lit === 'string' ? lit : lit ? light.lit : inShade ? light.glassShade : light.glass} />
              {/* balcony slab */}
              <rect x={wx - cell * 0.08} y={wy + glassH} width={glassW + cell * 0.16} height={cell * 0.1} fill={inShade ? shade(light.wallShade, 0.12) : light.trim} />
            </g>
          )
        }),
      )}
      {name && (
        <text x={(w - side) / 2} y={-stilt * 0.24} textAnchor="middle" fontSize={cell * 0.62} fontWeight={800} fill="#fff" style={{ fontStretch: '85%' }}>
          {name}
        </text>
      )}
    </g>
  )
})

/** Where the middle of a flat's window is, for pinning things to it. */
export function windowAt(floor: number, place: number, perFloor: number, cell = 14): { x: number; y: number } {
  const row = cell * 0.98
  return { x: cell * 0.45 + (place - 1) * cell + cell / 2 + (place - 1 >= Math.floor(perFloor / 2) ? cell * 0.09 : -cell * 0.09), y: -(cell * 1.05 + floor * row) + row * 0.48 }
}

/** A tree in blossom. Each society has its own kind. */
export const Tree = memo(function Tree({ x, kind, size = 1, light, seed = 1, sway = true }: { x: number; kind: TreeId; size?: number; light: Light; seed?: number; sway?: boolean }) {
  const { bloom, leaf } = TREES[kind]
  const dim = light.dark ? 0.42 : 0
  const l = shade(leaf, dim)
  const b = shade(bloom, dim * 0.75)
  const blobs = [[-15, -42, 13], [2, -52, 16], [17, -41, 12.5], [0, -37, 14]] as const
  const flowers = Array.from({ length: 15 }, (_, i) => {
    const a = steady(seed * 31 + i * 3.7) * Math.PI * 2
    const r = Math.sqrt(steady(seed * 17 + i * 9.1)) * 23
    return [Math.cos(a) * r * 1.05, -45 + Math.sin(a) * r * 0.72, 2.6 + steady(seed + i) * 2.4] as const
  })
  return (
    <g transform={`translate(${x} 0) scale(${size})`}>
      <ellipse cx={2} cy={0} rx={17} ry={2.6} fill="#000" opacity={0.14} />
      <path d="M-3 0C-1.6-12-2.4-20-7-31l3.6 1.4C-2-24-.6-21 .4-18 1-24 3.6-29 8.5-33l1.6 2.2C5-25 3.6-14 4 0z" fill={light.dark ? '#33261f' : '#7a5a45'} />
      <g style={sway ? { transformOrigin: '0px -8px', transformBox: 'view-box', animation: `sway ${5 + steady(seed) * 3}s ease-in-out infinite` } : undefined}>
        {blobs.map(([cx, cy, r], i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill={i === 3 ? shade(l, light.leafShade) : l} />
        ))}
        <path d="M-27-39c4 9 14 13 27 12 13 1 24-4 29-13-1 13-12 19-28 19S-27-27-27-39z" fill={shade(l, light.leafShade + 0.08)} />
        {flowers.map(([cx, cy, r], i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill={i % 4 === 0 ? tint(b, light.dark ? 0.06 : 0.28) : b} />
        ))}
      </g>
    </g>
  )
})

/** The guard's cabin, with somebody in it. */
export const Cabin = memo(function Cabin({ x, light, accent = '#1d3ba8', manned = true }: { x: number; light: Light; accent?: string; manned?: boolean }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <rect x={0} y={-43} width={36} height={43} fill={light.wall} />
      <rect x={27} y={-43} width={9} height={43} fill={light.wallShade} />
      <rect x={0} y={-13} width={36} height={13} fill={shade(accent, light.dark ? 0.35 : 0)} />
      <rect x={27} y={-13} width={9} height={13} fill={shade(accent, light.dark ? 0.5 : 0.22)} />
      <rect x={4.5} y={-35} width={20} height={16} fill={light.dark ? light.lit : light.glass} />
      {manned && (
        <g>
          <path d="M8.5-19v-4.2c0-2.4 2-4 5-4s5 1.6 5 4V-19z" fill={light.dark ? '#26335d' : '#33415c'} />
          <circle cx={13.5} cy={-29.6} r={3.1} fill="#a9744f" />
          <path d="M10-30.6c.3-2.6 1.8-3.6 3.6-3.6s3.2 1 3.4 3.6l1.6.4v.9H9.6z" fill={light.dark ? '#1b2447' : '#25324d'} />
        </g>
      )}
      <rect x={3.5} y={-19} width={22} height={1.8} fill={light.trim} />
      <path d="M-5-43l3-6.5h39l5 6.5z" fill={shade(accent, light.dark ? 0.3 : 0)} />
      <path d="M28-43v-6.5h9l5 6.5z" fill={shade(accent, light.dark ? 0.46 : 0.2)} />
    </g>
  )
})

/** The boom barrier: down, waiting, or up. The arm is heavy and settles once at the top. */
export function Barrier({ x, length = 52, open, tone, light, height = 24 }: { x: number; length?: number; open: boolean; tone: 'red' | 'amber' | 'green'; light: Light; height?: number }) {
  const lamp = { red: '#ff5a43', amber: '#ffc430', green: '#4be08a' }[tone]
  return (
    <g transform={`translate(${x} 0)`}>
      <motion.g initial={false} animate={{ rotate: open ? 74 : 0 }} transition={spring.barrier} style={{ originX: length / (length + 4), originY: 0.5 }}>
        <Stripes x={-length} y={-height - 2.4} width={length + 4} height={4.8} />
        <circle cx={-length + 3} cy={-height} r={2} fill={lamp} />
      </motion.g>
      <rect x={-4.5} y={-height - 5} width={11} height={height + 5} rx={1.6} fill={light.dark ? '#c98d1c' : '#f5b51b'} />
      <rect x={2.6} y={-height - 5} width={3.9} height={height + 5} rx={1.6} fill={light.dark ? '#9a6a12' : '#cf9410'} />
      <circle cx={0.8} cy={-height - 8} r={3} fill={lamp} />
      {tone !== 'red' && <circle cx={0.8} cy={-height - 8} r={3} fill={lamp} style={{ transformOrigin: `0.8px ${-height - 8}px`, transformBox: 'view-box' }} className="animate-lamp" />}
    </g>
  )
}
/** Red and white, cut on the slant. */
export function Stripes({ x, y, width, height, id }: { x: number; y: number; width: number; height: number; id?: string }) {
  const step = height * 2.1
  const n = Math.ceil(width / step) + 1
  const key = id ?? `s${Math.round(width)}${Math.round(height * 10)}${Math.round(x)}`
  return (
    <g transform={`translate(${x} ${y})`}>
      <clipPath id={key}>
        <rect width={width} height={height} rx={height * 0.32} />
      </clipPath>
      <g clipPath={`url(#${key})`}>
        <rect width={width} height={height} fill="#fff" />
        {Array.from({ length: n }, (_, i) => (
          <path key={i} d={`M${i * step} ${height}l${height * 0.72} ${-height}h${step * 0.5}l${-height * 0.72} ${height}z`} fill="#d3301d" />
        ))}
        <rect y={height * 0.66} width={width} height={height * 0.34} fill="#000" opacity={0.14} />
      </g>
    </g>
  )
}

const skin = ['#a9744f', '#c18e66', '#8a5a3c', '#d3a37c'] as const

/** Someone on foot, side on, walking right. */
export function Walker({ shirt, trouser = '#3b4660', bag, vest, skinTone = 0, walking, small }: { shirt: string; trouser?: string; bag?: 'gift' | 'tools' | 'school'; vest?: boolean; skinTone?: number; walking?: boolean; small?: boolean }) {
  const s = skin[skinTone % skin.length]!
  const leg = (delay: string): React.CSSProperties => (walking ? { transformOrigin: '0px -15px', transformBox: 'view-box', animation: `stride 0.62s ease-in-out ${delay} infinite alternate` } : {})
  return (
    <g transform={small ? 'scale(0.72)' : undefined}>
      <ellipse cx={0} cy={0} rx={9} ry={1.6} fill="#000" opacity={0.16} />
      <g style={walking ? { animation: 'bob 0.62s ease-in-out infinite' } : undefined}>
        <path d="M-1.6-16h3.8L3.4-1.4H-.4z" fill={shade(trouser, 0.22)} style={leg('-0.62s')} />
        <path d="M-2.4-16h3.8L1.8-1.4H-2z" fill={trouser} style={leg('0s')} />
        <path d="M-4.6-14.5c-.4-6 .2-11.5 1.6-13.2C-2-29 2.6-29 3.8-27.7c1.5 1.7 1.8 7.2 1.4 13.2z" fill={shirt} />
        {vest && (
          <>
            <path d="M-4.5-14.5c-.3-5.4.1-10.6 1.3-12.7h1.6v12.7zM1.6-27.2h1.9c1.4 2.1 1.7 7.3 1.4 12.7H1.6z" fill="#f59a1b" />
            <path d="M-4.6-20.2H5.1v1.7H-4.6z" fill="#fff6d8" />
          </>
        )}
        <path d="M-.2-26c-1.4 3-1.6 6.6-.6 10.4l2.4-.4c-.6-3.4-.4-6.4.6-9.2z" fill={shade(shirt, 0.16)} />
        <circle cx={0.6} cy={-32.6} r={4.3} fill={s} />
        <path d="M-3.9-32.2c-.5-3.6 1.6-5.8 4.6-5.8 2.6 0 4.2 1.6 4.2 3.6-2.4.4-4-.2-5-1.2-.6 1.8-1.8 3-3.8 3.4z" fill="#241b17" />
        {bag === 'gift' && (
          <g>
            <rect x={2} y={-19} width={8} height={7} rx={1} fill="#c22e1d" />
            <path d="M5.4-19h1.4v7H5.4zM2-16.2h8v1.3H2z" fill="#ffd98a" />
          </g>
        )}
        {bag === 'tools' && (
          <g>
            <path d="M3-12.4v-1.8h5v1.8" fill="none" stroke="#5b2016" strokeWidth={1.2} />
            <rect x={0.4} y={-12.4} width={10.4} height={6.4} rx={1} fill="#c22e1d" />
            <rect x={0.4} y={-10} width={10.4} height={1.2} fill="#8e1d10" />
          </g>
        )}
        {bag === 'school' && <rect x={-7.8} y={-27} width={5} height={10} rx={2} fill="#1d3ba8" />}
      </g>
    </g>
  )
}

/** A rider on a scooter, facing right, with a delivery box when there is one. */
export function Scooter({ box, helmet = '#c22e1d', shirt = '#3b6ea8', moving }: { box?: string; helmet?: string; shirt?: string; moving?: boolean }) {
  const wheel = (cx: number) => (
    <g transform={`translate(${cx} -6)`}>
      <circle r={6} fill="#22262d" />
      <g style={moving ? { animation: 'spin 0.6s linear infinite', transformOrigin: '0px 0px', transformBox: 'view-box' } : undefined}>
        <circle r={2.6} fill="#aeb6bf" />
        <path d="M-2.6 0h5.2M0-2.6v5.2" stroke="#5c646e" strokeWidth={0.8} />
      </g>
    </g>
  )
  return (
    <g>
      <ellipse cx={1} cy={0} rx={27} ry={2} fill="#000" opacity={0.17} />
      {wheel(-16)}
      {wheel(18)}
      <g style={moving ? { animation: 'bob 0.36s ease-in-out infinite' } : undefined}>
        {/* body */}
        <path d="M-23-10c.6-6.6 5-9.4 11-9.4H-1l3 8.4h9.4L15-24.6h2.6L20.6-9l-3.4.6c-2-2.2-4.6-2.4-6.6.4H-6.6C-9-13.4-20-14-23-10z" fill="#e8ecef" />
        <path d="M-23-10c.6-6.6 5-9.4 11-9.4H-3.4C-9.6-18-13-14.6-13.6-11.6c-4-1.2-7.6-.6-9.4 1.6z" fill={shade('#e8ecef', 0.14)} />
        <path d="M14.4-26.6h6.6M16.6-25l1.6 4" stroke="#33383f" strokeWidth={1.7} strokeLinecap="round" />
        <rect x={-13} y={-22} width={13} height={3} rx={1.5} fill="#33383f" />
        {/* rider */}
        <path d="M-7.4-21.6c4 .4 8.4.4 11 1.4l1 9.6h-3l-1.6-6.6-8-.6z" fill="#39435c" />
        <path d="M-9-21c-1.4-7 .2-13.6 3.8-14.6 3-.8 5.4 1 6 4.4L2-21.2z" fill={shirt} />
        <path d="M-2.4-32.4l8.4 5.6 8.6-.6-.2-2.4-7.4.2-6.6-5z" fill={shade(shirt, 0.16)} />
        <circle cx={-1.4} cy={-40.4} r={5.4} fill={helmet} />
        <path d="M-.4-42.4c2.2-.4 4 .6 4.2 2.6l-.2 2.4-3.8.2z" fill="#22303f" />
        {box && (
          <g>
            <rect x={-27} y={-40} width={16.4} height={16.6} rx={1.8} fill={box} />
            <rect x={-27} y={-40} width={5} height={16.6} rx={1.8} fill={shade(box, 0.2)} />
            <path d="M-19.6-34.6h6M-19.6-31.6h4" stroke="#fff" strokeWidth={1.5} strokeLinecap="round" opacity={0.85} />
          </g>
        )}
      </g>
    </g>
  )
}

/** A small hatchback facing right. */
export function CarSide({ colour = '#f4f5f2', cab, moving }: { colour?: string; cab?: boolean; moving?: boolean }) {
  const wheel = (cx: number) => (
    <g transform={`translate(${cx} -6)`}>
      <circle r={6.2} fill="#22262d" />
      <g style={moving ? { animation: 'spin 0.5s linear infinite', transformOrigin: '0px 0px', transformBox: 'view-box' } : undefined}>
        <circle r={3} fill="#c3cad1" />
        <path d="M-3 0h6M0-3v6" stroke="#727b85" strokeWidth={0.8} />
      </g>
    </g>
  )
  return (
    <g>
      <ellipse cx={0} cy={0} rx={38} ry={2.4} fill="#000" opacity={0.18} />
      <path d="M-34-7c-1.4-7 .2-12 5-13.4L-19-32c1.4-1.6 3.4-2.4 6-2.4H7c3 0 5.4 1 7.4 3.2L24.6-20c7 .8 10 3.4 10.4 8.4l.2 4.6z" fill={colour} />
      <path d="M-34-7c-.8-3.4-.8-6-.2-8.2h69L35.2-7z" fill={shade(colour, 0.14)} />
      <path d="M-20-20.6L-13.4-30c.6-.8 1.6-1.2 2.8-1.2h7.4v10.6zM-.4-31.2H6.4c2 0 3.8.8 5.2 2.2l7.6 8.4H-.4z" fill="#33475c" />
      <path d="M-20-20.6L-13.4-30c.6-.8 1.6-1.2 2.8-1.2h2L-15-20.6z" fill="#5c7690" />
      {cab && <rect x={-7} y={-38.4} width={13} height={4.4} rx={1.4} fill="#f5b51b" />}
      <rect x={31} y={-15.4} width={4.2} height={3.4} rx={1.2} fill="#ffe08a" />
      <rect x={-34.6} y={-15.4} width={3} height={3.6} rx={1} fill="#d3301d" />
      {wheel(-20)}
      {wheel(21)}
    </g>
  )
}

/** A parcel, or a small stack of them. */
export function Boxes({ n }: { n: number }) {
  const spots = [[0, 0, 13, 10], [11, 0, 10, 8], [3, -10, 11, 8]] as const
  return (
    <g>
      {spots.slice(0, Math.min(3, n)).map(([x, y, w, h], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <rect y={-h} width={w} height={h} rx={0.8} fill="#c99a62" />
          <rect x={w * 0.7} y={-h} width={w * 0.3} height={h} rx={0.8} fill="#a87a45" />
          <rect x={w * 0.36} y={-h} width={w * 0.16} height={h} fill="#e8cf9f" />
        </g>
      ))}
    </g>
  )
}

/** Sun by day, moon by night, crossing left to right. `minutes` is minutes since midnight. */
export function SkyLight({ minutes, width, height, light, between = [0.08 * width, 0.92 * width] }: { minutes: number; width: number; height: number; light: Light; /** Where it may stand, from its rising to its setting. */ between?: readonly [number, number] }) {
  const night = minutes < 330 || minutes >= 1170
  const span = night ? ((minutes + 1440 - 1170) % 1440) / 600 : (minutes - 330) / 840
  const x = between[0] + (between[1] - between[0]) * span
  const y = height * (0.42 - 0.3 * Math.sin(Math.PI * span))
  return night ? (
    <g transform={`translate(${x} ${y})`}>
      <circle r={13} fill="#f2ecd4" />
      <circle cx={-4} cy={-3} r={2.6} fill="#d9d0b0" />
      <circle cx={4} cy={4} r={3.4} fill="#d9d0b0" />
      <circle cx={5} cy={-5} r={1.7} fill="#d9d0b0" />
    </g>
  ) : (
    <g transform={`translate(${x} ${y})`}>
      <circle r={25} fill={light.dark ? '#ffd0a0' : '#fff6d8'} opacity={0.3} />
      <circle r={14.5} fill={light.dark ? '#ffbf7a' : '#ffe9a6'} />
    </g>
  )
}

export function Cloud({ y, scale = 1, seconds = 90, delay = 0, light, width }: { y: number; scale?: number; seconds?: number; delay?: number; light: Light; width: number }) {
  return (
    <g style={{ animation: `cloud ${seconds}s linear ${-delay}s infinite`, ['--far' as string]: `${width + 90}px` }}>
      <path transform={`translate(0 ${y}) scale(${scale})`} d="M8 20c-6 0-9-3.4-9-7.4C-1 8.400 2.600 5.600 6.600 5.800 8 1.600 11.800-.8 16.200-.8c5 0 8.600 3 9.800 7C27.200 5.400 28.600 5 30.400 5c4.600 0 8 3.200 8 7.600 0 4.200-3.400 7.400-8.600 7.400z" fill={light.dark ? '#ffffff' : '#ffffff'} opacity={light.dark ? 0.1 : 0.75} />
    </g>
  )
}

export const Stars = memo(function Stars({ width, height }: { width: number; height: number }) {
  return (
    <g fill="#fff">
      {Array.from({ length: Math.round(width / 11) }, (_, i) => (
        <circle key={i} cx={steady(i * 3.3) * width} cy={steady(i * 7.7) * height * 0.6} r={0.5 + steady(i * 1.9) * 0.8} opacity={0.7} style={i % 5 === 0 ? { animation: `twinkle ${2.4 + steady(i) * 3}s ease-in-out infinite` } : undefined} />
      ))}
    </g>
  )
})

export function Sky({ id, light, width, height }: { id: string; light: Light; width: number; height: number }) {
  return (
    <>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={light.sky[0]} />
        <stop offset="0.62" stopColor={light.sky[1]} />
        <stop offset="1" stopColor={light.sky[2]} />
      </linearGradient>
      <rect width={width} height={height} fill={`url(#${id})`} />
    </>
  )
}

/** Distant buildings, for depth. */
export const FarCity = memo(function FarCity({ width, base, light, seed = 3 }: { width: number; base: number; light: Light; seed?: number }) {
  const out: ReactNode[] = []
  let x = -6
  let i = 0
  while (x < width) {
    const w = 16 + steady(seed + i * 2.1) * 24
    const h = 26 + steady(seed + i * 5.3) * 58
    out.push(<rect key={i} x={x} y={base - h} width={w + 0.5} height={h} fill={i % 3 ? light.far : light.mid} opacity={i % 3 ? 0.75 : 0.6} />)
    x += w
    i++
  }
  return <g>{out}</g>
})
