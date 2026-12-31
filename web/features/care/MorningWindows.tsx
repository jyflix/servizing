import { motion } from 'motion/react'
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { dayPart, istMinutes } from '@shared/time'
import { lights, seedOf } from '@/art/light'
import { FarCity, Sky, SkyLight, Stars, Tower, towerHeight, towerWidth, Tree, windowAt } from '@/art/parts'
import { cx } from '@/lib/cx'
import { spring } from '@/motion/tokens'

export interface MorningTower {
  name: string
  floors: number
  perFloor: number
  /** Only the homes on the morning list. Every other window is just glass. */
  homes: { id: string; floor: number; place: number; done: boolean }[]
}
const GROUND = 26

/**
 * The society this morning. A lit window is somebody who has said they are fine, a dark one with a ring is somebody who has not.
 * Each tap on a phone upstairs lights one here.
 */
export function MorningWindows({ towers, tree, at, overdue, label, children, className }: { towers: MorningTower[]; tree: TreeId; at: number; overdue: boolean; label: string; children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 390, h: 240 })
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const light = lights[dayPart(at)]
  /** Who had already tapped when the page opened, so only new ones are greeted. */
  const [before] = useState(() => new Set(towers.flatMap((t) => t.homes.filter((h) => h.done).map((h) => h.id))))
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => el.clientWidth && setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const { w, h } = size
  const wide = w > 700
  const gap = 12
  const units = towers.reduce((n, t) => n + t.perFloor + 0.9, 0)
  const room = (wide ? w * 0.56 : w - 32) - gap * (towers.length - 1)
  const floors = Math.max(1, ...towers.map((t) => t.floors))
  const cell = Math.max(4, Math.min(room / units, (h - GROUND - (wide ? 40 : 96)) / (floors + 2.6), 17))
  const inner = units * cell + gap * (towers.length - 1)
  const seed = seedOf(label.slice(0, 8))
  const left = wide ? w - inner - 44 : (w - inner) / 2
  const plots = useMemo(() => {
    let x = left
    return towers.map((t) => {
      const lit = new Map(t.homes.map((m) => [`${m.floor}:${m.place}`, m.done]))
      const plot = { t, x, window: (f: number, p: number) => { const s = lit.get(`${f}:${p}`); return s === undefined ? false : s ? '#ffd35c' : light.dark ? '#05081a' : '#25313d' } }
      x += towerWidth(t.perFloor, cell) + gap
      return plot
    })
  }, [towers, left, cell, light.dark])
  return (
    <div ref={box} className={cx('relative overflow-hidden', light.dark ? 'text-white' : 'text-[#14201a]', className)}>
      <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 size-full" role="img" aria-label={label}>
        <Sky id={`m${id}`} light={light} width={w} height={h - GROUND + 2} />
        {light.dark && <Stars width={w} height={h - GROUND} />}
        {/* Kept clear of the words: between them and the buildings, or in the far corner of a phone. */}
        <g transform={`translate(${w * (wide ? 0.38 : 0.8)} 0)`}><SkyLight minutes={istMinutes(at)} width={w * (wide ? 0.16 : 0.2)} height={h * (wide ? 0.9 : 0.62)} light={light} /></g>
        <FarCity width={w} base={h - GROUND} light={light} seed={seed} />
        <rect y={h - GROUND} width={w} height={GROUND} fill={light.ground} />
        <rect y={h - GROUND} width={w} height={2.5} fill={light.groundEdge} />
        <g transform={`translate(0 ${h - GROUND + 3})`}>
          {wide && [0.05, 0.17, 0.3].map((f, i) => <Tree key={f} x={w * f + 10} kind={tree} size={0.62 + (i % 2) * 0.14} light={light} seed={seed + i} />)}
          {plots.map(({ t, x, window: win }) => <Tower key={t.name} x={x} floors={t.floors} perFloor={t.perFloor} cell={cell} light={light} accent={TREES[tree].bloom} name={t.name.slice(0, 2)} window={win} />)}
          {plots.map(({ t, x }) =>
            t.homes.map((m) => {
              const at = windowAt(m.floor, m.place, t.perFloor, cell)
              if (!m.done) return overdue ? <rect key={m.id} x={x + at.x - cell * 0.4} y={at.y - cell * 0.38} width={cell * 0.8} height={cell * 0.74} rx={cell * 0.12} fill="none" stroke="#ffc430" strokeWidth={Math.max(1.4, cell * 0.14)} /> : null
              return before.has(m.id) ? null : <motion.circle key={m.id} cx={x + at.x} cy={at.y} r={cell} fill="#ffd35c" initial={{ scale: 0.4, opacity: 0.9 }} animate={{ scale: 3.4, opacity: 0 }} transition={spring.barrier} />
            }),
          )}
          <Tree x={left - 16} kind={tree} size={Math.min(0.9, towerHeight(floors, cell) / 90)} light={light} seed={seed + 9} />
        </g>
      </svg>
      <div className="relative">{children}</div>
    </div>
  )
}
