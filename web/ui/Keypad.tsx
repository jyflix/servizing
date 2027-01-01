import { ArrowClockwise, Backspace, WarningCircle } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Spinner } from './Button'

/** Big keys for one thumb, and a physical keyboard works too. */
export function Keypad({ value, onChange, length, onFull, size = 'm', extra }: { value: string; onChange: (v: string) => void; length: number; onFull?: (v: string) => void; size?: 'm' | 'l'; extra?: ReactNode }) {
  const { t } = useWords()
  const latest = useRef({ value, onChange, onFull })
  useEffect(() => {
    latest.current = { value, onChange, onFull }
  })
  const press = (k: string) => {
    const { value: v, onChange: set, onFull: full } = latest.current
    haptic('tap')
    if (k === 'back') return set(v.slice(0, -1))
    if (v.length >= length) return
    const next = v + k
    set(next)
    if (next.length === length) full?.(next)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey) return
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') press('back')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const cell = cx('grid place-items-center rounded-2xl bg-card text-[1.75rem] font-[640] leading-none shadow-[inset_0_0_0_1px_var(--line),inset_0_-3px_0_rgb(0_0_0/0.06)] transition-[transform,background-color] duration-75 active:translate-y-px active:bg-slab t-num', size === 'l' ? 'h-[clamp(2.75rem,9.6dvh,4.5rem)] text-[2.1rem]' : 'h-[clamp(2.75rem,9.6dvh,4rem)]')
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => (
        <button key={k} type="button" className={cell} onClick={() => press(k)}>
          {k}
        </button>
      ))}
      <span className="grid place-items-stretch">{extra}</span>
      <button type="button" className={cell} onClick={() => press('0')}>
        0
      </button>
      <button type="button" aria-label={t('Delete', 'मिटाएं')} className={cx(cell, 'bg-transparent shadow-none')} onClick={() => press('back')}>
        <Backspace size={30} weight="bold" />
      </button>
    </div>
  )
}

/**
 * The digits typed so far, one window each. `shake` changes to say "wrong", and `wrong` says why, in the place of the empty windows:
 * no key moves under the thumb, and the first digit of the next try takes it away.
 */
export function CodeWindows({ value, length, shake = 0, wrong, tone, className }: { value: string; length: number; shake?: number; wrong?: string | null; tone?: 'plain' | 'good'; className?: string }) {
  const { t } = useWords()
  const line = useRef<HTMLParagraphElement>(null)
  const says = !value && wrong
  // Whoever moved the list to reach the lowest keys has to see what came of the code: on a phone on its side it would be above the edge.
  useLayoutEffect(() => {
    if (says) line.current!.scrollIntoView({ block: 'nearest' })
  }, [says, shake])
  const moves = { initial: false as const, animate: shake ? { x: [0, -10, 9, -7, 5, 0] } : { x: 0 }, transition: { duration: 0.36 } }
  if (says)
    return (
      <motion.p ref={line} key={shake} {...moves} role="alert" className="flex min-h-14 items-center gap-3 rounded-control bg-stop px-4 py-2 font-[680] leading-snug text-white">
        <WarningCircle size={26} weight="fill" className="shrink-0" aria-hidden />
        {wrong}
      </motion.p>
    )
  return (
    <motion.div key={shake} {...moves} className={cx('flex justify-center gap-2', className)} aria-label={t(`${value.length} of ${length} digits`, `${length} में से ${value.length} अंक`)} role="img">
      {Array.from({ length }, (_, i) => (
        <span key={i} className={cx('relative grid h-14 w-11 place-items-center overflow-hidden rounded-xl bg-card text-[1.75rem] font-[700] shadow-[inset_0_0_0_1.5px_var(--slab-2)] t-num', i === value.length && 'shadow-[inset_0_0_0_2.5px_var(--enamel-text)]', tone === 'good' && 'bg-go-soft text-go-text shadow-none')}>
          <AnimatePresence initial={false} mode="popLayout">
            {value[i] && (
              <motion.span key={value[i]} initial={{ y: 22, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.05 } }} transition={spring.quick}>
                {value[i]}
              </motion.span>
            )}
          </AnimatePresence>
        </span>
      ))}
    </motion.div>
  )
}

/** In the place of the windows: digits nobody could look up, because the signal was gone. One tap tries them again, and nobody types them twice. */
export function AgainButton({ code, busy, why, onClick, className }: { code: string; busy: boolean; why?: string; onClick: () => void; className?: string }) {
  const { t } = useWords()
  const digits = `${code.slice(0, 3)} ${code.slice(3)}`
  return (
    <button type="button" disabled={busy} onClick={onClick} className={cx('flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-bay px-4 py-2 text-lg font-[720] text-bay-ink active:brightness-95', className)}>
      {busy ? <Spinner size={24} /> : <ArrowClockwise size={24} weight="bold" className="shrink-0" aria-hidden />}
      <span className={why ? 'min-w-0 text-left leading-snug' : undefined}>
        {t(`Try ${digits} again`, `${digits} फिर देखें`)}
        {why && <span role="alert" className="block text-[0.9375rem] font-[560]">{why}</span>}
      </span>
    </button>
  )
}

/**
 * Windows and keys under each other, and side by side where a phone lies on its side: the lowest keys would be below the edge. What comes
 * third, another way to go on, stands below both of them, or below the windows.
 */
export function CodeDesk({ children }: { children: ReactNode }) {
  return (
    <div className="@container">
      <div className="space-y-5 sideways:@min-[27rem]:grid sideways:@min-[27rem]:grid-cols-2 sideways:@min-[27rem]:grid-rows-[auto_1fr] sideways:@min-[27rem]:items-start sideways:@min-[27rem]:gap-x-6 sideways:@min-[27rem]:gap-y-4 sideways:@min-[27rem]:space-y-0 sideways:@min-[27rem]:[&>:nth-child(2)]:row-span-2">{children}</div>
    </div>
  )
}

/**
 * A typed code. One real input under drawn windows: autofill from an SMS, paste and screen readers all work,
 * which separate boxes break.
 */
export function CodeInput({ value, onChange, length, onFull, label, shake = 0, autoFocus, error }: { value: string; onChange: (v: string) => void; length: number; onFull?: (v: string) => void; label: string; shake?: number; autoFocus?: boolean; error?: string | null }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-center t-label">
        {label}
      </label>
      <div className="relative mx-auto w-fit max-w-full">
        <CodeWindows value={value} length={length} shake={shake} />
        <input
          id={id}
          value={value}
          autoFocus={autoFocus}
          data-autofocus={autoFocus || undefined}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d*"
          maxLength={length}
          aria-invalid={Boolean(error) || undefined}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, length)
            onChange(v)
            if (v.length === length && v !== value) onFull?.(v)
          }}
          className="absolute inset-0 size-full cursor-text opacity-0"
        />
      </div>
      {error && (
        <p role="alert" className="mt-2.5 text-center t-label text-stop-text">
          {error}
        </p>
      )}
    </div>
  )
}
