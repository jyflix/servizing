import { ArrowRight, Check } from '@phosphor-icons/react'
import { animate, motion, PresenceContext, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useAssistedClick, useCalm } from '@/lib/hooks'
import { sound } from '@/lib/sound'
import { easeOut, spring } from '@/motion/tokens'
import { Spinner } from './Button'

/**
 * `AnimatePresence initial={false}` keeps still what was there first, and with it everything that appears inside it later. What has to
 * be seen when it comes, a stamp that lands or a name being signed, goes in here.
 */
export const Seen = ({ children }: { children: ReactNode }) => <PresenceContext value={null}>{children}</PresenceContext>

/** Digits that roll to their new value. Text stays readable to screen readers. */
export function Ticker({ value, format = (n) => String(Math.round(n)), className }: { value: number; format?: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const from = useRef(0)
  const calm = useCalm()
  useEffect(() => {
    const el = ref.current!
    if (calm || from.current === value) {
      el.textContent = format(value)
      from.current = value
      return
    }
    const run = animate(from.current, value, { duration: Math.min(0.9, 0.35 + Math.abs(value - from.current) / 400), ease: easeOut, onUpdate: (n) => (el.textContent = format(n)) })
    from.current = value
    return () => run.stop()
  }, [value, format, calm])
  return (
    <span className={className}>
      <span ref={ref} aria-hidden className="t-num">
        {format(value)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </span>
  )
}

const inks = { go: 'var(--go-text)', stop: 'var(--stop-text)', enamel: 'var(--enamel-text)' }
/** A rubber stamp: PAID, CLOSED, APPROVED. Kept for things that are finished for good. */
export function Stamp({ children, tone = 'go', size = 'm', land = true, className }: { children: ReactNode; tone?: keyof typeof inks; size?: 's' | 'm' | 'l'; land?: boolean; className?: string }) {
  useEffect(() => {
    if (!land || size !== 'l') return
    const t = setTimeout(() => {
      haptic('heavy')
      sound.stamp()
    }, 170)
    return () => clearTimeout(t)
  }, [land, size])
  const s = { s: 'text-[0.75rem] px-2 py-0.5 border-[2px] rounded-md', m: 'text-lg px-3 py-1 border-[3px] rounded-lg', l: 'text-[2.6rem] px-6 py-2 border-[6px] rounded-2xl' }[size]
  const mark = (
    <motion.span
      initial={land ? { scale: 2.1, opacity: 0, rotate: -2 } : false}
      animate={{ scale: 1, opacity: 1, rotate: -7 }}
      transition={{ ...spring.stamp, delay: size === 'l' ? 0.12 : 0 }}
      style={{ color: inks[tone], borderColor: inks[tone] }}
      className={cx('inline-block whitespace-nowrap font-[800] uppercase leading-none tracking-[0.05em] opacity-90 [font-stretch:92%] mix-blend-multiply dark:mix-blend-normal', s, className)}
    >
      <span className="relative top-[0.07em]">{children}</span>
    </motion.span>
  )
  return land ? <Seen>{mark}</Seen> : mark
}

/** A tick that draws itself. */
export function Tick({ size = 88, tone = 'go' }: { size?: number; tone?: 'go' | 'white' }) {
  return (
    <motion.svg width={size} height={size} viewBox="0 0 64 64" initial={{ scale: 0.7 }} animate={{ scale: 1 }} transition={spring.lively} aria-hidden>
      <circle cx="32" cy="32" r="30" fill={tone === 'go' ? 'var(--go)' : '#fff'} />
      <motion.path d="M19 33.5l9 9L46 23" fill="none" stroke={tone === 'go' ? '#fff' : 'var(--go)'} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.32, delay: 0.12, ease: 'easeOut' }} />
    </motion.svg>
  )
}

/**
 * Slide to do something that should not happen in a pocket. Also works with a double press of Enter or Space,
 * and with a plain press-and-hold for anyone who finds sliding hard.
 */
export function Slide({ children, done, onDone, tone = 'go', busy, disabled }: { children: ReactNode; done?: ReactNode; onDone: () => Promise<unknown> | void; tone?: 'go' | 'enamel' | 'stop'; busy?: boolean; disabled?: boolean }) {
  const track = useRef<HTMLDivElement>(null)
  const x = useMotionValue(0)
  const [max, setMax] = useState(200)
  const [state, setState] = useState<'idle' | 'working' | 'done'>('idle')
  const fill = useTransform(x, (v) => v + 60)
  const fadeText = useTransform(x, [0, max * 0.55], [1, 0])
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined)
  const bg = { go: 'bg-go', enamel: 'bg-enamel', stop: 'bg-stop' }[tone]

  useEffect(() => {
    const el = track.current!
    const measure = () => setMax(Math.max(40, el.clientWidth - 64))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const finish = async () => {
    if (state !== 'idle' || disabled) return
    setState('working')
    haptic('yes')
    animate(x, max, spring.quick)
    const out = await onDone()
    if (out === undefined || out === false) {
      setState('idle')
      animate(x, 0, spring.calm)
    } else setState('done')
  }
  const working = state === 'working' || busy
  const assisted = useAssistedClick(() => void finish())
  return (
    <div ref={track} className={cx('ring-around relative h-16 select-none overflow-hidden rounded-[1.25rem] bg-slab', disabled && 'opacity-50')}>
      <motion.div className={cx('absolute inset-y-0 left-0 rounded-[1.25rem]', bg)} style={{ width: fill }} />
      <motion.span style={{ opacity: fadeText }} className="pointer-events-none absolute inset-0 grid place-items-center pl-14 pr-4 text-center text-[1.0625rem] font-[680]">
        {children}
      </motion.span>
      {state === 'done' && <span className="absolute inset-0 grid place-items-center text-[1.0625rem] font-[700] text-white">{done}</span>}
      <motion.button
        type="button"
        disabled={disabled || state !== 'idle'}
        aria-label={typeof children === 'string' ? children : undefined}
        drag={state === 'idle' ? 'x' : false}
        dragConstraints={{ left: 0, right: max }}
        dragElastic={0}
        dragMomentum={false}
        style={{ x }}
        {...assisted}
        onDragStart={() => clearTimeout(hold.current)}
        onDragEnd={(_, i) => (x.get() > max * 0.72 || (i.velocity.x > 700 && x.get() > max * 0.35) ? void finish() : animate(x, 0, spring.calm))}
        onPointerDown={() => {
          hold.current = setTimeout(() => void finish(), 900)
        }}
        onPointerUp={() => clearTimeout(hold.current)}
        onPointerCancel={() => clearTimeout(hold.current)}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
            e.preventDefault()
            void finish()
          }
        }}
        className={cx('absolute left-1.5 top-1.5 grid size-[3.25rem] touch-none place-items-center rounded-2xl bg-white shadow-[0_2px_8px_rgb(0_0_0/0.3)]', { go: 'text-[#16703f]', enamel: 'text-[#1d3ba8]', stop: 'text-[#c22e1d]' }[tone])}
      >
        {working ? <Spinner size={26} /> : state === 'done' ? <Check size={28} weight="bold" /> : <ArrowRight size={28} weight="bold" />}
      </motion.button>
    </div>
  )
}
