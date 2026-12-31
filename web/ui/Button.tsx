import type { Icon } from '@phosphor-icons/react'
import type { ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from 'react'
import { Link, type LinkProps } from 'react-router'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { goto } from '@/lib/nav'

export type ButtonTone = 'enamel' | 'go' | 'stop' | 'bay' | 'slab' | 'ghost' | 'line'
export type ButtonSize = 's' | 'm' | 'l' | 'xl'

const tones: Record<ButtonTone, string> = {
  enamel: 'bg-enamel text-white enamelled hover:bg-enamel-deep',
  go: 'bg-go text-white enamelled hover:brightness-110',
  stop: 'bg-stop text-white enamelled hover:brightness-110',
  bay: 'bg-bay text-bay-ink enamelled hover:brightness-105',
  slab: 'bg-slab text-ink hover:bg-slab-2',
  line: 'bg-card text-ink shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab',
  ghost: 'text-enamel-text hover:bg-slab',
}
const sizes: Record<ButtonSize, string> = {
  s: 'min-h-11 min-[900px]:min-h-10 px-3.5 text-[0.9375rem] gap-1.5 rounded-xl',
  m: 'min-h-12 px-5 text-base gap-2 rounded-control',
  l: 'min-h-14 px-6 text-[1.0625rem] gap-2.5 rounded-2xl',
  xl: 'min-h-[4.5rem] px-6 text-xl gap-3 rounded-[1.25rem]',
}
export const buttonClass = (tone: ButtonTone, size: ButtonSize, full?: boolean): string =>
  cx(
    'relative inline-flex select-none items-center justify-center text-center font-[640] leading-tight [font-stretch:104%] transition-[transform,background-color,filter,opacity] duration-100 ease-out',
    'active:translate-y-[1.5px] active:scale-[0.985] disabled:opacity-45 disabled:active:translate-y-0 disabled:active:scale-100 aria-disabled:opacity-45 aria-disabled:active:translate-y-0 aria-disabled:active:scale-100',
    tones[tone],
    sizes[size],
    full && 'w-full',
  )

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  tone?: ButtonTone
  size?: ButtonSize
  icon?: Icon
  /** Icon after the words, for "next" and "open". */
  after?: Icon
  /** Shows a spinner, keeps the words, and ignores taps. */
  busy?: boolean
  full?: boolean
  children: ReactNode
  ref?: Ref<HTMLButtonElement>
}

/** A button that works is not `disabled`: that would take the focus away from under whoever pressed it, and a screen reader would start again at the top. */
const deaf = (e: MouseEvent) => {
  e.preventDefault()
  e.stopPropagation()
}

export function Button({ tone = 'enamel', size = 'm', icon: I, after: A, busy, full, className, children, type = 'button', disabled, onClick, ...rest }: ButtonProps) {
  const big = size === 'xl' ? 28 : size === 'l' ? 24 : 20
  return (
    <button type={type} className={cx(buttonClass(tone, size, full), className)} disabled={disabled && !busy} aria-disabled={busy || undefined} aria-busy={busy || undefined} onClick={busy ? deaf : onClick} {...rest}>
      {busy ? <Spinner size={big} /> : I && <I size={big} weight="bold" aria-hidden className="shrink-0" />}
      <span className="min-w-0 pt-[0.1em]">{children}</span>
      {A && !busy && <A size={big} weight="bold" aria-hidden className="shrink-0" />}
    </button>
  )
}

export function ButtonLink({ tone = 'enamel', size = 'm', icon: I, full, className, children, to, ...rest }: Omit<LinkProps, 'children'> & { tone?: ButtonTone; size?: ButtonSize; icon?: Icon; full?: boolean; children: ReactNode }) {
  return (
    <Link to={to} viewTransition onClick={() => goto('push')} className={cx(buttonClass(tone, size, full), className)} {...rest}>
      {I && <I size={size === 'l' ? 24 : 20} weight="bold" aria-hidden className="shrink-0" />}
      <span className="min-w-0 pt-[0.1em]">{children}</span>
    </Link>
  )
}

export function IconButton({ icon: I, label, tone = 'plain', size = 44, badge, className, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { icon: Icon; label: string; tone?: 'plain' | 'slab' | 'card'; size?: number; badge?: number }) {
  const { t } = useWords()
  return (
    <button
      type="button"
      aria-label={badge ? t(`${label}, ${badge} new`, `${label}, ${badge} नए`) : label}
      title={label}
      style={{ width: size, height: size }}
      className={cx(
        'relative grid shrink-0 place-items-center rounded-full text-ink transition-[transform,background-color] duration-100 active:scale-90 disabled:opacity-40',
        // A button drawn smaller than a fingertip still answers to one.
        size < 44 && "before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-1/2 before:content-['']",
        tone === 'slab' ? 'bg-slab hover:bg-slab-2' : tone === 'card' ? 'bg-card shadow-lift' : 'hover:bg-slab',
        className,
      )}
      {...rest}
    >
      <I size={Math.round(size * 0.52)} weight="bold" aria-hidden />
      {badge ? <span className="absolute right-0.5 top-0.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-stop px-1 text-[0.6875rem] font-bold leading-none text-white t-num">{badge > 99 ? '99+' : badge}</span> : null}
    </button>
  )
}

export const Spinner = ({ size = 20, className }: { size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={cx('shrink-0 animate-[spin_0.8s_linear_infinite]', className)} aria-hidden>
    <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
    <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
)
