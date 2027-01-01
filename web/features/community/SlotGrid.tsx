import { Check, Info } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { istMinutes, MINUTE, present } from '@shared/time'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { fade } from '@/motion/tokens'
import { reason, useSpan, whole, type Day, type Slot } from './words'

const parts = [
  { id: 'morning', en: 'Morning', hi: 'सुबह', until: 12 * 60 },
  { id: 'afternoon', en: 'Afternoon', hi: 'दोपहर', until: 17 * 60 },
  { id: 'evening', en: 'Evening', hi: 'शाम', until: 24 * 60 },
] as const

const startOf = (s: Slot) => s.startsAt.getTime()
const isOver = (s: Slot) => startOf(s) <= present()
/** Whole minutes from the first time picked to the end of the last. */
export const lengthOf = (slots: readonly Slot[]): number => (slots.length ? Math.round((slots.at(-1)!.endsAt.getTime() - startOf(slots[0]!)) / MINUTE) : 0)

/** Taps join neighbouring times into one stretch; a tap anywhere else starts again from there. */
export function pickSlot(slots: readonly Slot[], picked: readonly number[], at: number, most: number): number[] {
  if (picked.includes(at)) return at === picked[0] || at === picked.at(-1) ? picked.filter((p) => p !== at) : [at]
  const slot = slots.find((s) => startOf(s) === at)!
  const chosen = slots.filter((s) => picked.includes(startOf(s)))
  const joins = chosen.length > 0 && (startOf(chosen[0]!) === slot.endsAt.getTime() || chosen.at(-1)!.endsAt.getTime() === at)
  return joins && picked.length < most ? [...picked, at].sort((a, b) => a - b) : [at]
}

/** The whole day at one place. Free times are tapped; closed ones say why. */
export function SlotGrid({ day: d, picked, onPick, most, forOthers }: { day: Day; picked: number[]; onPick: (next: number[]) => void; most: number; forOthers?: boolean }) {
  const { t, time } = useWords()
  const [told, setTold] = useState<{ part: string; text: string } | null>(null)
  const long = d.slots.length <= 6
  const all = parts.map((p, i) => ({ ...p, slots: d.slots.filter((s) => { const m = istMinutes(s.startsAt); return m < p.until && m >= (parts[i - 1]?.until ?? 0) }) })).filter((g) => g.slots.length)
  // A part of today with nothing left in it is a line, not twelve grey tiles to scroll past.
  const isGone = (g: { slots: Slot[] }) => g.slots.every((s) => isOver(s) && !s.mine)
  const gone = all.filter(isGone)
  const groups = all.filter((g) => !isGone(g))

  const tap = (s: Slot, part: string) => {
    if (!s.open) {
      haptic('tap')
      setTold({ part, text: `${time(s.startsAt)}: ${s.why ? reason(s.why, t) : ''}` })
      return
    }
    haptic('light')
    const at = startOf(s)
    const flat = d.flat?.label
    const full = d.weeklyLimit > 0 && picked.length >= most && !picked.includes(at) && flat
    setTold(full ? { part, text: t(`${flat} can book only ${most} more here that week.`, `${flat} उस हफ़्ते यहां बस ${most} और बुक कर सकता है।`) } : null)
    onPick(pickSlot(d.slots, picked, at, most))
  }
  if (!groups.length) return <p className="rounded-2xl bg-slab px-4 py-3.5 font-[600]">{t('Every time today has passed. Choose another day.', 'आज के सारे समय निकल गए। कोई और दिन चुनें।')}</p>
  return (
    <div className="@container space-y-5">
      {gone.length > 0 && <p className="px-0.5 text-ink-3 t-label">{t(`${gone.map((g, i) => (i ? g.en.toLowerCase() : g.en)).join(' and ')} ${gone.length > 1 ? 'are' : 'is'} over for today.`, `आज ${gone.map((g) => g.hi).join(' और ')} का समय निकल गया।`)}</p>}
      {groups.map((g) => (
        <section key={g.id} aria-label={t(g.en, g.hi)}>
          <h2 className="mb-2 px-0.5 text-ink-2 t-label">{t(g.en, g.hi)}</h2>
          <div className={cx('grid gap-2', long ? 'grid-cols-1 @min-[30rem]:grid-cols-2' : 'grid-cols-3 @min-[17.5rem]:grid-cols-4 @min-[30rem]:grid-cols-5 @min-[40rem]:grid-cols-7')}>
            {g.slots.map((s) => <Tile key={startOf(s)} slot={s} on={picked.includes(startOf(s))} long={long} lone={d.amenity.capacity === 1} forOthers={forOthers} held={Boolean(d.why)} onTap={() => tap(s, g.id)} />)}
          </div>
          <AnimatePresence initial={false}>
            {told?.part === g.id && (
              <motion.p key={told.text} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={fade} role="status" className="mt-2.5 flex items-start gap-2 rounded-xl bg-slab px-3 py-2.5 t-label">
                <Info size={18} weight="fill" className="mt-px shrink-0 text-ink-3" aria-hidden />{told.text}
              </motion.p>
            )}
          </AnimatePresence>
        </section>
      ))}
    </div>
  )
}

function Tile({ slot: s, on, long, lone, forOthers, held, onTap }: { slot: Slot; on: boolean; long: boolean; lone: boolean; forOthers?: boolean; held: boolean; onTap: () => void }) {
  const { t, time } = useWords()
  const span = useSpan()
  const state = on ? t('Picked', 'चुना') : s.mine ? (s.mine.status === 'pending' ? t('Asked', 'मांगी है') : forOthers ? 'Theirs' : t('Yours', 'आपकी')) : s.open ? (lone ? t('Free', 'खाली') : t(`${s.left} left`, `${s.left} बाकी`)) : isOver(s) ? t('Over', 'बीता') : s.left === 0 ? t('Full', 'भरा') : held ? null : t('Closed', 'बंद')
  const look = on
    ? 'bg-enamel text-white enamelled'
    : s.mine
      ? 'bg-enamel-soft text-enamel-text shadow-[inset_0_0_0_1.5px_var(--enamel-text)]'
      : s.open
        ? 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab/60'
        : 'bg-slab/70 text-ink-3'
  return (
    <button
      type="button"
      aria-pressed={s.open ? on : undefined}
      aria-disabled={!s.open || undefined}
      aria-label={`${span(s)}${state ? `, ${state}` : ''}${s.why ? `. ${reason(s.why, t)}` : ''}`}
      onClick={onTap}
      className={cx('relative min-w-0 rounded-[0.9rem] transition-[transform,background-color,color] duration-75 active:scale-95', long ? 'flex min-h-16 items-center justify-between gap-3 px-4 py-2.5 text-left' : 'h-[3.6rem] px-1 text-center', look)}
    >
      <span className={cx('block leading-tight t-num', long ? 'min-w-0 text-[1.0625rem]' : 'whitespace-nowrap text-[0.9375rem]', s.open || s.mine ? 'font-[680]' : 'font-[520]')}>{long ? whole(span(s)) : time(s.startsAt)}</span>
      {state && <span className={cx('mt-0.5 flex shrink-0 items-center justify-center gap-1 leading-none t-small', on ? 'text-white/85' : !s.mine && s.open && 'text-go-text')}>{on && <Check size={14} weight="bold" aria-hidden />}{state}</span>}
    </button>
  )
}
