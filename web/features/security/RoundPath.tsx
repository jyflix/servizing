import { Check, CloudSlash, ExclamationMark, FlagPennant, X } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { cx } from '@/lib/cx'
import { spring } from '@/motion/tokens'

/** `waiting` is a sticker read where there was no signal: it is safe on the phone, and nobody knows yet which point it is. */
export type StopState = 'ahead' | 'next' | 'done' | 'problem' | 'waiting' | 'missed'
export interface Stop {
  id: string
  state: StopState
  title: ReactNode
  sub?: ReactNode
  end?: ReactNode
}

/** How far from the left each lamp stands, so the way wanders like a footpath and the names still line up. */
const BENDS = [30, 48, 28, 45, 33, 50]
export const PATH_WIDTH = 76
const bend = (i: number) => BENDS[i % BENDS.length]!
/** From the top of a row to the middle of its lamp. */
const DROP = 30

/**
 * A round as one path with a lamp at every point. A lamp is lit once somebody has stood there, and the painted line runs from
 * the gate to the last lit lamp. The same drawing serves the guard who walks it and the supervisor who reads it later.
 */
export function RoundPath({ stops, walked, lit, lead, foot, label, nextRef, className }: { stops: Stop[]; /** How many stops from the top the line has reached. */ walked: number; /** The whole way is lit: every point was checked. */ lit?: boolean; /** Starts the path at the very top edge, as if it came out of whatever is above. */ lead?: boolean; foot?: ReactNode; label: string; nextRef?: Ref<HTMLSpanElement>; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [ys, setYs] = useState<number[]>([])
  const n = stops.length + (foot ? 1 : 0)

  // Rows grow with a note or larger text, and a point walked out of turn moves up, so the path is drawn to where the rows really are.
  const order = stops.map((s) => s.id).join()
  useLayoutEffect(() => {
    const rows = [...box.current!.querySelectorAll<HTMLElement>('[data-stop]')]
    const measure = () => {
      const now = rows.map((r) => r.offsetTop + DROP).sort((a, b) => a - b)
      setYs((was) => (was.length === now.length && was.every((y, i) => y === now[i]) ? was : now))
    }
    measure()
    const ro = new ResizeObserver(measure)
    rows.forEach((r) => ro.observe(r))
    return () => ro.disconnect()
  }, [n, order])

  const legs = ys.map((y, i) => {
    if (i === 0) return lead ? `M${bend(0)} 0V${y}` : ''
    const from = ys[i - 1]!
    const mid = (from + y) / 2
    return `M${bend(i - 1)} ${from}C${bend(i - 1)} ${mid} ${bend(i)} ${mid} ${bend(i)} ${y}`
  })
  const bottom = ys[ys.length - 1] ?? 0

  return (
    <div ref={box} className={cx('relative', className)}>
      <svg width={PATH_WIDTH} height={bottom + 20} className="pointer-events-none absolute left-0 top-0" fill="none" strokeLinecap="round" aria-hidden>
        <path d={legs.join('')} stroke="var(--slab)" strokeWidth={22} strokeLinejoin="round" />
        {legs.map((d, i) => d && <motion.path key={`glow${i}`} d={d} stroke="var(--bay)" strokeWidth={22} initial={false} animate={{ opacity: lit ? 0.34 : 0 }} transition={{ ...spring.calm, delay: lit ? lightsAt(i, n) : 0 }} />)}
        <path d={legs.join('')} stroke="var(--slab-2)" strokeWidth={3.5} strokeDasharray="0.1 10" />
        {legs.map((d, i) => {
          const on = i < walked || Boolean(lit)
          return d && <motion.path key={i} d={d} stroke="var(--bay)" strokeWidth={5} initial={false} animate={{ pathLength: on ? 1 : 0, opacity: on ? 1 : 0 }} transition={{ pathLength: { ...spring.calm, delay: on ? 0.22 : 0 }, opacity: { duration: 0.01, delay: on ? 0.22 : 0 } }} />
        })}
      </svg>
      <ol aria-label={label} className="relative">
        {stops.map((s, i) => (
          <motion.li key={s.id} data-stop layout="position" transition={spring.calm} className="flex min-h-[4.25rem] gap-2 pb-2">
            <span className="relative shrink-0" style={{ width: PATH_WIDTH }}>
              <LampPost state={s.state} lit={lit} after={lightsAt(i, n)} x={bend(i)} />
            </span>
            <span ref={s.state === 'next' ? nextRef : undefined} className={cx('flex min-w-0 flex-1 items-start gap-3', s.state === 'next' ? 'card -my-px self-start px-4 py-3' : 'py-3 pr-1')}>
              <span className="min-w-0 flex-1">
                <span className={cx('block leading-snug [overflow-wrap:anywhere]', s.state === 'next' ? 'text-xl font-[720]' : 'text-[1.0625rem] font-[620]', (s.state === 'ahead' || s.state === 'waiting') && 'text-ink-2')}>{s.title}</span>
                {s.sub && <span className="mt-0.5 block t-label text-ink-2 [overflow-wrap:anywhere]">{s.sub}</span>}
              </span>
              {s.end && <span className="shrink-0 pt-0.5 text-right t-label text-ink-2 t-num">{s.end}</span>}
            </span>
          </motion.li>
        ))}
        {foot && (
          <li data-stop className="flex min-h-[3.75rem] gap-2">
            <span className="relative shrink-0" style={{ width: PATH_WIDTH }}>
              <span className={cx('absolute grid size-8 place-items-center rounded-[34%] transition-colors duration-300', lit ? 'bg-bay text-bay-ink' : 'bg-slab-2 text-ink-2')} style={{ left: bend(stops.length) - 16, top: DROP - 16 }} aria-hidden>
                <FlagPennant size={18} weight="fill" />
              </span>
            </span>
            <span className="min-w-0 flex-1 py-2">{foot}</span>
          </li>
        )}
      </ol>
    </div>
  )
}

/** The light starts where the guard stands, at the last lamp, and runs back along the way he came. */
export const lightsAt = (i: number, n: number): number => 0.6 + (n - 1 - i) * 0.07

/** A lamp by the path, seen from above. Its light is what the last moment of a round is made of. */
function LampPost({ state, lit, after, x }: { state: StopState; lit?: boolean; after: number; x: number }) {
  const on = state === 'done' || state === 'problem'
  const size = on || state === 'waiting' ? 32 : state === 'next' ? 34 : 24
  // Lamps that were already lit when the page opened stay as they are. Only a new one flares up.
  const seen = useRef(false)
  useEffect(() => {
    seen.current = true
  }, [])
  return (
    <span className="absolute grid place-items-center" style={{ left: x - size / 2, top: DROP - size / 2, width: size, height: size }} aria-hidden>
      <motion.span
        className="absolute size-[5.5rem] rounded-full"
        style={{ background: `radial-gradient(closest-side, var(--${state === 'problem' ? 'stop' : 'bay'}), transparent)` }}
        initial={false}
        animate={{ opacity: lit ? 0.5 : 0, scale: lit ? 1 : 0.4 }}
        transition={{ ...spring.calm, delay: lit ? after : 0 }}
      />
      {on ? (
        <motion.span initial={seen.current ? { scale: 0.3 } : false} animate={{ scale: 1 }} transition={{ ...spring.lively, delay: 0.42 }} className={cx('relative grid size-full place-items-center rounded-full enamelled', state === 'done' ? 'bg-bay text-bay-ink' : 'bg-stop text-white')}>
          {state === 'done' ? <Check size={19} weight="bold" /> : <ExclamationMark size={19} weight="bold" />}
        </motion.span>
      ) : state === 'waiting' ? (
        <span className="relative grid size-full place-items-center rounded-full border-2 border-dashed border-ink-3 bg-paper text-ink-2">
          <CloudSlash size={16} weight="bold" />
        </span>
      ) : state === 'next' ? (
        <span className="relative grid size-full place-items-center rounded-full bg-card shadow-[inset_0_0_0_4px_var(--enamel-text)]">
          <span className="size-2.5 rounded-full bg-enamel-text" />
        </span>
      ) : state === 'missed' ? (
        <span className="relative grid size-full place-items-center rounded-full bg-paper text-stop-text shadow-[inset_0_0_0_2.5px_var(--stop-text)]">
          <X size={12} weight="bold" />
        </span>
      ) : (
        <span className="relative size-full rounded-full bg-paper shadow-[inset_0_0_0_3px_var(--slab-2)]" />
      )}
    </span>
  )
}
