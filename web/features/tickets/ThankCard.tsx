import { fmtDate } from '@shared/time'
import { cx } from '@/lib/cx'
import { dateHi, useWords } from '@/lib/i18n'
import { Plate } from '@/ui/Plate'
import { asWritten } from './jobWords'
import { ThankArt } from './ThankArt'
import { thanksFace, type Thanks } from './words'

export interface Card {
  id: string
  kind: Thanks
  note: string
  from: string
  unit: string | null
  title: string | null
  createdAt: Date
}

/** A card from somebody whose tap no longer drips. A picture, their words, their name and their door. */
export function ThankCard({ card: c, className }: { card: Card; className?: string }) {
  const { t } = useWords()
  const f = thanksFace[c.kind]
  return (
    <article className={cx('flex flex-col overflow-hidden rounded-[1.25rem] bg-white p-2.5 text-[#14201a] shadow-[0_1px_2px_rgb(20_32_26/0.12),0_12px_26px_-14px_rgb(20_32_26/0.45)]', className)}>
      <div className="relative">
        <ThankArt kind={c.kind} className="block aspect-[280/140] w-full rounded-[0.75rem]" />
        <h3 className="absolute left-3 top-2.5 rounded-lg px-2.5 py-1 text-[0.9375rem] font-[720] leading-tight text-white" style={{ background: f.ink }}>{t(f.en, f.hi)}</h3>
      </div>
      <div className="flex flex-1 flex-col px-2.5 pb-2 pt-3.5">
        <p className="flex-1 text-[1.1875rem] font-[620] leading-[1.3] [font-stretch:94%] [overflow-wrap:anywhere]" style={{ color: f.ink }}>{c.note || t(f.line.en, f.line.hi)}</p>
        <div className="mt-4 flex items-end justify-between gap-3 border-t-2 border-dotted border-[#c9d2c7] pt-3">
          <p className="min-w-0 leading-tight">
            <span className="block font-[700] [overflow-wrap:anywhere]">{c.from}</span>
            <span className="mt-0.5 line-clamp-2 text-[0.8125rem] font-[500] text-[#47564d]">{c.title ? `${asWritten(c.title, t)}, ` : ''}<span className="whitespace-nowrap">{t(fmtDate(c.createdAt), dateHi(fmtDate(c.createdAt)))}</span></span>
          </p>
          {c.unit && <Plate label={c.unit} size="s" />}
        </div>
      </div>
    </article>
  )
}
