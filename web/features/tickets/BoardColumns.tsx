import { CheckCircle } from '@phosphor-icons/react'
import { LayoutGroup, motion } from 'motion/react'
import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { useAsLeft } from '@/app/asLeft'
import { cx } from '@/lib/cx'
import { useCalm } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { BoardCard, canGive } from './BoardCard'
import { LANES, type Lane } from './board'
import type { Item } from './words'

/** Cards drawn in one column before it asks. Enough for a bad day, few enough to stay quick. */
const PAGE = 24

interface Props {
  /** The crew, which stays in sight above the columns together with their names. */
  strip: ReactNode
  lanes: Record<Lane, Item[]>
  open: string | null
  only: string | null
  carrying: Item | null
  onOpen: (x: Item) => void
  onGive: (x: Item) => void
  onGrab?: (x: Item) => (e: PointerEvent<HTMLElement>) => void
}

/**
 * Scrolls just enough to have the whole card in sight. Goes by where the card belongs, not by where it is drawn: when the columns
 * have just made room for the panel, it is still on its way there.
 */
function bringIn(card: HTMLElement, box: HTMLElement, bar: HTMLElement, behavior: ScrollBehavior) {
  const gap = 12
  const width = box.clientWidth - parseFloat(getComputedStyle(box.firstElementChild!).marginRight)
  const right = card.offsetLeft + card.offsetWidth
  if (card.offsetLeft - gap < box.scrollLeft) box.scrollTo({ left: card.offsetLeft - gap, behavior })
  else if (right + gap > box.scrollLeft + width) box.scrollTo({ left: right + gap - width, behavior })
  const top = box.getBoundingClientRect().top + card.offsetTop
  const ceiling = bar.getBoundingClientRect().bottom + gap
  const floor = window.innerHeight - gap
  if (top < ceiling) window.scrollBy({ top: top - ceiling, behavior })
  else if (top + card.offsetHeight > floor) window.scrollBy({ top: top + card.offsetHeight - floor, behavior })
}

/** Four bays painted on the ground. A complaint drives from one to the next by itself, whoever moved it and wherever they were. */
export function BoardColumns({ strip, lanes, open, only, carrying, onOpen, onGive, onGrab }: Props) {
  const { t } = useWords()
  const [pages, setPages] = useAsLeft<Partial<Record<Lane, number>>>('board pages', {})
  const box = useRef<HTMLDivElement>(null)
  const names = useRef<HTMLDivElement>(null)
  const calm = useCalm()
  const bar = useRef<HTMLDivElement>(null)
  // The panel takes room from the last columns, so the card it belongs to is brought out from behind it. A link that opens one does the same.
  useEffect(() => {
    const card = open && box.current?.querySelector<HTMLElement>(`[data-ticket="${CSS.escape(open)}"]`)
    if (card) bringIn(card, box.current!, bar.current!, calm ? 'auto' : 'smooth')
  }, [open, calm])
  return (
    <LayoutGroup>
      <div ref={bar} className="sticky top-[calc(4rem+var(--strip,0px))] z-10 -mx-6 !mb-0 bg-paper px-6">
        {strip}
        {/* Moved sideways together with the columns below. */}
        <div ref={names} className="-mx-1 overflow-hidden px-1 pt-2.5">
          <div className="mr-[var(--panel)] grid min-w-[60rem] grid-cols-4">
            {LANES.map((lane, i) => (
              <h2 key={lane.id} id={`lane-${lane.id}`} className={cx('flex items-baseline gap-2 px-3 pb-2.5 pt-1 t-heading first:pl-0', i > 0 && 'border-l-[3px] border-slab-2')}>
                {t(lane.en, lane.hi)}
                <span className={cx('font-[600] t-num', lane.id === 'new' && lanes.new.length ? 'text-stop-text' : 'text-ink-3')}>{lanes[lane.id].length}</span>
              </h2>
            ))}
          </div>
        </div>
      </div>
      <div ref={box} onScroll={(e) => { if (names.current) names.current.scrollLeft = e.currentTarget.scrollLeft }} className="scroll-x relative -mx-1 px-1 pb-2">
        <div className="mr-[var(--panel)] grid min-w-[60rem] grid-cols-4">
          {LANES.map((lane, i) => {
            const has = (x: Item) => Number(x.assignee?.id === only)
            const list = only ? [...lanes[lane.id]].sort((a, b) => has(b) - has(a)) : lanes[lane.id]
            const shown = list.slice(0, PAGE * (pages[lane.id] ?? 1))
            const more = Math.min(PAGE, list.length - shown.length)
            return (
              <section key={lane.id} aria-labelledby={`lane-${lane.id}`} className={cx('min-h-[60dvh] min-w-0 px-3 pb-6 pt-1 first:pl-0 last:pr-0', i > 0 && 'border-l-[3px] border-slab-2 [border-image:linear-gradient(var(--slab-2)_70%,transparent)_1]')}>
                <ul className="space-y-2.5">
                  {shown.map((x) => (
                    <motion.li key={x.id} data-ticket={x.id} layoutId={x.id} layout="position" transition={spring.calm}>
                      <BoardCard ticket={x} chosen={open === x.id} faint={carrying?.id === x.id || (only !== null && x.assignee?.id !== only)} onOpen={() => onOpen(x)} onGive={() => onGive(x)} onGrab={onGrab && canGive(x) ? onGrab(x) : undefined} />
                    </motion.li>
                  ))}
                </ul>
                {more > 0 && (
                  <button type="button" onClick={() => setPages({ ...pages, [lane.id]: (pages[lane.id] ?? 1) + 1 })} className="mt-2 min-h-11 w-full rounded-xl font-[640] text-enamel-text t-label hover:bg-slab/60">
                    {t(`Show ${more} more`, `${more} और दिखाएं`)}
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
