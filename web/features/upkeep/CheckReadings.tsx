import { useMemo, useState } from 'react'
import { cx } from '@/lib/cx'
import { Section } from '@/ui/Surface'
import { BandChart, outside } from './BandChart'
import { numberLines, type NumberLine } from './history'
import { useUpkeepWords, withUnit, type Detail } from './words'

/** What the crew has read off this machine, check after check, against what it should be. A slow leak shows here weeks before it is a fault. */
export function CheckReadings({ history, wide }: { history: Detail['history']['items']; wide: boolean }) {
  const { t } = useUpkeepWords()
  const list = useMemo(() => numberLines(history).filter((l) => l.values.filter((v) => v !== null).length > 1), [history])
  const [at, setAt] = useState<number | null>(null)
  if (!list.length) return null
  return (
    <Section title={t('Readings', 'मीटर के नंबर')}>
      {/* Side by side on a phone as well: four of them under each other would push what was done to the machine out of sight. */}
      <div className={cx('grid gap-2.5 min-[900px]:gap-3', list.length > 1 && 'grid-cols-2')}>{list.map((l) => <OneReading key={l.item.label} line={l} at={at} onAt={setAt} small={!wide && list.length > 1} />)}</div>
    </Section>
  )
}

function OneReading({ line: l, at, onAt, small }: { line: NumberLine; at: number | null; onAt: (i: number | null) => void; small: boolean }) {
  const { say, range, on, date, dated } = useUpkeepWords()
  const { min, max, unit } = l.item
  const band = min === undefined && max === undefined ? null : { from: min, to: max }
  const last = l.values.findLastIndex((v) => v !== null)
  const i = at !== null && l.values[at] !== null && l.values[at] !== undefined ? at : last
  const v = l.values[i]!
  return (
    <section className={cx('card flex min-w-0 flex-col', small ? 'p-3' : 'p-4')}>
      <header className={cx('flex flex-1', small ? 'flex-col justify-between gap-1' : 'items-start justify-between gap-3')}>
        <h3 className={cx('min-w-0 font-[660]', small ? 'text-[0.9375rem] leading-tight' : 'leading-snug')}>{say(l.item.label)}</h3>
        <p className={cx('shrink-0 leading-tight', !small && 'text-right')}>
          <span className={cx('text-xl t-figure', !small && 'block', outside(v, band) && 'text-stop-text')}>{withUnit(v, unit)}</span>
          <span className={cx('text-ink-3 t-small', small ? 'ml-1.5 whitespace-nowrap' : 'mt-1 block')}>{small ? dated(l.days[i]!, false) : on(l.days[i]!)}</span>
        </p>
      </header>
      <div className="mt-2">
        <BandChart values={l.values} band={band} at={at} onAt={onAt} height={small ? 84 : 104} label={`${say(l.item.label)}${range(l.item) ? `, ${range(l.item)}` : ''}`} say={(k) => `${date(l.days[k]!)}: ${l.values[k] === null || l.values[k] === undefined ? '-' : withUnit(l.values[k], unit)}`} ends={small ? [dated(l.days[0]!, false), ''] : [date(l.days[0]!), date(l.days.at(-1)!)]} />
      </div>
    </section>
  )
}
