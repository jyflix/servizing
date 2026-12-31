import { CheckCircle } from '@phosphor-icons/react'
import { LayoutGroup, motion } from 'motion/react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { cx } from '@/lib/cx'
import { useCalm } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { BoardCard, canGive } from './BoardCard'
import { LANES, type Lane } from './board'
import type { Item } from './words'

/** Cards drawn in one column before it asks. Enough for a bad day, few enough to stay quick. */
const SHOWN = 24

interface Props {
  lanes: Record<Lane, Item[]>
  open: string | null
  only: string | null
  carrying: Item | null
  onOpen: (x: Item) => void
  onGive: (x: Item) => void
  onGrab?: (x: Item) => (e: PointerEvent<HTMLElement>) => void
}

/** Four bays painted on the ground. A complaint drives from one to the next by itself, whoever moved it and wherever they were. */
export function BoardColumns({ lanes, open, only, carrying, onOpen, onGive, onGrab }: Props) {
  const { t } = useWords()
  const [all, setAll] = useState<Lane[]>([])
  const box = useRef<HTMLDivElement>(null)
  const calm = useCalm()
  // The panel takes room from the last columns, so the card it belongs to is brought out from behind it. A link that opens one does the same.
  useEffect(() => {
    if (open) box.current?.querySelector(`[data-ticket="${CSS.escape(open)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' })
  }, [open, calm])
  return (
    <LayoutGroup>
      <div ref={box} className="scroll-x -mx-1 px-1 pb-2">
        <div className="mr-[var(--panel)] grid min-w-[60rem] grid-cols-4">
          {LANES.map((lane, i) => {
            const has = (x: Item) => Number(x.assignee?.id === only)
            const list = only ? [...lanes[lane.id]].sort((a, b) => has(b) - has(a)) : lanes[lane.id]
            const shown = all.includes(lane.id) ? list : list.slice(0, SHOWN)
            return (
              <section key={lane.id} aria-label={t(lane.en, lane.hi)} className={cx('min-h-[60dvh] min-w-0 px-3 pb-6 first:pl-0 last:pr-0', i > 0 && 'border-l-[3px] border-slab-2 [border-image:linear-gradient(var(--slab-2)_70%,transparent)_1]')}>
                <h2 className="flex items-baseline gap-2 pb-3 t-heading">
                  {t(lane.en, lane.hi)}
                  <span className={cx('font-[600] t-num', lane.id === 'new' && list.length ? 'text-stop-text' : 'text-ink-3')}>{list.length}</span>
                </h2>
                <ul className="space-y-2.5">
                  {shown.map((x) => (
                    <motion.li key={x.id} data-ticket={x.id} layoutId={x.id} layout="position" transition={spring.calm} className="relative scroll-mb-4 scroll-mr-[calc(var(--panel)+0.75rem)] scroll-mt-44">
                      <BoardCard ticket={x} chosen={open === x.id} faint={carrying?.id === x.id || (only !== null && x.assignee?.id !== only)} onOpen={() => onOpen(x)} onGive={() => onGive(x)} onGrab={onGrab && canGive(x) ? onGrab(x) : undefined} />
                    </motion.li>
                  ))}
                </ul>
                {list.length > shown.length && (
                  <button type="button" onClick={() => setAll([...all, lane.id])} className="mt-2 min-h-11 w-full rounded-xl font-[640] text-enamel-text t-label hover:bg-slab/60">
                    {t(`Show ${list.length - shown.length} more`, `${list.length - shown.length} और दिखाएं`)}
                  </button>
                )}
                {!list.length && (
                  <p className="flex items-center gap-2 py-2 text-ink-3 t-label">
                    <CheckCircle size={18} weight="duotone" aria-hidden />
                    {t(lane.clear.en, lane.clear.hi)}
                  </p>
                )}
              </section>
            )
          })}
        </div>
      </div>
    </LayoutGroup>
  )
}
