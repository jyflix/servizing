import { ArrowClockwise, CheckCircle, WarningCircle, WifiSlash, type Icon } from '@phosphor-icons/react'
import type { UseQueryResult } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '@/lib/cx'
import { sayError } from '@/lib/api'
import { useSlow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useLiveState } from '@/lib/live'
import { useLate } from '@/lib/patience'
import { dismiss, useToasts } from '@/lib/toast'
import { fade, spring } from '@/motion/tokens'
import { Button } from './Button'

export const Skeleton = ({ className }: { className?: string }) => (
  <span className={cx('relative block overflow-hidden rounded-xl bg-slab', className)} aria-hidden>
    <span className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-card/60 to-transparent" />
  </span>
)
export const SkeletonRows = ({ rows = 4 }: { rows?: number }) => (
  <div className="card ruled" aria-hidden>
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="flex items-center gap-3 px-4 py-3.5">
        <Skeleton className="size-10 shrink-0 rounded-[32%]" />
        <span className="flex-1 space-y-2">
          <Skeleton className="h-3.5 w-3/5" />
          <Skeleton className="h-3 w-2/5" />
        </span>
      </div>
    ))}
  </div>
)

/** Nothing here yet, and what to do about it. */
export function Empty({ icon: I, title, children, action, compact }: { icon?: Icon; title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={cx('flex flex-col items-center text-center', compact ? 'px-4 py-7' : 'px-6 py-12')}>
      {I && (
        <span className="mb-4 grid size-16 place-items-center rounded-[34%] bg-slab text-ink-3">
          <I size={34} weight="duotone" aria-hidden />
        </span>
      )}
      <p className="t-heading">{title}</p>
      {children && <p className="mt-1.5 max-w-[34ch] text-ink-2">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Trouble({ error, retry, compact }: { error: unknown; retry?: () => void; compact?: boolean }) {
  const { t } = useWords()
  return (
    <div className={cx('flex flex-col items-center text-center', compact ? 'px-4 py-6' : 'px-6 py-12')} role="alert">
      <span className="mb-4 grid size-16 place-items-center rounded-[34%] bg-stop-soft text-stop-text">
        <WarningCircle size={34} weight="duotone" aria-hidden />
      </span>
      <p className="max-w-[36ch] font-[600]">{sayError(error)}</p>
      {retry && (
        <Button tone="slab" icon={ArrowClockwise} className="mt-5" onClick={retry}>
          {t('Try again', 'फिर कोशिश करें')}
        </Button>
      )}
    </div>
  )
}

/**
 * Every list and page goes through this, so nothing is ever a blank screen or an endless spinner:
 * skeleton (only when slow), error with a retry, an empty state, or the data.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function Await<T>({ query, children, skeleton, empty, isEmpty }: { query: UseQueryResult<T, any>; children: (data: T) => ReactNode; skeleton?: ReactNode; empty?: ReactNode; isEmpty?: (data: T) => boolean }) {
  const q = query
  const slow = useSlow(q.isPending)
  if (q.data !== undefined) {
    const none = empty !== undefined && (isEmpty ? isEmpty(q.data) : Array.isArray(q.data) && q.data.length === 0)
    return <>{none ? empty : children(q.data)}</>
  }
  if (q.isError) return <Trouble error={q.error} retry={() => void q.refetch()} />
  // It takes its room from the start, so that what stands below it does not jump, but is not seen unless the answer is slow.
  return <div aria-busy="true" className={slow ? undefined : 'invisible'}>{skeleton ?? <SkeletonRows />}</div>
}

/** The panel in front, unless it is on its way out. Nothing outside it can be tapped or is read aloud while it is open. */
const inFront = (): Element => [...document.querySelectorAll('dialog[open]:not([data-leaving])')].at(-1) ?? document.body

export function Toaster() {
  const all = useToasts()
  const ref = useRef<HTMLDivElement>(null)
  const newest = all[all.length - 1]?.id
  // A screen reader says what is added to a place it already knows. So the place is opened first, and the words come a moment later.
  const [items, setItems] = useState(all)
  useEffect(() => {
    const timer = setTimeout(() => setItems(all), 80)
    return () => clearTimeout(timer)
  }, [all])
  const [host, setHost] = useState<Element>(document.body)
  useLayoutEffect(() => {
    if (!newest) return
    const now = inFront()
    const move = () => setHost(inFront())
    setHost(now)
    now.addEventListener('close', move)
    // The ring takes its panel off the page without closing it, and the message must not go with it.
    const gone = new MutationObserver(() => now.isConnected || move())
    gone.observe(document.body, { childList: true })
    return () => {
      now.removeEventListener('close', move)
      gone.disconnect()
    }
  }, [newest])
  // Shown again for each new message, so it always sits above whatever sheet is open.
  useEffect(() => {
    const el = ref.current
    if (!el?.showPopover) return
    if (el.matches(':popover-open')) el.hidePopover()
    if (newest) el.showPopover()
  }, [newest, host])
  return createPortal(
    // Below the strips of an SOS: they say where somebody needs help.
    <div ref={ref} popover="manual" role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-auto top-[calc(0.75rem+var(--safe-top)+var(--strip,0px))] m-0 flex h-auto w-full flex-col items-center gap-2 overflow-visible border-0 bg-transparent px-4 text-inherit">
      <AnimatePresence initial={false}>
        {items.map((x) => (
          <motion.div
            key={x.id}
            layout
            initial={{ opacity: 0, y: -28, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.96, transition: { duration: 0.14 } }}
            transition={spring.lively}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.6, bottom: 0.05 }}
            onDragEnd={(_, i) => i.offset.y < -18 && dismiss(x.id)}
            className={cx('pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl px-4 py-3 font-[600] leading-snug shadow-lift', x.tone === 'bad' ? 'on-fill bg-stop text-white' : 'scheme-dark bg-raised text-ink')}
          >
            {x.tone === 'good' && <CheckCircle size={22} weight="fill" className="shrink-0 text-go-text" aria-hidden />}
            {x.tone === 'bad' && <WarningCircle size={22} weight="fill" className="shrink-0" aria-hidden />}
            <span className="pt-[0.08em]">{x.text}</span>
            {x.action && (
              <button type="button" className="relative -my-1 -mr-1.5 ml-1 min-h-9 shrink-0 whitespace-nowrap rounded-xl bg-white/15 px-3 font-[700] before:absolute before:-inset-x-2 before:-inset-y-1.5 before:content-['']" onClick={() => { x.action!.run(); dismiss(x.id) }}>
                {x.action.label}
              </button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>,
    host,
  )
}

/** Says so when the live connection has been gone for a while, or when an answer is long in coming. */
export function OfflineBar() {
  const { t } = useWords()
  const away = useSlow(useLiveState() === 'offline', 2500)
  const late = useLate()
  return (
    <div role="status">
      <AnimatePresence>
        {(away || late) && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={fade} className="overflow-hidden bg-bay text-bay-ink">
            <p className="flex items-center justify-center gap-2 px-4 py-2 t-label">
              <WifiSlash size={18} weight="bold" aria-hidden />
              {away ? t('No connection. Showing what we last knew.', 'नेटवर्क नहीं है। पुरानी जानकारी दिख रही है।') : t('No answer yet. Still trying.', 'अभी जवाब नहीं आया। कोशिश जारी है।')}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
