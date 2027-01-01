import { CaretRight, type Icon } from '@phosphor-icons/react'
import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'
import { cx } from '@/lib/cx'
import { goto } from '@/lib/nav'

export function Card({ children, className, style, as: As = 'div' }: { children: ReactNode; className?: string; style?: CSSProperties; as?: 'div' | 'section' | 'article' | 'li' }) {
  return (
    <As className={cx('card', className)} style={style}>
      {children}
    </As>
  )
}

/** A titled block of a page, with an optional action at the right. */
export function Section({ title, action, children, className, count }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; count?: number }) {
  return (
    <section className={cx('min-w-0', className)}>
      {(title || action) && (
        <header className="mb-2.5 flex min-h-9 items-center justify-between gap-3 px-1">
          <h2 className="t-heading">
            {title}
            {count !== undefined && <span className="ml-2 font-[500] text-ink-3 t-num">{count}</span>}
          </h2>
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

/** A ruled list, like a page of the gate register. */
export function Rows({ children, className, flush }: { children: ReactNode; className?: string; flush?: boolean }) {
  return <ul className={cx('ruled overflow-clip', !flush && 'card', className)}>{children}</ul>
}

export interface RowProps {
  /** Time, icon, avatar or plate at the left. */
  lead?: ReactNode
  title: ReactNode
  sub?: ReactNode
  /** Status, amount or button at the right. */
  end?: ReactNode
  to?: string
  onClick?: () => void
  /** Shows a chevron. On by default for links. */
  chevron?: boolean
  className?: string
  style?: CSSProperties
  tone?: 'plain' | 'attention'
  /** `div` inside an item of its own, such as a `motion.li` that slides away. */
  as?: 'li' | 'div'
}

export function Row({ lead, title, sub, end, to, onClick, chevron = Boolean(to), className, style, tone, as: As = 'li' }: RowProps) {
  const inner = (
    <>
      {lead !== undefined && <span className="flex shrink-0 items-center justify-center">{lead}</span>}
      <span className="min-w-0 flex-1">
        <span className="block font-[600] leading-snug [overflow-wrap:anywhere]">{title}</span>
        {sub && <span className="mt-0.5 block t-small text-ink-2 [overflow-wrap:anywhere]">{sub}</span>}
      </span>
      {end !== undefined && <span className="flex shrink-0 items-center gap-2 text-right">{end}</span>}
      {chevron && <CaretRight size={16} weight="bold" className="-mr-1 shrink-0 text-ink-3" aria-hidden />}
    </>
  )
  const base = cx('flex w-full items-center gap-3 px-4 py-3 text-left min-h-[3.75rem]', tone === 'attention' && 'bg-bay-soft', className)
  const tap = 'ring-in transition-colors duration-100 hover:bg-slab/50 active:bg-slab'
  return (
    <As style={style} className="min-w-0">
      {to ? (
        <Link to={to} viewTransition onClick={() => goto('push')} className={cx(base, tap)}>
          {inner}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={cx(base, tap)}>
          {inner}
        </button>
      ) : (
        <div className={base}>{inner}</div>
      )}
    </As>
  )
}

/** An icon on a tinted tile, for the start of a row. */
export function Tile({ icon: I, tone = 'off', size = 40 }: { icon: Icon; tone?: 'off' | 'enamel' | 'go' | 'stop' | 'bay'; size?: number }) {
  const tones = { off: 'bg-slab text-ink-2', enamel: 'bg-enamel-soft text-enamel-text', go: 'bg-go-soft text-go-text', stop: 'bg-stop-soft text-stop-text', bay: 'bg-bay-soft text-bay-text' }
  return (
    <span className={cx('grid shrink-0 place-items-center rounded-[32%]', tones[tone])} style={{ width: size, height: size }} aria-hidden>
      <I size={size * 0.54} weight="duotone" />
    </span>
  )
}

/** Label and value pairs, for the facts of a record. */
export function Facts({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cx('grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2.5 t-label', className)}>
      {items
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v], i) => (
          <div key={i} className="contents">
            <dt className="text-ink-3">{k}</dt>
            <dd className="m-0 text-right font-[600] [overflow-wrap:anywhere]">{v}</dd>
          </div>
        ))}
    </dl>
  )
}
