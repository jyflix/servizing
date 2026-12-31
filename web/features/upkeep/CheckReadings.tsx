import { useQueries } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import type { CheckItem } from '@shared/settings'
import { istDay } from '@shared/time'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { Skeleton } from '@/ui/Feedback'
import { BandChart, outside } from './BandChart'
import { useUpkeepWords, withUnit, type Work } from './words'

const MOST = 14
interface Line {
  item: CheckItem
  days: string[]
  values: (number | null)[]
}

/** What the crew has read off this machine, check after check, against what it should be. A slow leak shows here weeks before it is a fault. */
export function CheckReadings({ work, wide }: { work: Work[]; wide: boolean }) {
  const api = useApi()
  const done = useMemo(() => work.filter((w) => w.status === 'done' && w.checkCount > 0).slice(0, MOST), [work])
  const full = useQueries({ queries: done.map((w) => api.assets.workOrder.queryOptions({ workId: w.id }, { staleTime: Infinity })) })
  const ready = full.every((q) => !q.isPending)
  const orders = full.map((q) => q.data).filter((o) => o !== undefined)
  const [at, setAt] = useState<number | null>(null)
  if (!done.length) return null
  if (!ready) return <Skeleton className="h-40 rounded-card" />
  // Oldest first. A reading is the same reading when it has the same words, even in a list that has been edited since.
  const past = orders.toReversed()
  const lines = new Map<string, Line>()
  past.forEach((o, i) =>
    o.checks.forEach((c) => {
      if (c.kind !== 'number') return
      const line = lines.get(c.label) ?? { item: c, days: past.map((p) => istDay(p.doneAt!)), values: past.map(() => null) }
      line.item = c
      line.values[i] = c.value
      lines.set(c.label, line)
    }),
  )
  const list = [...lines.values()].filter((l) => l.values.filter((v) => v !== null).length > 1)
  if (!list.length) return null
  // Side by side on a phone as well: four of them under each other would push what was done to the machine out of sight.
  return <div className={cx('grid gap-2.5 min-[900px]:gap-3', list.length > 1 && 'grid-cols-2')}>{list.map((l) => <OneReading key={l.item.label} line={l} at={at} onAt={setAt} small={!wide && list.length > 1} />)}</div>
}

function OneReading({ line: l, at, onAt, small }: { line: Line; at: number | null; onAt: (i: number | null) => void; small: boolean }) {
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
