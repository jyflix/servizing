import { CaretDown, X } from '@phosphor-icons/react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { daysBetween, istDay, istWeekday, startOfDay } from '@shared/time'
import { useBase } from '@/app/base'
import { cx } from '@/lib/cx'
import { goto } from '@/lib/nav'
import { MachinePicture } from './machineArt'
import { BackLine } from './HandedBack'
import { drawnOf, type Mark, type PlanLine } from './strip'
import { first, nameOf, often, useUpkeepWords } from './words'

const PAGE = 40
const LETTERS = { en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'], hi: ['र', 'सो', 'मं', 'बु', 'गु', 'शु', 'श'] }

/** Sundays a little darker and today in blue, as one background, so that forty rows of thirty days cost nothing to draw. */
function columnsOf(days: string[], today: string): string {
  const w = 100 / days.length
  const bands = days.flatMap((d, i) => {
    const fill = d === today ? 'var(--enamel-soft)' : istWeekday(startOfDay(d)) === 0 ? 'color-mix(in srgb, var(--slab) 55%, transparent)' : null
    return fill ? [`transparent ${i * w}%, ${fill} ${i * w}% ${(i + 1) * w}%, transparent ${(i + 1) * w}%`] : []
  })
  return bands.length ? `linear-gradient(to right, ${bands.join(', ')})` : 'none'
}

/**
 * Every plan is a line and every check a mark on the day it was due. Green on its day; amber stretches to the day it was done; red
 * stretches to today, and grows until somebody goes there. A neglected machine is the one with a long red line.
 */
export function PlanStrip({ lines, days, today, wide, onPlan }: { lines: PlanLine[]; days: string[]; today: string; wide: boolean; onPlan: (l: PlanLine) => void }) {
  const { t, lang, month } = useUpkeepWords()
  const [shown, setShown] = useState(PAGE)
  const columns = useMemo(() => columnsOf(days, today), [days, today])
  const grid = wide ? 'grid grid-cols-[minmax(13rem,17rem)_minmax(0,1fr)_7.5rem]' : ''
  // The last day or two of a month have no room for its name before the next one begins.
  const months = days.flatMap((d, i) => (i === 0 || d.endsWith('-01') ? [{ i, name: month(d) }] : [])).filter((m, k, all) => k > 0 || !all[1] || all[1].i > 2)
  // Four weeks on a small tablet leave less room for a day than its number needs. Then Mondays are named, and today.
  const spare = (d: string) => days.length > 20 && d !== today && (istWeekday(startOfDay(d)) !== 1 || Math.abs(daysBetween(d, today)) === 1) && '@max-[30rem]:invisible'
  return (
    <div className="card overflow-clip">
      <div role="table" aria-label={t('Checks by day', 'दिन के हिसाब से जांच')}>
      {/* The dates stay in sight while the list goes by under them. */}
      <div className={cx(grid, 'sticky top-[calc(4rem+var(--safe-top)+var(--strip,0px))] z-10 rounded-t-card border-b border-line bg-card shadow-[inset_1px_1px_0_var(--line),inset_-1px_0_0_var(--line)]')} aria-hidden>
        {wide && <span />}
        <div className={cx('@container relative h-[4.125rem]', !wide && 'mx-2.5')} style={{ background: columns }}>
          {months.map((m) => <span key={m.i} className="absolute top-1 pl-1 text-[0.75rem] font-[680] leading-none text-ink-2" style={{ left: `${(m.i / days.length) * 100}%` }}>{m.name}</span>)}
          <div className="absolute inset-x-0 bottom-1 grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
            {days.map((d) => (
              <span key={d} className={cx('flex flex-col items-center gap-0.5 text-[0.75rem] leading-none', spare(d), d === today ? 'font-[760] text-enamel-text' : 'text-ink-3')}>
                <span>{LETTERS[lang][istWeekday(startOfDay(d))]}</span>
                <span className={cx('text-[0.8125rem] t-num', d === today ? '' : 'font-[580] text-ink-2')}>{Number(d.slice(8))}</span>
              </span>
            ))}
          </div>
        </div>
        {wide && <span className="self-end px-4 pb-1.5 text-right text-ink-3 t-small">{t('Next', 'अगली')}</span>}
      </div>
      {lines.slice(0, shown).map((l) => <Line key={l.key} line={l} days={days} today={today} wide={wide} grid={grid} columns={columns} onPlan={() => onPlan(l)} />)}
      </div>
      {lines.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE)} className="flex min-h-12 w-full items-center justify-center gap-2 border-t border-line font-[640] text-enamel-text hover:bg-slab/50">
          {t(`Show ${Math.min(PAGE, lines.length - shown)} more of ${lines.length}`, `${lines.length} में से ${Math.min(PAGE, lines.length - shown)} और दिखाएं`)}
          <CaretDown size={16} weight="bold" aria-hidden />
        </button>
      )}
      <Legend returned={lines.some((l) => l.returned)} />
    </div>
  )
}

function Line({ line: l, days, today, wide, grid, columns, onPlan }: { line: PlanLine; days: string[]; today: string; wide: boolean; grid: string; columns: string; onPlan: () => void }) {
  const words = useUpkeepWords()
  const { t, say, due, date } = words
  const stopped = l.plan && !l.plan.active
  const rhythm = l.plan && often(l.plan.everyDays, t)
  const sub = [l.asset && say(l.title), l.asset ? rhythm?.toLowerCase() : rhythm, l.plan?.assignee && first(l.plan.assignee)].filter(Boolean).join(', ')
  const next = l.returned ? t('Handed back', 'वापस आई') : stopped ? t('Stopped', 'रुका हुआ') : l.overdue ? due(-l.overdue) : l.dueToday ? t('Today', 'आज') : l.next ? due(daysBetween(today, l.next)) : ''
  const marks = drawnOf(l.marks, days[0]!, days[days.length - 1]!)
  // On a phone a lift that is serviced once a month would mostly be an empty strip. Its next date is enough.
  const bare = !wide && !marks.length
  // A day is narrower than a finger. Where the next mark is not right beside it, a mark can be touched next to it as well.
  const loose = !wide && marks.every((m, i) => i === marks.length - 1 || daysBetween(m.to, marks[i + 1]!.day) >= 2)
  const tone = l.returned ? 'font-[720] text-bay-text' : l.overdue ? 'font-[720] text-stop-text' : l.dueToday ? 'font-[720] text-enamel-text' : 'text-ink-2'
  return (
    <div role="row" className={cx(grid, 'items-stretch border-b border-line last-of-type:border-b-0', stopped && 'opacity-55')}>
      <div role="rowheader" className="grid min-w-0">
      <button type="button" onClick={onPlan} className={cx('flex min-w-0 items-center gap-3 text-left hover:bg-slab/50 active:bg-slab', wide ? 'min-h-[3.375rem] py-1.5 pl-3.5 pr-2' : cx('min-h-14 w-full px-3', bare ? 'py-2' : 'pb-0.5 pt-2.5'))}>
        {l.kind ? <MachinePicture kind={l.kind} height={28} className="shrink-0" /> : <span className="grid h-7 w-[2.75rem] shrink-0 place-items-center text-ink-3" aria-hidden><Way /></span>}
        <span className="min-w-0 flex-1">
          <span className={cx('block font-[660] leading-tight', wide ? 'line-clamp-2' : '[overflow-wrap:anywhere]')}>{nameOf(l, words)}</span>
          <span className={cx('block text-ink-2 t-small', wide && 'truncate')}>{sub}</span>
          {l.returned && <BackLine reason={l.returned.back!.reason} className="mt-0.5 t-small" />}
        </span>
        {!wide && <span className={cx('shrink-0 text-right t-label', tone)}>{next}</span>}
      </button>
      </div>
      {!bare && (
        <div role="cell" className={cx('relative', wide ? '' : 'mx-2.5 mb-1.5 h-11')} style={{ background: columns }}>
          {marks.map((m) => <OneMark key={`${m.kind}${m.day}`} m={m} days={days} label={markWords(m, words)} loose={loose} />)}
        </div>
      )}
      {wide && <span role="cell" title={l.next ? date(l.next) : undefined} className={cx('self-center px-4 text-right t-label', tone)}>{next}</span>}
    </div>
  )
}

type Words = ReturnType<typeof useUpkeepWords>
function markWords(m: Mark, { t, date, say, problem }: Words): string[] {
  const who = m.work?.assignee ? first(m.work.assignee) : null
  const late = daysBetween(m.day, m.to)
  const what = {
    done: t(`Done${who ? ` by ${who}` : ''}`, `हो गई${who ? `, ${who}` : ''}`),
    late: t(`Done ${late} ${late === 1 ? 'day' : 'days'} late${who ? ` by ${who}` : ''}`, `${late} दिन देर से हुई${who ? `, ${who}` : ''}`),
    skipped: t('Left out', 'छोड़ी गई') + (m.work?.note ? `: ${say(m.work.note)}` : ''),
    missed: t('Nobody did this one', 'यह किसी ने नहीं की'),
    overdue: t(`Waiting for ${late} ${late === 1 ? 'day' : 'days'}`, `${late} दिन से बाकी`),
    today: m.work?.status === 'in_progress' ? t(`Being done${who ? ` by ${who}` : ''}`, `चल रही है${who ? `, ${who}` : ''}`) : t('Due today', 'आज करनी है'),
    due: t(`Due${who ? `, with ${who}` : ''}`, `करनी है${who ? `, ${who}` : ''}`),
    ahead: t('Expected', 'आने वाली'),
  }[m.kind]
  const back = m.work?.status === 'due' && m.work.back
  if (back) return [date(m.day), t(`${first(back.by ?? 'Somebody')} could not do it`, `${first(back.by ?? 'कोई')} नहीं कर पाए`), say(back.reason)]
  return [date(m.day), what, ...(m.work?.problems.slice(0, 2).map(problem) ?? [])]
}

function OneMark({ m, days, label, loose }: { m: Mark; days: string[]; label: string[]; loose: boolean }) {
  const base = useBase()
  const n = days.length
  const start = daysBetween(days[0]!, m.day)
  const end = daysBetween(days[0]!, m.to)
  if (end < 0 || start >= n) return null
  const from = Math.max(0, start)
  const to = Math.min(n - 1, end)
  const cut = start < 0
  const style = { left: `${(from / n) * 100}%`, width: `${((to - from + 1) / n) * 100}%` }
  const face = <Face m={m} span={to - from} cut={cut} />
  const tip = (
    <span className={cx('scheme-dark pointer-events-none absolute bottom-[calc(50%+0.9rem)] z-20 hidden w-max max-w-60 rounded-xl bg-raised px-3 py-2 text-left shadow-lift min-[900px]:group-hover:block min-[900px]:group-focus-visible:block', from > n * 0.7 ? 'right-0' : from < n * 0.2 ? 'left-0' : 'left-1/2 -translate-x-1/2')} aria-hidden>
      <span className="block text-ink-2 t-small">{label[0]}</span>
      <span className="block text-ink t-label">{label[1]}</span>
      {label.slice(2).map((x) => <span key={x} className="block text-stop-text t-small">{x}</span>)}
    </span>
  )
  if (!m.work) return <span className={cx('group absolute inset-y-0 grid place-items-center', m.kind === 'missed' && 'hover:z-10')} style={style} role="img" aria-label={label.join(', ')}>{face}{m.kind !== 'ahead' && tip}</span>
  // Hundreds of finished checks are not hundreds of stops for the Tab key. What still has to be done is.
  const stop = m.kind === 'overdue' || m.kind === 'today' || m.kind === 'due' || m.wrong
  return (
    <Link to={`${base}/upkeep/${m.work.id}`} viewTransition onClick={() => goto('push')} tabIndex={stop ? undefined : -1} aria-label={label.join(', ')} className={cx('group absolute inset-y-0 grid place-items-center outline-none hover:z-10 focus-visible:z-10', loose && 'before:absolute before:-inset-x-2.5 before:inset-y-0')} style={style}>
      {face}
      {tip}
    </Link>
  )
}

const DOT = 'relative block aspect-square w-[min(0.9375rem,78%)] rounded-full transition-transform duration-100 group-hover:scale-[1.22] group-focus-visible:scale-[1.22]'
function Face({ m, span, cut }: { m: Mark; span: number; cut: boolean }) {
  const bad = m.wrong && <span className="absolute -right-1 -top-1 size-2 rounded-full bg-stop ring-2 ring-card" />
  const back = m.work?.status === 'due' && m.work.back && <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-bay ring-2 ring-card" />
  switch (m.kind) {
    case 'done':
      return <span className={cx(DOT, 'bg-go')}>{bad}</span>
    case 'late':
    case 'overdue': {
      const late = m.kind === 'late'
      // From the middle of the day it was due to the middle of the day it was done, or of today.
      const inset = `calc(${50 / (span + 1)}% - 0.46875rem)`
      return (
        <span className="absolute top-1/2 h-[0.9375rem] -translate-y-1/2" style={{ left: cut ? 0 : inset, right: inset }}>
          <span className={cx('absolute inset-0', cut ? 'rounded-r-full' : 'rounded-full', late ? 'bg-bay' : 'bg-stop')} />
          {late && <span className="absolute inset-y-0 right-0 aspect-square rounded-full bg-go ring-2 ring-bay">{bad}</span>}
          {back}
        </span>
      )
    }
    case 'today':
      return <span className={cx(DOT, 'bg-card shadow-[inset_0_0_0_4px_var(--enamel-text)]')}>{back}</span>
    case 'due':
      return <span className={cx(DOT, 'bg-card shadow-[inset_0_0_0_2px_var(--ink-3)]')}>{back}</span>
    case 'ahead':
      return <span className="block size-1.5 rounded-full bg-ink-3/45" />
    case 'skipped':
      return <span className={cx(DOT, 'overflow-hidden bg-slab-2')}><span className="absolute left-1/2 top-[-20%] h-[140%] w-[2px] -translate-x-1/2 rotate-45 bg-ink-3" /></span>
    case 'missed':
      return <span className={cx(DOT, 'grid place-items-center text-stop')}><X size={15} weight="bold" /></span>
  }
}

const Way = () => <svg viewBox="0 0 44 28" width={44} height={28}><path d="M4 23c8 0 6-16 16-16s6 13 14 13 6-9 6-12" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeDasharray="0.1 6" /></svg>

function Legend({ returned }: { returned: boolean }) {
  const { t } = useUpkeepWords()
  const day = istDay()
  const face = (kind: Mark['kind'], wrong = false): ReactNode => <span className="group relative grid h-5 w-5 place-items-center" aria-hidden><Face m={{ kind, day, to: day, wrong, work: null }} span={0} cut={false} /></span>
  const items: [ReactNode, string][] = [
    [face('done'), t('Done on its day', 'अपने दिन पर हुई')],
    [<span key="late" className="relative h-[0.9375rem] w-9" aria-hidden><span className="absolute inset-0 rounded-full bg-bay" /><span className="absolute inset-y-0 right-0 aspect-square rounded-full bg-go ring-2 ring-bay" /></span>, t('Done late', 'देर से हुई')],
    [<span key="over" className="h-[0.9375rem] w-9 rounded-full bg-stop" aria-hidden />, t('Still waiting', 'अब तक बाकी')],
    [face('missed'), t('Missed', 'छूट गई')],
    [face('done', true), t('Something was wrong', 'कुछ गड़बड़ थी')],
    [face('skipped'), t('Left out', 'छोड़ी गई')],
    [face('due'), t('Coming up', 'आने वाली')],
    ...(returned ? [[<span key="back" className="size-2.5 rounded-full bg-bay" aria-hidden />, t('Handed back', 'वापस आई')] as [ReactNode, string]] : []),
  ]
  return <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line px-4 py-3 text-ink-2 t-small">{items.map(([mark, words]) => <li key={words} className="flex items-center gap-2">{mark}{words}</li>)}</ul>
}
