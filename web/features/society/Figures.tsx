import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import type { Finding } from './findings'
import { beforeName, type Period } from './period'

export interface Figure {
  value: string
  label: string
  was?: string | null
  bad?: boolean
}

export const FindingText = ({ say, why }: Finding) => (
  <div className="max-w-[46rem]">
    <h2 className="text-balance text-[clamp(1.5rem,1.1rem+1.6vw,2.125rem)] font-[790] leading-[1.1] [font-stretch:112%] [:lang(hi)_&]:leading-[1.3]">{say}</h2>
    {why && <p className="mt-2.5 text-[1.0625rem] text-ink-2">{why}</p>}
  </div>
)

/** The few numbers a meeting starts from, in one ruled strip, with what they were before under each. */
export function Figures({ items, period }: { items: Figure[]; period: Period }) {
  const { t, lang } = useWords()
  const five = items.length === 5
  return (
    <div>
      <dl className={cx('card grid gap-px overflow-clip bg-line', five ? 'grid-cols-6 min-[760px]:grid-cols-5' : 'grid-cols-2 min-[760px]:grid-cols-4')}>
        {items.map((f, i) => (
          <div key={f.label} className={cx('flex min-w-0 flex-col-reverse justify-end bg-card px-4 py-3.5', five && (i < 3 ? 'col-span-2 min-[760px]:col-span-1' : 'col-span-3 min-[760px]:col-span-1'))}>
            <dt className="mt-1 leading-snug t-label text-ink-2">
              {f.label}
              {f.was !== undefined && f.was !== null && <span className="block t-small text-ink-3">{t(`was ${f.was}`, `पहले ${f.was}`)}</span>}
            </dt>
            <dd className={cx('m-0 text-[1.875rem] t-figure', f.bad && 'text-stop-text')}>{f.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 px-1 t-small text-ink-3">{t(`"Was" is ${beforeName(period, lang)}.`, `"पहले" यानी ${beforeName(period, lang)}।`)}</p>
    </div>
  )
}
