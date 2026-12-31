import { X } from '@phosphor-icons/react'
import { AnimatePresence, motion, useAnimate, useDragControls, useIsPresent } from 'motion/react'
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { fade, spring } from '@/motion/tokens'
import { Button, IconButton } from './Button'

export interface SheetProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  /** Its name for a screen reader, when it shows no title. */
  label?: string
  /** A line under the title. */
  sub?: ReactNode
  children: ReactNode
  /** Stays in view under the scrolling part: put the main button here. */
  footer?: ReactNode
  /** `side` is a panel at the right on wide screens, for working beside a list. */
  kind?: 'sheet' | 'side'
  /** Wide-screen width. */
  width?: number
  /** Something that must be answered: no swipe, no tap outside. */
  firm?: boolean
  /** For a form that starts from what is saved each time: once something has been typed, a tap beside it or a swipe no longer throws that away. */
  careful?: boolean
}

/** Rises from the bottom on a phone, opens in the middle (or at the side) on a wide screen. Traps focus and closes on Escape. */
export function Sheet({ open, ...rest }: SheetProps) {
  return createPortal(<AnimatePresence>{open && <Body {...rest} />}</AnimatePresence>, document.body)
}

/** Whether words somebody typed are still in it. A search is not lost by closing. */
const holdsWords = (el: HTMLElement) => [...el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type="search"]), textarea')].some((x) => x.value !== '')

function Body({ onClose, title, label, sub, children, footer, kind = 'sheet', width, firm, careful }: Omit<SheetProps, 'open'>) {
  const ref = useRef<HTMLDialogElement>(null)
  const wide = useWide()
  const { t } = useWords()
  const drag = useDragControls()
  const id = useId()
  const side = wide && kind === 'side'
  const leaving = !useIsPresent()
  const typed = useRef(false)
  const [cross, play] = useAnimate<HTMLSpanElement>()
  const beside = () => {
    if (careful && typed.current && holdsWords(ref.current!)) void play(cross.current, { scale: [1, 1.35, 1] }, { duration: 0.32 })
    else onClose()
  }

  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    // The browser gives the panel the focus. Where there is a keyboard it goes on to the field that asked for it; on a phone that would
    // push up the keys before anybody has read the panel. Closing it properly gives the focus back to whatever opened it.
    if (window.matchMedia('(pointer: fine)').matches) d.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true })
    return () => d.close()
  }, [])

  const motionProps = side
    ? { initial: { x: '102%' }, animate: { x: 0 }, exit: { x: '102%', transition: { duration: 0.2, ease: 'easeIn' as const } } }
    : wide
      ? { initial: { opacity: 0, scale: 0.96, y: 14 }, animate: { opacity: 1, scale: 1, y: 0 }, exit: { opacity: 0, scale: 0.98, y: 6, transition: { duration: 0.12 } } }
      : { initial: { y: '102%' }, animate: { y: 0 }, exit: { y: '102%', transition: { duration: 0.2, ease: 'easeIn' as const } } }

  return (
    // `overflow-clip` and not `hidden`: giving the panel focus would scroll a hidden overflow and leave the sheet hanging too high.
    <dialog
      ref={ref}
      data-leaving={leaving ? '' : undefined}
      aria-labelledby={title ? id : undefined}
      aria-label={title ? undefined : label}
      onCancel={(e) => {
        // A question asked inside a panel hands its Escape on to the panel, through React's tree. It is only meant for the question.
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        if (!firm) onClose()
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-clip border-0 bg-transparent p-0 text-ink backdrop:bg-transparent"
    >
      <motion.div className="absolute inset-0 bg-[rgb(10_18_14/0.5)]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} onClick={firm ? undefined : beside} />
      <div className={cx('pointer-events-none absolute inset-0 flex', side ? 'justify-end' : wide ? 'items-center justify-center p-6' : 'items-end')}>
        <motion.div
          {...motionProps}
          tabIndex={-1}
          autoFocus
          transition={spring.calm}
          drag={!wide && !firm ? 'y' : false}
          dragControls={drag}
          dragListener={false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0.04, bottom: 1 }}
          onDragEnd={(_, info) => {
            if (info.offset.y > 140 || info.velocity.y > 550) beside()
          }}
          style={wide ? { width: width ?? (side ? 520 : 500) } : undefined}
          className={cx(
            'pointer-events-auto relative flex min-h-0 flex-col bg-paper shadow-sheet outline-none',
            side ? 'h-full max-w-[94vw]' : wide ? 'max-h-[min(88dvh,860px)] max-w-full overflow-clip rounded-sheet' : 'max-h-[92dvh] w-full rounded-t-sheet',
          )}
        >
          {/* Extra height below the edge, so a bouncy open never shows a gap. */}
          {!wide && <div className="absolute inset-x-0 top-full h-24 bg-paper" />}
          <header className={cx('flex shrink-0 touch-none items-start gap-3 px-5', wide ? 'pt-5' : 'pt-3')} onPointerDown={(e) => !wide && !firm && drag.start(e)}>
            <div className="min-w-0 flex-1">
              {!wide && !firm && <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-slab-2" />}
              {title && (
                <h2 id={id} className="t-title pr-2 [overflow-wrap:anywhere]">
                  {title}
                </h2>
              )}
              {sub && <p className="mt-1.5 t-label text-ink-2">{sub}</p>}
            </div>
            {!firm && <span ref={cross} className={cx('shrink-0', wide ? '-mr-1 -mt-1' : 'mt-3.5')}><IconButton icon={X} label={t('Close', 'बंद करें')} tone="slab" size={40} onClick={onClose} /></span>}
          </header>
          <div onChange={(e) => e.currentTarget.contains(e.target as Node) && (e.target as HTMLInputElement).type !== 'search' && (typed.current = true)} className={cx('min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4', footer ? 'pb-4' : 'pb-safe')}>{children}</div>
          {footer && <footer className="shrink-0 border-t border-line bg-paper px-5 pt-3 pb-[calc(0.875rem+var(--safe-bottom))]">{footer}</footer>}
        </motion.div>
      </div>
    </dialog>
  )
}

/** Asks before something that is hard to undo. */
export function Confirm({ open, onClose, title, body, yes, tone = 'stop', busy, onYes, children }: { open: boolean; onClose: () => void; title: string; body?: ReactNode; yes: string; tone?: 'stop' | 'enamel' | 'go'; busy?: boolean; onYes: () => void; children?: ReactNode }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      width={440}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <CancelButton onClick={onClose} />
          <YesButton tone={tone} busy={busy} onClick={onYes}>
            {yes}
          </YesButton>
        </div>
      }
    >
      {body && <p className="text-ink-2">{body}</p>}
      {children}
    </Sheet>
  )
}
const CancelButton = ({ onClick }: { onClick: () => void }) => {
  const { t } = useWords()
  return (
    <Button tone="slab" onClick={onClick}>
      {t('Go back', 'वापस')}
    </Button>
  )
}
const YesButton = ({ tone, busy, onClick, children }: { tone: 'stop' | 'enamel' | 'go'; busy?: boolean; onClick: () => void; children: ReactNode }) => (
  <Button tone={tone} busy={busy} onClick={onClick}>
    {children}
  </Button>
)
