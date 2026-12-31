import { ArrowRight, Check, Warning, X } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { cx } from '@/lib/cx'
import { useSettled } from '@/lib/hooks'
import { Button } from '@/ui/Button'
import { Keypad } from '@/ui/Keypad'
import type { Given } from './answers'
import { sideOf, typed } from './dial'
import { Gauge } from './Gauge'
import { useUpkeepWords, withUnit, type Order } from './words'

export type Check = Order['checks'][number]

/** The words of a check, as large as they fit, with the English under the Hindi: that is what is painted on the machine. */
function Asked({ label, large }: { label: string; large?: boolean }) {
  const { hi, say } = useUpkeepWords()
  const words = say(label)
  return (
    <div>
      <h2 className={cx('font-[780] leading-[1.18] [font-stretch:104%] [overflow-wrap:anywhere] [text-wrap:balance]', large ? 'text-[2.125rem]' : 'text-[1.75rem]')}>{words}</h2>
      {hi && words !== label && <p className="mt-1 font-[560] text-ink-2">{label}</p>}
    </div>
  )
}

/** Yes or no, one under each thumb. */
export function TickQuestion({ check, given, onAnswer }: { check: Check; given: Given | undefined; onAnswer: (ok: boolean) => void }) {
  const { t } = useUpkeepWords()
  return (
    <>
      <div className="flex flex-1 flex-col justify-center py-4 text-center">
        <Asked label={check.label} large />
      </div>
      <div className="grid grid-cols-2 gap-3" role="group" aria-label={t('Your answer', 'आपका जवाब')}>
        <Button tone="line" size="xl" icon={X} aria-pressed={given?.ok === false} className={cx('!min-h-24 !text-[1.375rem]', given?.ok === false && '!shadow-[inset_0_0_0_3px_var(--stop)]')} onClick={() => onAnswer(false)}>{t('Not OK', 'ठीक नहीं')}</Button>
        <Button tone="go" size="xl" icon={Check} aria-pressed={given?.ok === true} className="!min-h-24 !text-[1.375rem]" onClick={() => onAnswer(true)}>{t('OK', 'ठीक है')}</Button>
      </div>
    </>
  )
}

/** A number read off the machine. The needle goes where the number goes, so a slip of the thumb is seen before it is sent. */
export function NumberQuestion({ check, given, last, onAnswer }: { check: Check; given: Given | undefined; last: number | null; onAnswer: (value: number) => void }) {
  const { t, range } = useUpkeepWords()
  const [text, setText] = useState(given?.value === undefined ? '' : String(given.value))
  const value = typed(text)
  // `1` on the way to `12` is not too low yet. Too high is too high at once.
  const paused = useSettled(text, 650) === text
  const side = value === null ? 'fine' : sideOf(check, value)
  const off = side === 'high' || (side === 'low' && paused)
  const wide = range(check)
  const signed = (check.min ?? 0) < 0
  const next = () => value !== null && onAnswer(value)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey) return
      if (e.key === '.' || e.key === ',') setText((s) => dot(s))
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) next()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const extra = 'grid flex-1 place-items-center rounded-2xl bg-card font-[700] shadow-[inset_0_0_0_1px_var(--line),inset_0_-3px_0_rgb(0_0_0/0.06)] active:translate-y-px active:bg-slab'
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-evenly gap-1 py-1 text-center">
        <Asked label={check.label} />
        <Gauge item={check} value={value} last={last} className="w-[calc(var(--dial)*1.404)] max-w-full">
          <output className={cx('text-[2.25rem] leading-none t-figure t-num', off && 'text-stop-text', value === null && 'text-ink-3')}>
            {text || '0'}
            {check.unit && <span className="ml-1.5 text-lg font-[640] tracking-normal">{check.unit}</span>}
          </output>
        </Gauge>
        <p aria-live="polite" className={cx('flex min-h-7 items-center gap-1.5 text-[1.0625rem] font-[640]', off ? 'text-stop-text' : value !== null && paused ? 'text-go-text' : 'text-ink-2')}>
          {off && <Warning size={20} weight="fill" aria-hidden />}
          {off ? (side === 'low' ? t(`Too low. It should be ${wide}`, `कम है। होना चाहिए ${wide}`) : t(`Too high. It should be ${wide}`, `ज़्यादा है। होना चाहिए ${wide}`)) : value !== null && paused && wide ? t('Good', 'ठीक है') : [wide && t(`It should be ${wide}`, `होना चाहिए ${wide}`), last !== null && t(`last time ${withUnit(last, check.unit)}`, `पिछली बार ${withUnit(last, check.unit)}`)].filter(Boolean).join(', ')}
        </p>
      </div>
      <div className="mt-1 [&_button]:!h-[var(--key)]">
        <Keypad
          value={text}
          onChange={setText}
          length={8}
          extra={
            <span className="flex gap-2">
              {signed && <button type="button" aria-label={t('Below zero', 'शून्य से नीचे')} className={cx(extra, 'text-2xl')} onClick={() => setText((s) => (s.startsWith('-') ? s.slice(1) : `-${s}`))}>−</button>}
              <button type="button" aria-label={t('Point', 'दशमलव')} className={cx(extra, 'text-3xl')} onClick={() => setText((s) => dot(s))}>.</button>
            </span>
          }
        />
      </div>
      <Button size="xl" full tone={off ? 'bay' : 'enamel'} after={ArrowRight} disabled={value === null} className="mt-2.5 !min-h-16" onClick={next}>
        {off ? t('That is what it says', 'मीटर पर यही है') : t('Next', 'आगे')}
      </Button>
    </>
  )
}
const dot = (s: string) => (s.includes('.') || s.length > 6 ? s : `${s || '0'}.`)
