import { AnimatePresence, motion } from 'motion/react'
import { TRACK, trackIndex } from '@shared/tickets'
import { istDay } from '@shared/time'
import { now as clock } from '@/lib/clock'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Lamp, type Tone } from '@/ui/Lamp'
import { Tile } from '@/ui/Surface'
import { categoryIcon, statusWords } from './face'
import type { Detail } from './words'

const TRACK_HI = ['दर्ज', 'सौंपा', 'रास्ते में', 'काम शुरू', 'ठीक']
/** The moment each stop was reached, from the story since it was last opened. */
const REACHED: Record<number, string[]> = { 1: ['assigned'], 2: ['on_the_way'], 3: ['started', 'resumed'], 4: ['resolved'] }

type Who = { name: string; photoId?: string | null } | null
interface Moving {
  status: Detail['status']
  category: string
  assignee: Who
}

/**
 * Five stops from raised to fixed, and the face of whoever has it travelling between them. It moves by itself when the crew
 * tap on their own phones, so nobody has to ring up and ask.
 */
export function Track({ ticket: x, times, small }: { ticket: Moving; times?: (Date | null | undefined)[]; small?: boolean }) {
  const { t, time, day } = useWords()
  const at = trackIndex(x.status)
  const held = x.status === 'on_hold'
  const over = x.status === 'resolved' || x.status === 'closed'
  const s = statusWords[x.status]
  const size = small ? 28 : 46
  const line = small ? 'h-1' : 'h-1.5'
  const top = size / 2
  const label = `${TRACK[at]}, ${at + 1} / 5`
  return (
    <div role="img" aria-label={t(label, `${TRACK_HI[at]}, ${at + 1} / 5`)} className="@container relative overflow-x-clip">
      <div className="relative" style={{ height: size }}>
        <span className={cx('absolute left-[10%] right-[10%] -translate-y-1/2 rounded-full bg-slab-2', line)} style={{ top }} />
        <motion.span className={cx('absolute left-[10%] right-[10%] -mt-[3px] origin-left rounded-full', line, small && '-mt-[2px]', held ? 'bg-ink-3' : over ? 'bg-go' : 'bg-enamel')} style={{ top }} initial={false} animate={{ scaleX: at / 4 }} transition={spring.calm} />
        {TRACK.map((_, i) => (
          <span key={i} className="absolute inset-y-0 w-0" style={{ left: `${10 + i * 20}%` }}>
            <span className={cx('absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-200', small ? 'size-2.5' : 'size-4', i > at ? 'bg-slab-2 shadow-[inset_0_0_0_2px_var(--card)]' : held ? 'bg-ink-3' : over ? 'bg-go' : 'bg-enamel')} />
          </span>
        ))}
        {/* As wide as the track, so a fifth of itself is one stop and only a transform ever moves. */}
        <motion.span className="pointer-events-none absolute inset-0 block" initial={false} animate={{ x: `${at * 20}%` }} transition={spring.calm}>
          <span className="absolute left-[10%] top-1/2 -translate-x-1/2 -translate-y-1/2">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span key={x.assignee?.name ?? 'nobody'} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0, transition: { duration: 0.12 } }} transition={spring.lively} className="relative block rounded-[34%] bg-card p-[3px]">
                {x.assignee ? <Avatar name={x.assignee.name} photoId={x.assignee.photoId} size={size} className={held ? 'opacity-60' : undefined} /> : <Tile icon={categoryIcon(x.category)} size={size} />}
                <span className={cx('absolute grid place-items-center rounded-full bg-card', small ? '-bottom-0.5 -right-0.5 size-3.5' : '-bottom-0.5 -right-0.5 size-5')}>
                  <Lamp tone={s.tone as Tone} live={s.live || x.status === 'new'} size={small ? 7 : 10} />
                </span>
              </motion.span>
            </AnimatePresence>
          </span>
        </motion.span>
      </div>
      {!small && (
        <ol className="mt-2.5 grid grid-cols-5 text-center">
          {TRACK.map((name, i) => {
            const when = i <= at ? times?.[i] : null
            const asked = times && i <= at && when === undefined
            return (
              <li key={name} className={cx('px-0.5 t-small leading-tight @max-[15.4rem]:text-[0.6875rem] @max-[14rem]:text-[0.625rem]', i === at ? 'font-[700] text-ink' : i < at ? 'text-ink-2' : 'text-ink-3')}>
                {t(name, TRACK_HI[i]!)}
                {when && <span className="mt-0.5 block font-[500] text-ink-3 t-num @max-[19.5rem]:text-[0.6875rem] @max-[15.4rem]:hidden">{istDay(when) === istDay(clock()) ? time(when) : day(when).replace(/^\S+, /, '')}</span>}
                {asked && <span className="mt-0.5 block opacity-0 @max-[15.4rem]:hidden" aria-hidden>0:00</span>}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

/** When it reached each stop. A reopened complaint starts its journey again. Undefined while the story is still on its way. */
export function stopTimes(x: Detail): (Date | null | undefined)[] {
  if (!x.events.length) return [x.clockFrom]
  const story = x.events.filter((e) => e.createdAt >= x.clockFrom)
  return [x.clockFrom, ...[1, 2, 3, 4].map((i) => story.findLast((e) => REACHED[i]!.includes(e.kind))?.createdAt ?? null)]
}
