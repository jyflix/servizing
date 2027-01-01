import { useMemo } from 'react'
import { fmtSpan } from '@shared/duty'
import { addDays, daysBetween, fmtDate, fmtWeekday, istDay, istWeekday, startOfDay } from '@shared/time'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Lamp } from '@/ui/Lamp'
import { Plate } from '@/ui/Plate'
import { crewLine } from './PermitSlip'
import { permitFace, permitState, type Permit } from './words'

const DAYS = 14
const MOST = 40

/** Two weeks on one sheet of paper: a bar for every permit, so two moves on one day are seen before they meet at the lift. */
export function Fortnight({ permits, onPick }: { permits: Permit[]; onPick: (p: Permit) => void }) {
  const wide = useWide()
  const { t } = useWords()
  const today = istDay()
  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => addDays(today, i)), [today])
  const last = days[DAYS - 1]!
  const list = permits.filter((p) => p.fromDay <= last && p.toDay >= today).slice(0, MOST)
  const later = permits.filter((p) => p.fromDay > last)
  if (!wide) return <ByDay permits={permits} onPick={onPick} />
  const grid = { gridTemplateColumns: `9.5rem repeat(${DAYS}, minmax(0, 1fr))` }
  return (
    <div className="card overflow-hidden">
      <div className="grid border-b border-line" style={grid}>
        <span />
        {days.map((d) => {
          const sunday = istWeekday(startOfDay(d)) === 0
          return (
            <span key={d} className={cx('@container border-l border-line py-2.5 text-center', d === today && 'bg-enamel-soft text-enamel-text')}>
              <span className={cx('block t-small', d === today ? '' : sunday ? 'text-stop-text' : 'text-ink-3')}>{fmtWeekday(d, false)}</span>
              <span className="block text-[1.0625rem] font-[720] leading-tight t-num">{Number(d.slice(8))}</span>
              {(d === today || d.endsWith('-01')) && <span className="block t-small text-ink-3 @max-[2.25rem]:hidden">{d === today ? 'Today' : fmtDate(d, { year: false }).split(' ')[1]}</span>}
            </span>
          )
        })}
      </div>
      <ul className="relative">
        <span className="pointer-events-none absolute inset-0 grid" style={grid} aria-hidden>
          <span />
          {days.map((d) => <span key={d} className={cx('border-l border-line/70', d === today ? 'bg-enamel-soft/45' : istWeekday(startOfDay(d)) === 0 && 'bg-slab/45')} />)}
        </span>
        {list.map((p) => {
          const face = permitFace[p.kind]
          const from = Math.max(0, daysBetween(today, p.fromDay))
          const to = Math.min(DAYS - 1, daysBetween(today, p.toDay))
          const asked = p.status === 'asked'
          const span = to - from + 1
          return (
            <li key={p.id} className="relative border-b border-line/60 last:border-0">
              <button type="button" onClick={() => onPick(p)} aria-label={`${p.unit}, ${face.en}, ${fmtSpan(p.fromDay, p.toDay)}, ${permitState(p).en}`} className="group grid min-h-[3.25rem] w-full items-center text-left" style={grid}>
                <span className="flex items-center gap-2 pl-4"><Plate label={p.unit} size="s" /><face.icon size={18} weight="duotone" className="text-ink-2" aria-hidden /></span>
                <span
                  style={{ gridColumn: `${from + 2} / span ${span}` }}
                  className={cx(
                    '@container mx-1 flex h-9 min-w-0 items-center overflow-hidden px-2.5 t-small font-[640] transition-[filter] duration-100 group-hover:brightness-105',
                    p.fromDay < today ? 'rounded-l-none' : 'rounded-l-xl', p.toDay > last ? 'rounded-r-none' : 'rounded-r-xl',
                    asked ? 'bg-bay-soft text-bay-text shadow-[inset_0_0_0_1.5px_var(--bay)]' : p.kind === 'renovation' ? 'bg-slab-2 text-ink' : 'bg-enamel text-white',
                  )}
                >
                  {/* Half a letter says nothing. Which flat it is and what for stands in front of the line. */}
                  <span className="truncate @max-[1.75rem]:hidden">{span > 1 ? [face.en, span > 3 && p.contractor].filter(Boolean).join(', ') : face.short}</span>
                </span>
              </button>
            </li>
          )
        })}
        {!list.length && <li className="relative px-4 py-6 text-ink-2">Nothing in the next two weeks.</li>}
      </ul>
      <footer className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line px-4 py-3 t-small text-ink-2">
        <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded bg-enamel" aria-hidden />Moving, approved</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded bg-slab-2" aria-hidden />Work, approved</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded bg-bay-soft shadow-[inset_0_0_0_1.5px_var(--bay)]" aria-hidden />Waiting for an answer</span>
        {later.length > 0 && <span className="ml-auto">{t(`${later.length} more after that: ${later.slice(0, 3).map((p) => p.unit).join(', ')}`, '')}</span>}
      </footer>
    </div>
  )
}

/** The same on a phone, one day under the other. */
function ByDay({ permits, onPick }: { permits: Permit[]; onPick: (p: Permit) => void }) {
  const { t, day } = useWords()
  const today = istDay()
  const groups = new Map<string, Permit[]>()
  for (const p of permits) {
    const start = p.fromDay < today ? today : p.fromDay
    groups.set(start, [...(groups.get(start) ?? []), p])
  }
  return (
    <div className="card overflow-clip">
      {[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([d, list]) => (
        <section key={d} className="border-b border-line last:border-0">
          <h3 className="bg-slab/50 px-4 py-2 t-label text-ink-2">{day(d)}</h3>
          <ul className="ruled">
            {list.map((p) => {
              const s = permitState(p)
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => onPick(p)} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left active:bg-slab">
                    <Plate label={p.unit} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-[620] leading-snug">{permitFace[p.kind].en}</span>
                      <span className="block t-small text-ink-2 [overflow-wrap:anywhere]">{[p.days > 1 && `until ${fmtSpan(p.toDay, p.toDay)}`, crewLine(p, t)].filter(Boolean).join(' · ') || 'One day'}</span>
                    </span>
                    <span className="flex items-center gap-1.5 t-small text-ink-2"><Lamp tone={s.tone} live={s.live} />{p.status === 'asked' ? 'Waiting' : 'Approved'}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
