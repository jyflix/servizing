import { ArrowsOutSimple, X } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { useBase } from '@/app/base'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { useGo } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { IconButton } from '@/ui/Button'
import { Await } from '@/ui/Feedback'
import { useGlimpse } from './glimpse'
import { isMissing, NotHere, TicketBody, TicketSkeleton } from './TicketBody'

export const PANEL = '28.5rem'

/**
 * A complaint opened beside the board. Nothing is dimmed, so the next card is one click away and the panel simply turns to it.
 * Escape closes it and puts the focus back on the card it came from. `over` is for screens with no room beside the board: there
 * it lies on top, and the board can be scrolled out from under it.
 */
export function TicketPanel({ id, over, onClose }: { id: string | null; over: boolean; onClose: () => void }) {
  return <AnimatePresence initial={false}>{id && <Docked key="panel" id={id} over={over} onClose={onClose} />}</AnimatePresence>
}

function Docked({ id, over, onClose }: { id: string; over: boolean; onClose: () => void }) {
  const api = useApi()
  const base = useBase()
  const go = useGo()
  const { t } = useWords()
  const glimpse = useGlimpse()
  const q = useQuery(api.tickets.get.queryOptions({ ticketId: id }, { placeholderData: (before) => glimpse(id) ?? before }))
  const title = useRef<HTMLHeadingElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  /** The card it was last opened from. */
  const from = useRef<HTMLElement | null>(null)
  /** The card has the focus again before the panel has left. */
  const leave = () => {
    if (from.current?.isConnected) from.current.focus({ preventScroll: true })
    onClose()
  }
  const latest = useRef(leave)
  latest.current = leave
  useEffect(() => {
    const at = document.activeElement
    if (at instanceof HTMLElement && at !== document.body && !at.closest('aside')) from.current = at
    title.current?.focus({ preventScroll: true })
    scroller.current?.scrollTo({ top: 0 })
  }, [id])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // A sheet above the panel has the first claim on Escape.
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) latest.current()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const here = `${base}/complaints/${id}`
  return (
    <motion.aside
      aria-label={t('Complaint', 'शिकायत')}
      initial={{ x: 56, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 56, opacity: 0, transition: { duration: 0.11 } }}
      transition={spring.base}
      style={{ width: PANEL }}
      className={cx(over ? 'fixed right-0 shadow-sheet' : 'sticky shadow-[-18px_0_40px_-30px_rgb(10_18_14/0.55)]', 'top-[var(--strip,0px)] z-[25] flex h-[calc(100dvh-var(--strip,0px))] shrink-0 flex-col border-l border-line bg-paper')}
    >
      <header className="flex min-h-16 shrink-0 items-center gap-1 pl-5 pr-3">
        <h2 ref={title} tabIndex={-1} className="min-w-0 flex-1 truncate t-heading outline-none">{q.data ? t(`Complaint #${q.data.number}`, `शिकायत #${q.data.number}`) : ''}</h2>
        <IconButton icon={ArrowsOutSimple} label={t('Open on its own page', 'पूरे पेज पर खोलें')} onClick={() => go(here)} />
        <IconButton icon={X} label={t('Close', 'बंद करें')} onClick={leave} />
      </header>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8 pt-1.5">
        {isMissing(q.error) ? <NotHere panel onLeave={leave} /> : <Await query={q} skeleton={<TicketSkeleton panel />}>
          {(x) => (
            <motion.div key={x.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.12 }}>
              <TicketBody ticket={x} here={here} panel early={q.isPlaceholderData && x.id === id} onLeave={onClose} />
            </motion.div>
          )}
        </Await>}
      </div>
    </motion.aside>
  )
}
