import { ArrowRight, Backspace } from '@phosphor-icons/react'
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { Button, type ButtonTone } from '@/ui/Button'
import { useUpkeepWords } from './words'

const onResize = (l: () => void) => {
  window.addEventListener('resize', l)
  return () => window.removeEventListener('resize', l)
}
const short = () => window.innerHeight / parseFloat(getComputedStyle(document.documentElement).fontSize) < 46
/** A screen that is short for what has to be on it: an old phone, a browser with its address bar, or large words. */
export const useTight = (): boolean => useSyncExternalStore(onResize, short)

const LONG = 8
const dot = (s: string) => (s.includes('.') || s.length > 6 ? s : `${s || '0'}.`)
const minus = (s: string) => (s.startsWith('-') ? s.slice(1) : `-${s}`)
const AREAS = {
  roomy: '"k1 k2 k3" "k4 k5 k6" "k7 k8 k9" "xx k0 zz" "nn nn nn"',
  tight: '"k1 k2 k3 zz" "k4 k5 k6 nn" "k7 k8 k9 nn" "xx k0 k0 nn"',
}

/**
 * Keys for reading a number off a machine, with a point and, where it can freeze, a minus. On a short screen the last key stands
 * beside the digits as it does on a card machine, so that nobody has to scroll to get on. A real keyboard works too.
 */
export function Pad({ value, onChange, signed, tight, ready, tone, onNext, next }: { value: string; onChange: (v: string) => void; signed: boolean; tight: boolean; ready: boolean; tone: ButtonTone; onNext: () => void; next: ReactNode }) {
  const { t } = useUpkeepWords()
  const press = (change: (s: string) => string) => {
    haptic('tap')
    onChange(change(value))
  }
  const digit = (d: string) => press((s) => (s.length < LONG ? s + d : s))
  const back = () => press((s) => s.slice(0, -1))
  const latest = useRef({ press, digit, back, onNext, ready })
  useEffect(() => {
    latest.current = { press, digit, back, onNext, ready }
  })
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const now = latest.current
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey) return
      if (/^\d$/.test(e.key)) now.digit(e.key)
      else if (e.key === 'Backspace') now.back()
      else if (e.key === '.' || e.key === ',') now.press(dot)
      else if (e.key === '-' && signed) now.press(minus)
      else if (e.key === 'Enter' && now.ready && !(e.target instanceof HTMLButtonElement)) now.onNext()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [signed])
  const cell = 'grid min-w-0 place-items-center rounded-2xl bg-card text-[1.75rem] font-[640] shadow-[inset_0_0_0_1px_var(--line),inset_0_-3px_0_rgb(0_0_0/0.06)] transition-[transform,background-color] duration-75 active:translate-y-px active:bg-slab t-num'
  return (
    <div className={cx('grid shrink-0', tight ? 'grid-cols-4 gap-2' : 'grid-cols-3 gap-2.5')} style={{ gridTemplateAreas: AREAS[tight ? 'tight' : 'roomy'], gridTemplateRows: tight ? 'repeat(4, var(--key))' : 'repeat(4, var(--key)) 4rem' }}>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <button key={k} type="button" className={cell} style={{ gridArea: `k${k}` }} onClick={() => digit(k)}>{k}</button>)}
      <span className="flex min-w-0 gap-1.5" style={{ gridArea: 'xx' }}>
        {signed && <button type="button" aria-label={t('Below zero', 'शून्य से नीचे')} className={cx(cell, 'flex-1')} onClick={() => press(minus)}>−</button>}
        <button type="button" aria-label={t('Point', 'दशमलव')} className={cx(cell, 'flex-1')} onClick={() => press(dot)}>.</button>
      </span>
      <button type="button" className={cell} style={{ gridArea: 'k0' }} onClick={() => digit('0')}>0</button>
      <button type="button" aria-label={t('Delete', 'मिटाएं')} className="grid place-items-center rounded-2xl transition-transform duration-75 active:scale-90 active:bg-slab" style={{ gridArea: 'zz' }} onClick={back}><Backspace size={30} weight="bold" /></button>
      <Button size="xl" tone={tone} after={ArrowRight} disabled={!ready} onClick={onNext} style={{ gridArea: 'nn' }} className={cx('!min-h-0 !min-w-0', tight && '!flex-col !gap-2 !px-1.5 !text-lg')}>{next}</Button>
    </div>
  )
}
