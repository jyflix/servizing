import { CaretDown, CaretRight } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { cx } from '@/lib/cx'
import { spring } from '@/motion/tokens'
import { Lamp } from '@/ui/Lamp'
import { markOf, type Given, type Mark } from './answers'
import { useUpkeepWords, withUnit, type Order } from './words'

type Check = Order['checks'][number]
const fill: Record<Mark, string> = { none: 'bg-slab-2', fine: 'bg-go', wrong: 'bg-stop' }

/**
 * What has been answered, folded away: one light for each question. It opens to a list, and a tap on an answer goes back to it. The
 * lights are the only thing that says how far it still is, so nobody has to read a number while walking around a machine.
 */
export function Strip({ checks, given, at, onOpen }: { checks: Check[]; given: Record<string, Given>; at: string; onOpen: (id: string) => void }) {
  const { t, say } = useUpkeepWords()
  const [open, setOpen] = useState(false)
  const marks = checks.map((c) => markOf(c, given[c.id]))
  const answered = checks.filter((_, i) => marks[i] !== 'none')
  const done = answered.length
  return (
    <div className="relative z-10">
      <button type="button" disabled={!done} aria-expanded={open} aria-label={t(`${done} of ${checks.length} answered. Open them.`, `${checks.length} में से ${done} हो गए। खोलें।`)} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center gap-3 text-left">
        <span className="flex min-w-0 flex-1 gap-1" aria-hidden>
          {checks.map((c, i) => (
            <span key={c.id} className={cx('relative h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slab-2', c.id === at && 'outline-2 outline-offset-2 outline-ink')}>
              <motion.span className={cx('absolute inset-0 origin-left rounded-full', fill[marks[i]!])} initial={false} animate={{ scaleX: marks[i] === 'none' ? 0 : 1 }} transition={spring.base} />
            </span>
          ))}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-ink-2 t-label t-num">
          {t(`${done} of ${checks.length}`, `${done} / ${checks.length}`)}
          {done > 0 && <CaretDown size={16} weight="bold" className={cx('transition-transform duration-150', open && 'rotate-180')} aria-hidden />}
        </span>
      </button>
      <AnimatePresence>
        {open && done > 0 && (
          <motion.ul initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={spring.base} className="card ruled absolute inset-x-0 top-full max-h-[56dvh] overflow-y-auto shadow-lift">
            {answered.map((c) => {
              const g = given[c.id]!
              const m = markOf(c, g)
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => { setOpen(false); onOpen(c.id) }} className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-slab">
                    <Lamp tone={m === 'wrong' ? 'stop' : 'go'} size={12} />
                    <span className="min-w-0 flex-1 font-[600] leading-snug">{say(c.label)}</span>
                    <span className={cx('shrink-0 font-[680] t-num', m === 'wrong' && 'text-stop-text')}>{c.kind === 'number' ? withUnit(g.value!, c.unit) : m === 'fine' ? t('OK', 'ठीक') : t('Not OK', 'ठीक नहीं')}</span>
                    <CaretRight size={16} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
                  </button>
                </li>
              )
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}
