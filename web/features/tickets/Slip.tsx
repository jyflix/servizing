import { animate, motion, useMotionValue } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { categoryOf } from '@shared/catalog'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useCalm, useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useMorph } from '@/lib/nav'
import { sound } from '@/lib/sound'
import { spring } from '@/motion/tokens'
import { Stamp } from '@/ui/Moments'
import { Plate } from '@/ui/Plate'
import { CategoryIcon } from './face'
import { placeHi } from '@/features/gate/placeWords'
import { asWritten } from './jobWords'
import { crewWords, inWords, titleOf } from './words'

/** Torn along the perforation, above and below. */
const TORN = 'radial-gradient(circle 4px at 50% 0, #0000 96%, #000) 0 0 / 16px 51% round no-repeat, radial-gradient(circle 4px at 50% 100%, #0000 96%, #000) 0 100% / 16px 51% round no-repeat'
/** The wheels of a numbering machine never line up quite. */
const uneven = [0.7, -0.9, 0.4, -0.5, 1, -0.3, 0.6, -0.8, 0.2, -0.6]

export function Numbering({ n, className }: { n: number; className?: string }) {
  return (
    <span className={cx('font-[720] leading-none tracking-[0.09em] text-[#b3261e] [font-stretch:78%] t-num', className)}>
      <span className="sr-only">{n}</span>
      {[...String(n)].map((d, i) => (
        <span key={i} aria-hidden className="inline-block" style={{ transform: `translateY(${uneven[(Number(d) + i * 3) % 10]}px)` }}>
          {d}
        </span>
      ))}
    </span>
  )
}

/** A sheet from the complaint book. Paper stays paper at night. Clipped, because a stamp comes down from twice its size and must not widen the page. */
export function Paper({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div style={{ filter: 'drop-shadow(0 1px 1px rgb(40 32 8 / 0.16)) drop-shadow(0 7px 14px rgb(40 32 8 / 0.13))' }}>
      <div className={cx('relative overflow-clip bg-[light-dark(#fdf0c4,#ecdca4)]', className)} style={{ mask: TORN, WebkitMask: TORN }}>
        <div className="scheme-light">{children}</div>
      </div>
    </div>
  )
}
const Rule = () => <div className="border-t-2 border-dotted border-[#c9b46a]" aria-hidden />

/** An address no page has, for a slip that stays where it is. */
const NOWHERE = '/-'

export interface SlipTicket {
  id: string
  number: number
  title: string
  category: string
  sub: string
  unit: string | null
  place: string
  status: string
  createdAt: Date
  dueAt: Date
  heldAt: Date | null
  resolvedAt: Date | null
  raisedBy: string | null
}

/**
 * The complaint slip: what the helpdesk used to tear off and hand over. It carries the number to quote and the promise that was
 * made, and it heads the complaint's page from the day it is raised to the day it is stamped.
 *
 * `land` drops the stamp now, because the complaint has just been closed. `small` is for the side of the board, where the promise
 * is already on the clock below it. `to` is its own address, once it may travel to and from the lists.
 */
export function Slip({ ticket: x, land, unstamped, small, to }: { ticket: SlipTicket; land?: boolean; unstamped?: boolean; small?: boolean; to?: string }) {
  const words = useWords()
  const { t } = words
  const now = useNow(60_000)
  const morph = useMorph(to ?? NOWHERE)
  const over = x.status === 'closed' || x.status === 'cancelled'
  // The stamp's place is kept from the moment the work is done, so nothing moves when it lands.
  const stamping = over || x.status === 'resolved'
  const crew = crewWords[categoryOf(x.category).skill]
  const when = (at: Date) => inWords(at, words)
  return (
    <motion.div style={morph} initial={false} animate={land ? { y: [0, 0, 4, 0], scale: [1, 1, 0.988, 1] } : { y: 0 }} transition={land ? { duration: 0.62, times: [0, 0.4, 0.56, 1], ease: 'easeOut' } : undefined}>
      <Paper className={small ? 'px-4 py-4' : 'px-5 py-5'}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="t-small text-[#6b5a22]">{t('Complaint number', 'शिकायत नंबर')}</p>
            <Numbering n={x.number} className={cx('mt-1 block', small ? 'text-[1.625rem]' : 'text-[2.125rem]')} />
          </div>
          {x.unit ? <Plate label={x.unit} size={small ? 'm' : 'l'} className="mt-0.5" /> : <p className="mt-1 max-w-[55%] text-right font-[680] leading-tight [overflow-wrap:anywhere]">{t(x.place, placeHi(x.place))}</p>}
        </div>
        <div className={cx('space-y-2.5', small ? 'mt-2.5' : 'mt-3')}>
          <Rule />
          <div className="flex gap-3">
            <CategoryIcon id={x.category} size={26} className="mt-0.5 shrink-0 text-[#6b5a22]" />
            <div className="min-w-0">
              <h1 className="text-[1.1875rem] font-[720] leading-tight [overflow-wrap:anywhere]">{asWritten(titleOf(x, t), t)}</h1>
              <p className="mt-1 t-small text-[#6b5a22]">
                {t(`Raised ${inWords(x.createdAt, words)}`, `दर्ज: ${when(x.createdAt)}`)}
                {x.raisedBy && t(` by ${x.raisedBy}`, `, ${x.raisedBy}`)}
              </p>
            </div>
          </div>
          {(!small || over) && <Rule />}
          {(!small || over) && <p className={cx('t-label leading-snug', stamping && 'flex min-h-11 items-center pr-[8.75rem]')}>
            {over
              ? x.status === 'closed' && x.resolvedAt
                ? t(`Fixed ${inWords(x.resolvedAt, words)}`, `ठीक हुई: ${when(x.resolvedAt)}`)
                : t('Nothing more to do', 'अब कुछ करना नहीं है')
              : x.heldAt
                ? t(`On hold since ${inWords(x.heldAt, words)}`, `${when(x.heldAt)} से रुकी हुई`)
              : x.resolvedAt
                ? t(`Work finished ${inWords(x.resolvedAt, words)}`, `काम पूरा: ${when(x.resolvedAt)}`)
              : x.dueAt.getTime() < now
                ? t(`We promised it by ${inWords(x.dueAt, words)}`, `${when(x.dueAt)} तक का वादा था`)
                : t(`${crew.en} will fix it by ${inWords(x.dueAt, words)}`, `${crew.hi} ${when(x.dueAt)} तक ठीक करेंगे`)}
          </p>}
        </div>
        {over && !unstamped && (
          <span className="pointer-events-none absolute bottom-3 right-4">
            <Stamp size="l" tone={x.status === 'closed' ? 'go' : 'stop'} land={land ?? false} className="!border-[4px] !px-3.5 !py-1.5 !text-[1.75rem]">
              {x.status === 'closed' ? t('Closed', 'बंद') : t('Cancelled', 'रद्द')}
            </Stamp>
          </span>
        )}
      </Paper>
    </motion.div>
  )
}

const LINES = 13
/** Each line feeds quickly and rests for a moment, the way a counter printer does. */
const feed = Array.from({ length: LINES * 2 + 1 }, (_, i) => `${-103 + (103 * Math.ceil(i / 2)) / LINES}%`)
const beats = Array.from({ length: LINES * 2 + 1 }, (_, i) => (Math.floor(i / 2) + (i % 2 ? 0.62 : 0)) / LINES)
const PRINT_SECONDS = 1.25
/** The page has to be there before its printer can start. */
const ARRIVED = 0.3

/** Prints its slip out of a slot, tears it off, and leaves it where it is. For the moment a complaint is raised, and only then. */
export function Printed({ children, onDone, say }: { children: ReactNode; onDone: () => void; say: string }) {
  const calm = useCalm()
  const y = useMotionValue(calm ? '0%' : feed[0]!)
  const tilt = useMotionValue(0)
  const drop = useMotionValue(0)
  const [torn, setTorn] = useState(calm)
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    if (calm) {
      done.current()
      return
    }
    let on = true
    const taps = Array.from({ length: LINES }, (_, i) => setTimeout(() => haptic('tap'), (ARRIVED + (i * PRINT_SECONDS) / LINES) * 1000))
    const run = animate(y, feed, { duration: PRINT_SECONDS, times: beats, ease: 'linear', delay: ARRIVED })
    void run.then(() => {
      if (!on) return
      haptic('heavy')
      sound.yes()
      setTorn(true)
      animate(tilt, [0, -1.7, 0], { duration: 0.5, times: [0, 0.3, 1], ease: 'easeOut' })
      animate(drop, [0, 9, 0], { duration: 0.5, times: [0, 0.3, 1], ease: 'easeOut' })
      done.current()
    })
    return () => {
      on = false
      run.stop()
      taps.forEach(clearTimeout)
    }
  }, [calm, y, tilt, drop])
  return (
    <div className="relative">
      <p role="status" className="sr-only">
        {torn ? say : ''}
      </p>
      <motion.span aria-hidden initial={{ opacity: 0, scaleX: 0.86 }} animate={torn ? { opacity: 0, y: -14 } : { opacity: 1, scaleX: 1 }} transition={torn ? spring.calm : spring.quick} className="absolute -inset-x-1.5 -top-2.5 z-10 block h-4 rounded-full bg-[#1b2621] shadow-[inset_0_2px_3px_rgb(0_0_0/0.7),inset_0_-1px_0_rgb(255_255_255/0.18)]" />
      <div style={torn ? undefined : { clipPath: 'inset(0 -2rem -3rem -2rem)' }}>
        <motion.div style={{ y }}>
          <motion.div style={{ rotate: tilt, y: drop, transformOrigin: '88% 0%' }}>{children}</motion.div>
        </motion.div>
      </div>
    </div>
  )
}
