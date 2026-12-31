import { ArrowDown, ArrowUp } from '@phosphor-icons/react'
import { memo, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { TREES, type TreeId } from '@shared/catalog'
import { fmtDate } from '@shared/time'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { goto } from '@/lib/nav'
import { Select } from '@/ui/Form'
import { compared, ends, measures, type Measure, type MeasureId, type Portfolio, type Society } from './measures'

/** The society's tree, as a dot. Its name is always beside it. */
export const TreeDot = ({ tree, className }: { tree: string; className?: string }) => (
  <span aria-hidden className={cx('inline-block size-2.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.18)]', className)} style={{ background: TREES[tree as TreeId].bloom }} />
)

type Key = MeasureId | 'name' | 'licences'
/** 1 puts the best first, -1 the worst. */
interface Sort {
  key: Key
  dir: 1 | -1
}
const licenceDays = (s: Society) => s.nextLicence?.daysLeft ?? null

function sorted(list: Society[], { key, dir }: Sort): Society[] {
  const m = compared.find((x) => x.id === key)
  const value = (s: Society): number | null => (m ? (m.of(s) === null ? null : m.of(s)! * (m.up ? 1 : -1)) : licenceDays(s))
  return [...list].sort((a, b) => {
    if (key === 'name') return a.name.localeCompare(b.name) * dir
    const [x, y] = [value(a), value(b)]
    // Whoever has nothing to measure waits at the end, whichever way round it is.
    if (x === null || y === null) return x === y ? a.name.localeCompare(b.name) : x === null ? 1 : -1
    return (y - x) * dir || a.name.localeCompare(b.name)
  })
}

/** Every society against every other, on the things a builder is judged by. */
export const Compare = memo(function Compare({ portfolio: p, view, picked, onPick, onOver }: { portfolio: Portfolio; view: MeasureId; picked: string | null; onPick: (id: string) => void; onOver: (id: string | null) => void }) {
  const wide = useWide()
  const [sort, setSort] = useState<Sort>({ key: 'complaints', dir: -1 })
  // The table follows what the street is showing, until somebody sorts it by hand.
  const [seen, setSeen] = useState(view)
  if (seen !== view) {
    setSeen(view)
    if (view in measures) setSort({ key: view, dir: -1 })
  }
  const rows = useMemo(() => sorted(p.societies, sort), [p.societies, sort])
  return wide ? <Desk p={p} rows={rows} sort={sort} setSort={setSort} picked={picked} onPick={onPick} onOver={onOver} /> : <Ranking p={p} rows={rows} sort={sort} setSort={setSort} picked={picked} onPick={onPick} />
})

/** Last month to this month as a slope. All slopes of a column share a scale, so a steep one is a real change. */
function Slope({ was, now, range }: { was: number | null; now: number | null; range: number }) {
  if (now === null || was === null) return <span className="inline-block w-6" />
  // Centred on the figure beside it: the figure says how much, the line only which way and how fast.
  const rise = Math.max(-1, Math.min(1, (now - was) / (range || 1))) * 6
  return (
    <svg width={24} height={18} viewBox="0 0 24 18" aria-hidden className="inline-block shrink-0 text-ink-3">
      <path d={`M3 ${9 + rise}L20 ${9 - rise}`} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={20} cy={9 - rise} r={2.6} fill="currentColor" />
    </svg>
  )
}
/** The largest change anybody in this column has seen. */
const rangeOf = (m: Measure, list: readonly Society[]): number =>
  Math.max(0, ...list.map((s) => {
    const [now, was] = [m.of(s), m.was(s)]
    return now === null || was === null ? 0 : Math.abs(now - was)
  }))

/** Best is underlined with a solid line and furthest behind with a broken one, so neither needs its colour. */
const mark = { best: 'font-[760] underline decoration-solid decoration-[2.5px] underline-offset-[5px] decoration-go', worst: 'font-[760] underline decoration-dashed decoration-[2.5px] underline-offset-[5px] decoration-stop' }
/** `className` is for the words about the line, which is not drawn where the figures need its room. */
const Legend = ({ className }: { className?: string }) => (
  <p className="flex flex-wrap items-center gap-x-4 gap-y-1 t-small text-ink-2">
    <span className={mark.best}>Best</span>
    <span className={mark.worst}>Furthest behind</span>
    <span className={className}>The line runs from last month to now.</span>
  </p>
)

function licence(s: Society): ReactNode {
  const l = s.nextLicence
  if (!l) return <span className="text-ink-3">None</span>
  return (
    <span title={`${l.title}, ${fmtDate(l.expiresOn, { year: true })}`}>
      <span className={cx(l.daysLeft < 0 ? 'font-[720] text-stop-text' : l.daysLeft <= 30 ? 'font-[720] text-bay-text' : '')}>{l.daysLeft < 0 ? 'Expired' : l.daysLeft === 0 ? 'Today' : `${l.daysLeft} days`}</span>
      {s.licencesDue > 1 && <span className="ml-1 text-ink-3">+{s.licencesDue - 1}</span>}
    </span>
  )
}

interface Parts {
  p: Portfolio
  rows: Society[]
  sort: Sort
  setSort: (s: Sort) => void
  picked: string | null
  onPick: (id: string) => void
}

function Desk({ p, rows, sort, setSort, picked, onPick, onOver }: Parts & { onOver: (id: string | null) => void }) {
  const marks = useMemo(() => new Map(compared.map((m) => [m.id, { ...ends(m, p.societies), range: rangeOf(m, p.societies) }])), [p.societies])
  const head = (key: Key, label: string) => {
    const on = sort.key === key
    return (
      <th key={key} scope="col" aria-sort={on ? (sort.dir === 1 ? 'descending' : 'ascending') : undefined} className={cx('px-2 py-3 align-bottom t-small font-[600] first:pl-4 last:pr-4 @min-[66rem]:whitespace-nowrap @min-[66rem]:px-2.5 @min-[66rem]:first:pl-5 @min-[66rem]:last:pr-5', key === 'name' ? 'text-left' : 'text-right', on ? 'text-ink' : 'text-ink-3')}>
        <button type="button" onClick={() => setSort(on ? { key, dir: sort.dir === 1 ? -1 : 1 } : { key, dir: key === 'name' ? 1 : -1 })} title={key === 'name' ? 'Sort by name' : on && sort.dir === -1 ? 'Best first' : 'Furthest behind first'} className="inline-flex min-h-8 items-center gap-1 rounded-md hover:text-ink">
          {on && key !== 'name' && (sort.dir === 1 ? <ArrowUp size={12} weight="bold" aria-hidden /> : <ArrowDown size={12} weight="bold" aria-hidden />)}
          {label}
        </button>
      </th>
    )
  }
  return (
    <section className="@container">
      <header className="mb-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-1">
        <h2 className="t-heading">Side by side</h2>
        <Legend className="@max-[66rem]:hidden" />
      </header>
      {/* `relative`, so that the words only a screen reader hears are held in here too and do not widen the page. */}
      <div className="card relative overflow-x-auto">
        <table className="w-full border-collapse text-[0.9375rem]">
          <thead>
            <tr>
              {head('name', 'Society')}
              {compared.map((m) => head(m.id, m.id === 'firstVisit' ? 'First visit' : m.id === 'onTime' ? 'On time' : m.id === 'complaints' ? 'Late now' : m.label))}
              {head('licences', 'Next licence')}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} onPointerEnter={() => onOver(s.id)} onPointerLeave={() => onOver(null)} className={cx('border-t border-line', picked === s.id ? 'bg-enamel-soft' : 'hover:bg-slab/45')}>
                <th scope="row" className="py-2 pl-4 pr-2 text-left font-[450] @min-[66rem]:pl-5 @min-[66rem]:pr-2.5">
                  <button type="button" aria-pressed={picked === s.id} onClick={() => onPick(s.id)} title="Bring it forward" className="flex min-h-11 w-full items-center gap-3 rounded-lg text-left">
                    <TreeDot tree={s.tree} />
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate font-[660]">{s.name}</span>
                      <span className="block truncate t-small text-ink-2">{s.status === 'onboarding' ? 'Being set up' : s.city}</span>
                    </span>
                  </button>
                </th>
                {compared.map((m) => {
                  const n = m.of(s)
                  const was = m.was(s)
                  const { best, worst, range } = marks.get(m.id)!
                  const place = best.includes(s.id) ? 'best' : worst.includes(s.id) ? 'worst' : null
                  return (
                    <td key={m.id} className="px-2 py-2 text-right t-num @min-[66rem]:px-2.5">
                      {n === null ? (
                        <span className="t-small text-ink-3">{m.none}</span>
                      ) : (
                        <Link to={`/hq/society/${s.id}/${m.page}`} viewTransition onClick={() => goto('push')} title={was === null ? undefined : `${m.say(was)} ${m.id === 'score' ? 'the quarter before' : 'a month ago'}`} className="inline-flex min-h-9 items-center gap-2 rounded-md hover:text-enamel-text">
                          {/* The figures have to fit first. */}
                          <span className="contents @max-[66rem]:hidden"><Slope was={was} now={n} range={range} /></span>
                          <span className={place ? mark[place] : undefined}>{m.say(n)}</span>
                          {place && <span className="sr-only">, {place === 'best' ? 'the best' : 'furthest behind'}</span>}
                        </Link>
                      )}
                    </td>
                  )
                })}
                <td className="py-2 pl-2 pr-4 text-right t-num @min-[66rem]:pl-2.5 @min-[66rem]:pr-5">
                  <Link to={`/hq/society/${s.id}/licences`} viewTransition onClick={() => goto('push')} className="inline-flex min-h-9 items-center rounded-md hover:text-enamel-text">{licence(s)}</Link>
                </td>
              </tr>
            ))}
          </tbody>
          {rows.length > 1 && (
            <tfoot>
              <tr className="border-t-2 border-slab-2 font-[660]">
                <th scope="row" className="py-3.5 pl-4 pr-2 text-left font-[660] @min-[66rem]:pl-5 @min-[66rem]:pr-2.5">All together</th>
                {compared.map((m) => {
                  const n = m.of(p.totals)
                  return <td key={m.id} className="px-2 py-3.5 text-right t-num @min-[66rem]:px-2.5">{n === null ? '' : m.say(n)}</td>
                })}
                <td className="py-3.5 pl-2.5 pr-5 text-right t-num">{p.totals.licencesDue} due</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  )
}

/** On a phone, one measure at a time: a league table that can be read with a thumb. */
function Ranking({ p, rows, sort, setSort, picked, onPick }: Parts) {
  const m = compared.find((x) => x.id === sort.key) ?? measures.complaints
  const { best, worst } = ends(m, p.societies)
  const range = rangeOf(m, p.societies)
  const total = m.of(p.totals)
  return (
    <section>
      <header className="mb-2.5 flex items-center justify-between gap-3 px-1">
        <h2 className="shrink-0 t-heading">Side by side</h2>
        <Select aria-label="Compare by" value={m.id} onChange={(e) => setSort({ key: e.target.value as MeasureId, dir: -1 })} className="!h-11 max-w-[13rem] font-[600]">
          {compared.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </Select>
      </header>
      <ol className="card ruled overflow-clip">
        {rows.map((s) => {
          const n = m.of(s)
          const place = best.includes(s.id) ? 'best' : worst.includes(s.id) ? 'worst' : null
          return (
            <li key={s.id}>
              <button type="button" aria-pressed={picked === s.id} onClick={() => onPick(s.id)} className={cx('flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-slab', picked === s.id && 'bg-enamel-soft')}>
                <TreeDot tree={s.tree} />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate font-[640]">{s.name}</span>
                  <span className="block truncate t-small text-ink-2">{s.status === 'onboarding' ? 'Being set up' : s.city}</span>
                </span>
                {n === null ? <span className="t-small text-ink-3">{m.none}</span> : <><Slope was={m.was(s)} now={n} range={range} /><span className={cx('min-w-14 text-right t-num', place ? mark[place] : 'font-[600]')}>{m.say(n)}{place && <span className="sr-only">, {place === 'best' ? 'the best' : 'furthest behind'}</span>}</span></>}
              </button>
            </li>
          )
        })}
        {rows.length > 1 && total !== null && (
          <li className="flex min-h-12 items-center justify-between px-4 font-[660]"><span>All together</span><span className="t-num">{m.say(total)}</span></li>
        )}
      </ol>
      <div className="mt-2.5 px-1"><Legend /></div>
    </section>
  )
}
