import { Bank, Certificate as Seal, Paperclip, ShieldCheck, type Icon } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { createElement } from 'react'
import type { AssetKind } from '@shared/upkeep'
import { cx } from '@/lib/cx'
import { spring } from '@/motion/tokens'
import { Stamp } from '@/ui/Moments'
import { kindIcon, useUpkeepWords, type Licence } from './words'

const ABOUT: [RegExp, AssetKind][] = [[/\blifts?\b/i, 'lift'], [/generator|\bdg\b/i, 'dg'], [/\bfire\b/i, 'fire'], [/sewage|\bstp\b|pollution/i, 'stp'], [/\bpool\b/i, 'pool'], [/transformer|electrical/i, 'transformer'], [/water|borewell/i, 'wtp'], [/solar/i, 'solar']]
/** The picture on the seal: what the paper is about, as far as its name says. */
const sealOf = (title: string): Icon => {
  const about = ABOUT.find(([re]) => re.test(title))
  return about ? kindIcon[about[1]] : /insurance|policy/i.test(title) ? ShieldCheck : /society|registration|occupancy/i.test(title) ? Bank : Seal
}

/** How long it still runs, the way it is said aloud. */
export function useLeft() {
  const { t } = useUpkeepWords()
  return (l: Pick<Licence, 'daysLeft'>): string => {
    const n = Math.abs(l.daysLeft)
    if (l.daysLeft < 0) return t(`Over for ${n} ${n === 1 ? 'day' : 'days'}`, `${n} दिन पहले खत्म`)
    if (l.daysLeft === 0) return t('Ends today', 'आज खत्म')
    return n > 400 ? t(`${Math.round(n / 365 * 10) / 10} years left`, `${Math.round(n / 365 * 10) / 10} साल बाकी`) : t(`${n} ${n === 1 ? 'day' : 'days'} left`, `${n} दिन बाकी`)
  }
}

const foot: Record<Licence['state'], string> = { expired: 'bg-stop text-white', soon: 'bg-bay text-bay-ink', ok: 'bg-slab text-ink-2' }

/**
 * One licence as the paper it is: who gave it, what for, its number and its last day, with the seal at the bottom. The strip under it
 * says how long it still holds. `tilt` hangs it a little off level, as paper on a wall is.
 */
export function Certificate({ licence: l, tilt = 0, large, pinned, onOpen }: { licence: Licence; tilt?: number; large?: boolean; pinned?: boolean; onOpen: () => void }) {
  const { t, dated } = useUpkeepWords()
  const left = useLeft()
  const over = l.state === 'expired'
  return (
    <motion.button type="button" onClick={onOpen} initial={{ rotate: tilt * 4 }} animate={{ rotate: tilt }} transition={spring.barrier} style={{ originX: 0.5, originY: 0 }} className={cx('group @container relative flex w-full flex-col rounded-[5px] text-left shadow-[0_1px_2px_rgb(0_0_0/0.18),0_10px_22px_-12px_rgb(0_0_0/0.5)] transition-[filter] duration-100 hover:brightness-[1.03]', large ? '' : 'h-full')}>
      {pinned && <span className={cx('absolute -top-1.5 left-1/2 z-10 size-4 -translate-x-1/2 rounded-full shadow-[inset_-1px_-2px_2px_rgb(0_0_0/0.3),0_2px_2px_rgb(0_0_0/0.3)]', over ? 'bg-stop' : l.state === 'soon' ? 'bg-bay' : 'bg-go')} aria-hidden />}
      <span className={cx('relative flex flex-1 flex-col items-center rounded-t-[5px] bg-[light-dark(#fffdf6,#2b2d27)] px-3.5 text-center', large ? 'pb-5 pt-7' : 'pb-4 pt-6')}>
        <span className="pointer-events-none absolute inset-[7px] rounded-[2px] border border-[light-dark(#c9b98d,#6d6750)]" aria-hidden />
        <span className="pointer-events-none absolute inset-[10px] rounded-[1px] border border-[light-dark(#e5dcc0,#45432f)]" aria-hidden />
        <span className="line-clamp-2 min-h-[2.1em] text-ink-2 t-small">{l.authority || t('Licence', 'लाइसेंस')}</span>
        <span className={cx('mt-1.5 line-clamp-3 font-[780] leading-[1.14] [font-stretch:104%] [overflow-wrap:anywhere]', large ? 'text-[1.5rem]' : 'text-[1.0625rem]')}>{l.title}</span>
        {/* The stamp goes where the number stands, and the number is one tap away. */}
        {l.number && (!over || large) && <span className="mt-1.5 max-w-full truncate text-ink-3 t-small t-num">{l.number}</span>}
        <span className="mt-auto flex w-full items-end justify-between gap-2 pt-4">
          <span className="text-left leading-tight"><span className="block text-ink-3 t-small">{t('Valid till', 'कब तक')}</span><span className={cx('block font-[720]', 'whitespace-nowrap', large ? 'text-lg' : 'text-[0.875rem]')}>{dated(l.expiresOn)}</span></span>
          {/* On the smallest phones the day needs the place of the seal. */}
          <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-[light-dark(#b23a2a,#8f3a2e)] @max-[8.5rem]:hidden text-[#ffe9d8] shadow-[0_0_0_3px_light-dark(#d9786a55,#5b2b24)]" aria-hidden>{createElement(sealOf(l.title), { size: 22, weight: 'duotone' })}</span>
        </span>
        {over && <span className={cx('absolute left-1/2 -translate-x-1/2 -translate-y-1/2', large ? 'top-[76%]' : 'top-[61%]')} aria-hidden><Stamp tone="stop" size="m" land={false} className={large ? '!text-[2rem]' : '!text-[1.375rem]'}>{t('Over', 'खत्म')}</Stamp></span>}
      </span>
      <span className={cx('flex items-center justify-between gap-2 rounded-b-[5px] px-4 font-[680]', large ? 'min-h-12 text-lg' : 'min-h-9 text-[0.9375rem]', foot[l.state])}>
        <span className="pt-[0.08em]">{left(l)}</span>
        {l.fileId && <Paperclip size={17} weight="bold" className="shrink-0 opacity-80" aria-label={t('There is a copy', 'कॉपी मौजूद है')} />}
      </span>
    </motion.button>
  )
}
