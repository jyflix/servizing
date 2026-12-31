import type { CSSProperties, ReactNode } from 'react'
import { useWords } from '@/lib/i18n'
import { cx } from '@/lib/cx'
import { Plate } from '@/ui/Plate'
import { addressOf } from './words'

const bite = 'radial-gradient(circle at 50% 0, #0000 4.2px, #000 4.8px)'
const biteUp = 'radial-gradient(circle at 50% 100%, #0000 4.2px, #000 4.8px)'
const solid = 'linear-gradient(#000 0 0)'
const tears: Record<'top' | 'bottom' | 'both', CSSProperties> = {
  top: { mask: `${bite} top / 15px 9px repeat-x, ${solid} 0 9px / 100% calc(100% - 9px) no-repeat` },
  bottom: { mask: `${biteUp} bottom / 15px 9px repeat-x, ${solid} 0 0 / 100% calc(100% - 9px) no-repeat` },
  both: { mask: `${bite} top / 15px 9px repeat-x, ${biteUp} bottom / 15px 9px repeat-x, ${solid} 0 9px / 100% calc(100% - 18px) no-repeat` },
}

/** A leaf from the society's bill book, torn along its holes. Bills and receipts are always on one, so people know them on sight. */
export function Paper({ children, className, torn = 'top' }: { children: ReactNode; className?: string; torn?: keyof typeof tears }) {
  return (
    <div className="[filter:drop-shadow(0_0_0.6px_var(--ink-3))_drop-shadow(0_6px_16px_rgb(10_18_14/0.09))] print:[filter:none]">
      <div className={cx('bg-card print:!bg-white', className)} style={tears[torn]}>
        {children}
      </div>
    </div>
  )
}

/** The society's name and address at the head of anything it signs. */
export function Letterhead({ society, unit, what }: { society: { name: string; address: string; city: string; state: string; pincode: string }; unit: string; what: string }) {
  return (
    <header className="flex items-start justify-between gap-4 border-b-[3px] border-double border-line pb-4">
      <div className="min-w-0">
        <p className="text-xl font-[780] leading-tight [font-stretch:112%]">{society.name}</p>
        <p className="mt-1 t-small text-ink-2">{addressOf(society)}</p>
      </div>
      <div className="shrink-0 text-right">
        <Plate label={unit} />
        <p className="mt-1.5 t-small text-ink-3">{what}</p>
      </div>
    </header>
  )
}

/** One line of a printed form: the words that never change, and what was written in. */
export function Written({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 border-b border-dashed border-line py-2.5 leading-snug">
      <span className="t-small text-ink-3">{label}</span>
      <span className={cx('min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]', strong ? 'text-[1.0625rem] font-[680]' : 'font-[600]')}>{children}</span>
    </p>
  )
}

/** The line at the foot of everything the office prints. */
export function MadeByComputer() {
  const { t } = useWords()
  return <p className="t-small text-ink-3">{t('Made by computer, so it carries no signature.', 'कंप्यूटर से बना है, इसलिए हस्ताक्षर नहीं हैं।')}</p>
}
