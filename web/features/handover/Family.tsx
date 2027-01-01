import { Check, WarningCircle } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { cx } from '@/lib/cx'
import { spring } from '@/motion/tokens'
import { CallButton } from '@/ui/Call'
import { Plate } from '@/ui/Plate'
import { useTick } from './data'
import { Punch } from './Punch'
import { keysBrief, keysWords, lateBy, lateWords, type Handover } from './words'

export const Where = ({ handover: h, className }: { handover: Handover; className?: string }) => (
  <span className={cx('inline-flex min-w-0 items-center gap-1.5', className)}>
    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: TREES[h.tree as TreeId].bloom }} />
    <span className="truncate">{h.society}</span>
  </span>
)

/**
 * One family in a list: which flat, who, when the keys are due, and the one thing to do next with its tick beside it. The whole
 * week's calls can be made and ticked off from here without opening anything.
 */
export function Family({ handover: h, onOpen, society, wide }: { handover: Handover; onOpen: (id: string) => void; society: boolean; wide?: boolean }) {
  const open = (
    // The whole row opens the checklist. The tick and the telephone lie above it.
    <button type="button" onClick={() => onOpen(h.id)} aria-label={`${h.unit}, ${h.ownerName}. Open the checklist`} className="flex w-full min-w-0 items-center gap-2 text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-[-3px] focus-visible:after:outline-enamel-text">
      <Plate label={h.unit} size="s" />
      <span className="min-w-0 flex-1 truncate font-[660]">{h.ownerName}</span>
      {society && !wide && <Where handover={h} className="max-w-[45%] t-small text-ink-2" />}
    </button>
  )
  const call = <CallButton phone={h.ownerPhone} name={h.ownerName} className="relative z-[1]" />
  if (wide)
    return (
      <li className="relative grid grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_auto] items-center gap-4 px-4 py-2.5 transition-colors duration-100 hover:bg-slab/40">
        <div className="min-w-0">
          {open}
          <p className="mt-1 flex min-w-0 items-center gap-3 t-small text-ink-2">{keysWords(h)}{society && <Where handover={h} />}</p>
        </div>
        <NextStep handover={h} />
        <div className="flex items-center gap-4"><Punch handover={h} />{call}</div>
      </li>
    )
  return (
    <li className="relative px-3.5 pb-1.5 pt-3 transition-colors duration-100 hover:bg-slab/40">
      {open}
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className="min-w-0 truncate t-small text-ink-2">{keysBrief(h)}</span>
        <Punch handover={h} />
      </div>
      <div className="mt-1 flex items-center gap-2">
        <div className="min-w-0 flex-1"><NextStep handover={h} /></div>
        {call}
      </div>
    </li>
  )
}

/** What to do next, with a tick. When it is ticked the following step takes its place. */
function NextStep({ handover: h }: { handover: Handover }) {
  const { tick } = useTick()
  const [ticking, setTicking] = useState<string | null>(null)
  // The oldest late step comes first: that is the one the family is waiting for.
  const step = h.steps.find((s) => s.late) ?? h.steps.find((s) => !s.doneOn)
  if (!step) return <p className="py-3 t-label text-go-text">Everything is done</p>
  const late = lateBy(h, step)
  const going = ticking === step.id
  return (
    <div className="relative z-[1] -ml-2 overflow-hidden">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.button
          key={step.id}
          type="button"
          disabled={going}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -14, transition: { duration: 0.12 } }}
          transition={spring.base}
          onClick={() => {
            setTicking(step.id)
            void tick(h, step, true).finally(() => setTicking(null))
          }}
          aria-label={`Tick for ${h.unit}: ${step.label}${late === null ? '' : `, ${lateWords(late)}`}`}
          className="group/tick flex min-h-11 w-full items-center gap-2.5 rounded-lg pl-2 text-left"
        >
          <span className={cx('grid size-6 shrink-0 place-items-center rounded-full transition-colors duration-100', going ? 'bg-go text-white' : 'text-transparent shadow-[inset_0_0_0_2px_var(--ink-3)] group-hover/tick:text-ink-3')}>
            <Check size={14} weight="bold" />
          </span>
          <span className="min-w-0 flex-1 t-label leading-tight">
            <span className="mr-2">{step.label}</span>
            {late !== null && <span className="inline-flex items-center gap-1 whitespace-nowrap font-[680] text-stop-text"><WarningCircle size={14} weight="fill" aria-hidden />{lateWords(late)}</span>}
          </span>
        </motion.button>
      </AnimatePresence>
    </div>
  )
}
