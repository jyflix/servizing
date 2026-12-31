import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import type { CheckItem } from '@shared/settings'
import { cx } from '@/lib/cx'
import { spring } from '@/motion/tokens'
import { along, dialFor, sideOf } from './dial'

const W = 320
const H = 228
const [X, Y, R] = [160, 158, 132]
/** The scale runs from a little below the left to a little below the right. */
const SWEEP = 204
const angle = (at: number) => 180 + (SWEEP - 180) / 2 - SWEEP * at
const point = (at: number, r: number): [number, number] => {
  const a = (angle(at) * Math.PI) / 180
  return [X + r * Math.cos(a), Y - r * Math.sin(a)]
}
const arc = (from: number, to: number, r: number) => {
  const [x1, y1] = point(from, r)
  const [x2, y2] = point(to, r)
  return `M${x1.toFixed(1)} ${y1.toFixed(1)}A${r} ${r} 0 ${(to - from) * SWEEP > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`
}

/**
 * A pressure gauge for whatever is being read. Green is what is allowed, and the needle goes where the number goes. The mark outside
 * the scale is what it read last time. `children` is the number itself, under the hub, where a real one has its maker's name.
 */
export function Gauge({ item, value, last, children, className }: { item: Pick<CheckItem, 'min' | 'max' | 'unit'>; value: number | null; last?: number | null; children?: ReactNode; className?: string }) {
  const dial = dialFor(item)
  if (!dial) return <div className={cx('grid place-items-center', className)}>{children}</div>
  const [from, to] = [along(dial, dial.from), along(dial, dial.to)]
  const at = value === null ? 0 : along(dial, value)
  const off = value !== null && sideOf(item, value) !== 'fine'
  const was = last === null || last === undefined ? null : along(dial, last)
  const crowded = dial.ticks.length > 8
  return (
    <div className={cx('relative mx-auto', className)} style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" aria-hidden>
        <path d={`${arc(-0.055, 1.055, R + 15)}Q${X} ${H + 6} ${point(-0.055, R + 15).map((n) => n.toFixed(1)).join(' ')}`} fill="var(--card)" />
        <path d={arc(-0.055, 1.055, R + 15)} fill="none" stroke="var(--slab-2)" strokeWidth={3} strokeLinecap="round" />
        <path d={arc(0, 1, R - 4)} fill="none" stroke="var(--stop-soft)" strokeWidth={17} />
        <path d={arc(from, to, R - 4)} fill="none" stroke="var(--go)" strokeWidth={17} />
        {[from, to].filter((p) => p > 0.01 && p < 0.99).map((p) => {
          const [[x1, y1], [x2, y2]] = [point(p, R + 7), point(p, R - 17)]
          return <path key={p} d={`M${x1} ${y1}L${x2} ${y2}`} stroke="var(--card)" strokeWidth={3} />
        })}
        {dial.ticks.map((v, i) => {
          const p = along(dial, v)
          const [[x1, y1], [x2, y2], [tx, ty]] = [point(p, R - 16), point(p, R - 24), point(p, R - 37)]
          return (
            <g key={v}>
              <path d={`M${x1} ${y1}L${x2} ${y2}`} stroke="var(--ink-3)" strokeWidth={2} strokeLinecap="round" />
              {(!crowded || i % 2 === 0) && <text x={tx} y={ty + 5} textAnchor="middle" className="fill-ink-2 text-[14px] font-[620] t-num">{v}</text>}
            </g>
          )
        })}
        {was !== null && (() => {
          const [x, y] = point(was, R + 8.5)
          return <path d="M0 5.5L-6-5.5H6z" transform={`translate(${x} ${y}) rotate(${90 - angle(was)})`} fill="var(--ink-2)" />
        })()}
        <motion.g initial={false} animate={{ rotate: 90 - angle(at) }} transition={spring.lively}>
          {/* Unseen, and as wide as the needle is long: it puts the middle of the group on the hub, which is what it turns around. */}
          <circle cx={X} cy={Y} r={R - 14} fill="none" />
          <path d={`M${X - 4.5} ${Y + 14}L${X - 2} ${Y - R + 16}h4L${X + 4.5} ${Y + 14}z`} fill={off ? 'var(--stop)' : 'var(--ink)'} opacity={value === null ? 0.3 : 1} className="transition-[fill,opacity] duration-150" />
        </motion.g>
        <circle cx={X} cy={Y} r={11} fill={off ? 'var(--stop)' : 'var(--ink)'} className="transition-[fill] duration-150" />
        <circle cx={X} cy={Y} r={4} fill="var(--card)" />
      </svg>
      <div className="absolute inset-x-0 bottom-[2.5%] flex h-[21%] items-center justify-center">{children}</div>
    </div>
  )
}
