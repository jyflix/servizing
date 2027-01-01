import { Check, MagnifyingGlass, Minus, Plus, X, type Icon } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { createContext, use, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { arrowKeys, tabStop } from '@/lib/keys'
import { spring } from '@/motion/tokens'
import { asTyped, paiseIn, rupeesIn } from './amount'

const FieldContext = createContext<{ id: string; describedBy?: string; bad?: boolean } | null>(null)

/** Label, control, hint and error, wired together for screen readers. */
export function Field({ label, hint, error, optional, children, className, end }: { label: ReactNode; hint?: ReactNode; error?: string | null; optional?: boolean; children: ReactNode; className?: string; end?: ReactNode }) {
  const id = useId()
  const { t } = useWords()
  return (
    <div className={cx('min-w-0', className)}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="t-label">
          {label}
          {/* The space is for whoever hears it: "What they said optional" is two things, not one word. */}
          {optional && <> <span className="ml-0.5 font-[450] text-ink-3">{t('optional', 'ज़रूरी नहीं')}</span></>}
        </label>
        {end}
      </div>
      <FieldContext value={{ id, describedBy: hint || error ? `${id}-note` : undefined, bad: Boolean(error) }}>{children}</FieldContext>
      {(error || hint) && (
        <p key={error ? 'error' : 'hint'} id={`${id}-note`} className={cx('mt-1.5 t-small', error ? 'text-stop-text' : 'text-ink-3')} role={error ? 'alert' : undefined}>
          {error || hint}
        </p>
      )}
    </div>
  )
}

/** The margins are for scrolling: with the keyboard up, the browser moves the field into view, and it must not end up behind the title or the tabs. */
const box = 'scroll-my-3 w-full min-w-0 rounded-control bg-card px-4 text-ink shadow-[inset_0_0_0_1.5px_var(--slab-2)] outline-none transition-shadow duration-100 placeholder:text-ink-3 focus:shadow-[inset_0_0_0_2.5px_var(--enamel-text)] disabled:opacity-60 aria-[invalid=true]:shadow-[inset_0_0_0_2.5px_var(--stop)]'
const useField = () => {
  const f = use(FieldContext)
  return f ? { id: f.id, 'aria-describedby': f.describedBy, 'aria-invalid': f.bad || undefined } : {}
}

export function Input({ className, icon: I, end, ...rest }: InputHTMLAttributes<HTMLInputElement> & { icon?: Icon; end?: ReactNode }) {
  const field = useField()
  return (
    <span className="relative block">
      {I && <I size={20} weight="bold" className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-ink-3" aria-hidden />}
      <input {...field} {...rest} data-autofocus={rest.autoFocus || undefined} className={cx(box, 'h-[3.125rem]', I && 'pl-11', end ? 'pr-12' : '', className)} />
      {end && <span className="absolute right-1.5 top-1/2 -translate-y-1/2">{end}</span>}
    </span>
  )
}
export function Textarea({ className, rows = 3, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const field = useField()
  return <textarea {...field} rows={rows} {...rest} data-autofocus={rest.autoFocus || undefined} className={cx(box, 'resize-none py-3 leading-snug field-sizing-content min-h-24 max-h-60', className)} />
}
export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  const field = useField()
  return (
    <select
      {...field}
      {...rest}
      className={cx(box, 'h-[3.125rem] appearance-none bg-no-repeat pr-10 [background-position:right_0.9rem_center] [background-size:1rem]', className)}
      style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3 6l5 5 5-5' fill='none' stroke='%23718078' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")` }}
    >
      {children}
    </select>
  )
}
/** Ten-digit mobile number with the country code in front. */
export function PhoneInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return (
    <span className="relative block">
      <span className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 pt-[0.1em] font-[600] text-ink-3">+91</span>
      <Input type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={20} {...props} className="pl-[3.4rem] font-[600] tracking-[0.04em] t-num" />
    </span>
  )
}
/** Rupees as they are typed, paise out. What stands in the field is what was typed: a point with nothing behind it yet has to stay, or `1250.50` would turn into 125050. */
export function MoneyInput({ value, onChange, onBlur, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & { value: number | null; onChange: (paise: number | null) => void }) {
  const [text, setText] = useState(rupeesIn(value))
  // Somebody has tapped a suggested sum, or the form has been cleared.
  if (paiseIn(text) !== value) setText(rupeesIn(value))
  return (
    <span className="relative block">
      <span className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 pt-[0.1em] text-lg font-[700] text-ink-3">₹</span>
      <Input
        inputMode="decimal"
        {...rest}
        value={text}
        onChange={(e) => {
          const typed = asTyped(e.target.value)
          setText(typed)
          onChange(paiseIn(typed))
        }}
        onBlur={(e) => {
          setText(rupeesIn(value))
          onBlur?.(e)
        }}
        className="pl-9 text-lg font-[700] t-num"
      />
    </span>
  )
}

export function SearchInput({ value, onChange, placeholder, autoFocus, className }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean; className?: string }) {
  const { t } = useWords()
  return (
    <div className={cx('relative', className)} role="search">
      <Input
        icon={MagnifyingGlass}
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        className="text-ellipsis [&::-webkit-search-cancel-button]:hidden"
        end={value ? <button type="button" aria-label={t('Clear', 'मिटाएं')} onClick={() => onChange('')} className="relative grid size-9 place-items-center rounded-full text-ink-3 before:absolute before:-inset-1 before:content-[''] hover:bg-slab"><X size={16} weight="bold" /></button> : undefined}
      />
    </div>
  )
}

/** One of a few, as tappable tiles. With `least`, no tile gets narrower than that: with large letters on a small phone fewer stand beside each other. */
export function Choice<T extends string>({ value, onChange, options, columns = 2, least, label, size = 'm' }: { value: T | null; onChange: (v: T) => void; options: readonly { value: T; label: ReactNode; sub?: ReactNode; icon?: Icon; disabled?: boolean }[]; columns?: number; least?: string; label: string; size?: 'm' | 'l' }) {
  const anyOn = options.some((o) => o.value === value)
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={arrowKeys} className="grid gap-2" style={{ gridTemplateColumns: least ? `repeat(auto-fit, minmax(max(${least}, (100% - ${(columns - 1) / 2}rem - 1px) / ${columns}), 1fr))` : `repeat(${columns}, minmax(0, 1fr))` }}>
      {options.map((o, i) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={tabStop(on, i, anyOn)}
            disabled={o.disabled}
            onClick={() => {
              haptic('tap')
              onChange(o.value)
            }}
            className={cx(
              'relative flex flex-col items-start justify-center gap-0.5 rounded-control px-3.5 text-left transition-[transform,box-shadow,background-color] duration-100 active:scale-[0.98] disabled:opacity-40',
              size === 'l' ? 'min-h-24 py-4' : 'min-h-14 py-2.5',
              on ? 'bg-enamel-soft text-enamel-text shadow-[inset_0_0_0_2.5px_var(--enamel-text)]' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab/60',
            )}
          >
            {o.icon && <o.icon size={size === 'l' ? 28 : 22} weight={on ? 'fill' : 'duotone'} className="mb-0.5" aria-hidden />}
            <span className="font-[620] leading-tight">{o.label}</span>
            {o.sub && <span className={cx('t-small', on ? 'opacity-80' : 'text-ink-3')}>{o.sub}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** A row of chips. One at a time, or several when `value` is a list. With `scroll` it stays one row, and keeps the chosen one in view. */
export function Chips<T extends string>({ value, onChange, options, label, scroll, className }: { value: T | null | readonly T[]; onChange: (v: T) => void; options: readonly { value: T; label: ReactNode; count?: number; icon?: Icon }[]; label: string; scroll?: boolean; className?: string }) {
  const isOn = (v: T) => (Array.isArray(value) ? (value as readonly T[]).includes(v) : value === v)
  const row = useRef<HTMLDivElement>(null)
  const chosen = scroll && !Array.isArray(value) ? value : null
  // A link may lead straight to the last of a row that is longer than the phone is wide, and then nothing would seem to be chosen.
  useEffect(() => {
    const box = row.current
    const on = chosen === null ? null : box?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!box || !on) return
    const [from, to] = [on.offsetLeft - 16, on.offsetLeft + on.offsetWidth + 16 - box.clientWidth]
    if (from < box.scrollLeft) box.scrollTo({ left: from })
    else if (to > box.scrollLeft) box.scrollTo({ left: Math.min(from, to) })
  }, [chosen])
  return (
    <div ref={row} role="group" aria-label={label} className={cx('flex gap-2', scroll ? 'scroll-x relative -mx-4 -mt-[3px] px-4 py-[5px]' : 'flex-wrap', className)}>
      {options.map((o) => {
        const on = isOn(o.value)
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => {
              haptic('tap')
              onChange(o.value)
            }}
            className={cx('inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 t-label transition-[transform,background-color,color] duration-100 active:scale-95', on ? 'bg-ink text-paper' : 'bg-card text-ink shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab')}
          >
            {o.icon && <o.icon size={18} weight={on ? 'fill' : 'bold'} aria-hidden />}
            <span className="pt-[0.08em]">{o.label}</span>
            {o.count !== undefined && <span className={cx('t-num', on ? 'opacity-70' : 'text-ink-3')}>{o.count}</span>}
          </button>
        )
      })}
    </div>
  )
}

export function Switch({ checked, onChange, label, sub, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; sub?: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        haptic('tap')
        onChange(!checked)
      }}
      className="flex w-full items-center gap-4 py-2 text-left disabled:opacity-50"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-[600] leading-snug">{label}</span>
        {sub && <span className="mt-0.5 block t-small text-ink-2">{sub}</span>}
      </span>
      <span className={cx('flex h-8 w-[3.25rem] shrink-0 items-center rounded-full p-[3px] transition-colors duration-150', checked ? 'justify-end bg-go' : 'justify-start bg-slab-2')}>
        <motion.span layout layoutDependency={checked} transition={spring.press} className="size-[1.625rem] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.35)]" />
      </span>
    </button>
  )
}

export function Stepper({ value, onChange, min = 1, max = 30, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  const { t } = useWords()
  const step = (d: number) => {
    haptic('tap')
    onChange(Math.min(max, Math.max(min, value + d)))
  }
  const btn = 'grid size-12 place-items-center rounded-control bg-slab transition-transform active:scale-90 disabled:opacity-35'
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" aria-label={t('Fewer', 'कम')} className={btn} disabled={value <= min} onClick={() => step(-1)}>
        <Minus size={20} weight="bold" />
      </button>
      <output className="min-w-12 text-center text-2xl t-figure t-num" aria-live="polite">
        {value}
      </output>
      <button type="button" aria-label={t('More', 'ज़्यादा')} className={btn} disabled={value >= max} onClick={() => step(1)}>
        <Plus size={20} weight="bold" />
      </button>
    </div>
  )
}

export function CheckRow({ checked, onChange, children, end }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; end?: ReactNode }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} onClick={() => { haptic(checked ? 'tap' : 'light'); onChange(!checked) }} className="flex min-h-14 w-full items-center gap-3.5 px-4 py-2.5 text-left active:bg-slab">
      <span className={cx('grid size-7 shrink-0 place-items-center rounded-lg transition-colors duration-100', checked ? 'bg-go text-white' : 'shadow-[inset_0_0_0_2px_var(--slab-2)]')}>
        <motion.span initial={false} animate={{ scale: checked ? 1 : 0 }} transition={spring.press} className="grid place-items-center">
          <Check size={18} weight="bold" />
        </motion.span>
      </span>
      <span className="min-w-0 flex-1 font-[560] leading-snug">{children}</span>
      {end}
    </button>
  )
}

/** A handful of fields without ceremony: `const f = useFields({ name: '' })`, then `<Input {...f.bind('name')} />`. */
export function useFields<T extends Record<string, unknown>>(initial: T) {
  const [v, setV] = useState(initial)
  const set = <K extends keyof T>(key: K, value: T[K]) => setV((s) => ({ ...s, [key]: value }))
  return {
    v,
    set,
    reset: (next: T = initial) => setV(next),
    bind: <K extends keyof T>(key: K) => ({
      name: String(key),
      value: v[key] as string,
      onChange: (e: { target: { value: string } }) => set(key, e.target.value as T[K]),
    }),
  }
}
