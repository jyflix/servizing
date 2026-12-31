import { ArrowLeft } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { useBack } from '@/lib/nav'
import { IconButton } from './Button'

/**
 * The frame of a page. `back` is where the arrow goes when there is no history.
 * `wide` lets office pages use the whole width, or as many rem of it as they have a use for. Either way the title stands where the
 * other pages of the menu have theirs. Phone pages keep a readable column.
 */
export function Page({ title, sub, back, actions, children, wide, bare, className, header }: { title?: ReactNode; sub?: ReactNode; back?: string; actions?: ReactNode; children: ReactNode; wide?: boolean | number; bare?: boolean; className?: string; header?: ReactNode }) {
  const page = (
    <>
      {header}
      {(title || back || actions) && (
        <header className="sticky top-[var(--strip,0px)] z-20 flex min-h-16 items-center gap-2 bg-paper px-4 pt-[var(--safe-top)] md:px-6">
          {back !== undefined && <BackButton to={back} />}
          <div className="@container min-w-0 flex-1 py-2.5">
            {/* Beside three or four buttons on a small phone a long word gets smaller rather than broken in two. A short one has room. */}
            {title && <h1 className="t-title [overflow-wrap:anywhere]" style={{ fontSize: `min(1.625rem, ${Math.floor(155 / longest(title))}cqi)` }}>{title}</h1>}
            {sub && <p className="mt-0.5 t-label text-ink-2">{sub}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx(!bare && 'space-y-6 px-4 pb-8 pt-2 md:px-6')}>{children}</div>
    </>
  )
  return <div className={cx('mx-auto w-full min-w-0', wide ? 'max-w-[92rem]' : 'max-w-2xl', className)}>{typeof wide === 'number' ? <div style={{ maxWidth: `${wide}rem` }}>{page}</div> : page}</div>
}

/** Letters in its longest word. What is not plain text is taken for a long one. */
const longest = (title: ReactNode): number => (typeof title === 'string' ? Math.max(1, ...title.split(/\s+/).map((w) => w.length)) : 10)

export function BackButton({ to, className }: { to: string; className?: string }) {
  const back = useBack(to)
  const { t } = useWords()
  return <IconButton icon={ArrowLeft} label={t('Back', 'वापस')} onClick={back} className={cx('-ml-2', className)} />
}

/** Stays at the bottom of a phone screen above the tabs, and in the flow on wide ones. */
export function ActionBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-action-bar className={cx('sticky bottom-[var(--tabbar)] z-10 -mx-4 bg-gradient-to-t from-paper from-70% to-transparent px-4 pb-3 pt-6 min-[900px]:static min-[900px]:mx-0 min-[900px]:bg-none min-[900px]:px-0 min-[900px]:pb-0 min-[900px]:pt-2', className)}>{children}</div>
  )
}
