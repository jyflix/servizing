import { Check, Warning, X } from '@phosphor-icons/react'
import { useState } from 'react'
import { cx } from '@/lib/cx'
import { useSettled } from '@/lib/hooks'
import { Button } from '@/ui/Button'
import type { Given } from './answers'
import { sideOf, typed } from './dial'
import { Gauge } from './Gauge'
import { Pad, useTight } from './Pad'
import { useUpkeepWords, withUnit, type Order } from './words'

export type Check = Order['checks'][number]

/** The words of a check, as large as they fit, with the English under the Hindi: that is what is painted on the machine. */
function Asked({ label, large, tight }: { label: string; large?: boolean; tight: boolean }) {
  const { hi, say } = useUpkeepWords()
  const words = say(label)
  return (
    <div>
      <h2 className={cx('font-[780] leading-[1.18] [font-stretch:104%] [overflow-wrap:anywhere] [text-wrap:balance]', large && !tight ? 'text-[2.125rem]' : 'text-[1.75rem]')}>{words}</h2>
      {hi && words !== label && (!tight || large) && <p className="mt-1 font-[560] text-ink-2">{label}</p>}
    </div>
  )
}

/** Yes or no, one under each thumb. */
export function TickQuestion({ check, given, onAnswer }: { check: Check; given: Given | undefined; onAnswer: (ok: boolean) => void }) {
  const { t } = useUpkeepWords()
  const tight = useTight()
  const big = '!min-h-24 whitespace-nowrap !px-2 !text-[1.375rem]'
  return (
    <>
      <div className={cx('flex flex-1 flex-col justify-center text-center', tight ? 'pb-3 pt-1' : 'py-4')}>
        <Asked label={check.label} large tight={tight} />
      </div>
      <div className="grid grid-cols-2 gap-3" role="group" aria-label={t('Your answer', 'आपका जवाब')}>
        <Button tone="line" size="xl" icon={X} aria-pressed={given?.ok === false} className={cx(big, given?.ok === false && '!shadow-[inset_0_0_0_3px_var(--stop)]')} onClick={() => onAnswer(false)}>{t('Not OK', 'ठीक नहीं')}</Button>
        <Button tone="go" size="xl" icon={Check} aria-pressed={given?.ok === true} className={big} onClick={() => onAnswer(true)}>{t('OK', 'ठीक है')}</Button>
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
  const tight = useTight()
  const next = () => value !== null && onAnswer(value)
  const reading = (className: string) => (
    <output className={cx('whitespace-nowrap leading-none t-figure t-num', off && 'text-stop-text', value === null && 'text-ink-3', className)}>
      {text || '0'}
      {check.unit && <span className="ml-1.5 text-lg font-[640] tracking-normal">{check.unit}</span>}
    </output>
  )
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-evenly gap-1 py-1 text-center">
        <Asked label={check.label} tight={tight} />
        {/* The dial takes what the words and the keys leave. Where that is little, the number stands beside it instead of on it. */}
        <div className="relative max-h-[13.4rem] min-h-[4.5rem] w-full flex-1">
          <div className="absolute inset-0 flex items-center justify-center gap-5 [container-type:size]">
            <Gauge item={check} value={value} last={last} className="!mx-0 w-[min(100cqw,140.4cqh)] shrink-0 [@container(max-height:10rem)]:w-[min(56cqw,140.4cqh)]">{reading('text-[2.25rem] [@container(max-height:10rem)]:hidden')}</Gauge>
            {reading(cx('hidden [@container(max-height:10rem)]:block', text.length > 6 ? 'text-[1.625rem]' : text.length > 4 ? 'text-[2.125rem]' : 'text-[2.625rem]'))}
          </div>
        </div>
        <p aria-live="polite" className={cx('flex min-h-7 items-center gap-1.5 text-[1.0625rem] font-[640]', off ? 'text-stop-text' : value !== null && paused ? 'text-go-text' : 'text-ink-2')}>
          {off && <Warning size={20} weight="fill" className="shrink-0" aria-hidden />}
          {off ? (side === 'low' ? t(`Too low. It should be ${wide}`, `कम है। होना चाहिए ${wide}`) : t(`Too high. It should be ${wide}`, `ज़्यादा है। होना चाहिए ${wide}`)) : value !== null && paused && wide ? t('Good', 'ठीक है') : [wide && t(`It should be ${wide}`, `होना चाहिए ${wide}`), last !== null && !tight && t(`last time ${withUnit(last, check.unit)}`, `पिछली बार ${withUnit(last, check.unit)}`)].filter(Boolean).join(', ')}
        </p>
      </div>
      <Pad value={text} onChange={setText} signed={(check.min ?? 0) < 0} tight={tight} ready={value !== null} tone={off ? 'bay' : 'enamel'} onNext={next} next={off ? t('That is what it says', 'मीटर पर यही है') : t('Next', 'आगे')} />
    </>
  )
}
