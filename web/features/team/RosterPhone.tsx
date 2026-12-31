import { AirplaneTakeoff, CaretLeft, CaretRight, LockSimple } from '@phosphor-icons/react'
import { istDay } from '@shared/time'
import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { Avatar } from '@/ui/Avatar'
import { IconButton } from '@/ui/Button'
import { DayStrip } from '@/ui/Calendar'
import { Select } from '@/ui/Form'
import { Section } from '@/ui/Surface'
import { patchStyle } from './Days'
import { cellNow, gateCover, keyOf, locked, paint, type Brush, type Cell, type Member, type Week } from './roster'
import { inGroups } from './RosterGrid'
import type { RosterDraft } from './useRosterDraft'
import { jobTitle, shiftFace, useDays } from './words'

interface Props {
  week: Week
  d: RosterDraft
  brush: Brush
  gate: string
  flagged: Set<string>
}

/** Which day, or whose week, stays in view while the list runs: without it the next tap might paint the wrong one. */
const Kept = ({ children }: { children: ReactNode }) => <div className="sticky top-[calc(var(--strip,0px)+3.25rem+var(--safe-top))] z-10 -mx-4 bg-paper px-4 pb-1.5 pt-3">{children}</div>

/** One day at a time: everybody down the page, one tap each. */
export function RosterByDay({ week, d, brush, gate, flagged, day, onDay }: Props & { day: string; onDay: (day: string) => void }) {
  const { t, lang, pick } = useDays()
  const index = Math.max(0, week.days.findIndex((x) => x.day === day))
  const at = week.days[index]!
  const cover = gateCover(week.people, d.draft, index, gate)
  const dot = (x: string) => ([...d.draft.values()].some((s) => s.day === x) ? <span className={cx('size-1.5 rounded-full', x === at.day ? 'bg-white' : 'bg-ink')} /> : null)
  return (
    <div className="-mt-5 space-y-4">
      <Kept><DayStrip days={week.days.map((x) => x.day)} value={at.day} onChange={onDay} label={t('Day', 'दिन')} mark={dot} /></Kept>
      {at.past ? (
        <Locked>{t('This day has passed. Correct it in the attendance book.', 'यह दिन बीत चुका है। इसे हाज़िरी में ठीक करें।')}</Locked>
      ) : (
        cover.guards > 0 && (
          <div className="flex items-center justify-between gap-3 px-1">
            <span className="t-label text-ink-2">{t(`At ${gate}`, gate)}</span>
            <span className="flex gap-1.5">
              {(['A', 'B', 'C'] as const).map((s) => {
                const f = shiftFace[s]
                const n = cover.at[s]
                return <span key={s} aria-label={`${pick(f)}: ${n}`} role="img" className={cx('flex h-8 items-center gap-1.5 rounded-lg px-2.5 t-label font-[700] t-num', !n && 'text-stop-text shadow-[inset_0_0_0_2px_var(--stop)]')} style={n ? patchStyle(s) : undefined}><f.icon size={15} weight="fill" aria-hidden />{n}</span>
              })}
            </span>
          </div>
        )
      )}
      {inGroups(week.people).map((g) => (
        <Section key={g.title[0]} title={<span className="text-ink-2">{t(...g.title)}</span>}>
          <ul className="card ruled overflow-clip">
            {g.people.map((m) => (
              <li key={m.userId}>
                <Line m={m} c={m.cells[index]!} d={d} brush={brush} flag={flagged.has(keyOf(m.userId, at.day))} lead={<Avatar name={m.name} photoId={m.photoId} size={38} />} title={m.name} sub={jobTitle(m, lang)} />
              </li>
            ))}
          </ul>
        </Section>
      ))}
    </div>
  )
}

/** One person at a time: their seven days, one tap each. */
export function RosterByPerson({ week, d, brush, flagged, person, onPerson }: Props & { person: string | null; onPerson: (userId: string) => void }) {
  const { t, date, lang } = useDays()
  const people = inGroups(week.people).flatMap((g) => g.people)
  const at = Math.max(0, people.findIndex((p) => p.userId === person))
  const m = people[at]
  if (!m) return null
  const step = (n: number) => onPerson(people[(at + n + people.length) % people.length]!.userId)
  return (
    <div className="-mt-5 space-y-3">
      <Kept>
        <div className="flex items-center gap-1.5">
          <IconButton icon={CaretLeft} label={t('Person before', 'पिछला व्यक्ति')} onClick={() => step(-1)} className="-ml-2" />
          <div className="min-w-0 flex-1">
            <Select aria-label={t('Person', 'व्यक्ति')} value={m.userId} onChange={(e) => onPerson(e.target.value)} className="font-[660]">
              {inGroups(week.people).map((g) => <optgroup key={g.title[0]} label={t(...g.title)}>{g.people.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}</optgroup>)}
            </Select>
          </div>
          <IconButton icon={CaretRight} label={t('Next person', 'अगला व्यक्ति')} onClick={() => step(1)} className="-mr-2" />
        </div>
      </Kept>
      <p className="px-1 t-label text-ink-2">{jobTitle(m, lang)}{m.post && `, ${m.post}`}</p>
      <ul className="card ruled overflow-clip">
        {m.cells.map((c, i) => (
          <li key={c.day}><Line m={m} c={c} d={d} brush={brush} flag={flagged.has(keyOf(m.userId, c.day))} title={date(c.day)} sub={week.days[i]!.today ? t('Today', 'आज') : ''} /></li>
        ))}
      </ul>
    </div>
  )
}

function Line({ m, c, d, brush, flag, lead, title, sub }: { m: Member; c: Cell; d: RosterDraft; brush: Brush; flag: boolean; lead?: ReactNode; title: string; sub: string }) {
  const { t, pick } = useDays()
  const today = istDay()
  const now = cellNow(d.draft, m, c)
  const f = shiftFace[now.shift]
  const shut = locked(c, today)
  const elsewhere = now.shift !== 'OFF' && now.post && now.post !== m.post
  return (
    <button type="button" disabled={shut} onClick={() => { haptic('tap'); d.change((x) => paint(x, m, c, brush)) }} className="flex min-h-[4rem] w-full items-center gap-3 px-4 py-2 text-left active:bg-slab disabled:active:bg-transparent">
      {lead}
      <span className="min-w-0 flex-1">
        <span className="block font-[640] leading-snug [overflow-wrap:anywhere]">{title}</span>
        <span className="block truncate t-small text-ink-3">{elsewhere ? now.post : sub}</span>
      </span>
      <span className={cx('relative flex h-11 w-[7.25rem] shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 t-label font-[680]', shut && !c.onLeave && 'opacity-50')} style={c.onLeave ? { background: 'repeating-linear-gradient(-45deg, var(--slab) 0 6px, transparent 6px 12px)', color: 'var(--ink-2)' } : patchStyle(now.shift, !now.rostered)}>
        {c.onLeave ? <AirplaneTakeoff size={18} weight="fill" aria-hidden /> : <f.icon size={18} weight="fill" aria-hidden />}
        <span className="truncate">{c.onLeave ? t('Leave', 'छुट्टी') : pick(f)}</span>
        {now.painted && <span className="absolute -right-1 -top-1 size-3 rounded-full bg-ink shadow-[0_0_0_2px_var(--card)]"><span className="sr-only">{t('not saved', 'सेव नहीं')}</span></span>}
        {flag && <span aria-hidden className="absolute inset-0 rounded-xl shadow-[inset_0_0_0_3px_var(--bay)]" />}
      </span>
    </button>
  )
}

const Locked = ({ children }: { children: string }) => (
  <p className="flex items-center gap-2.5 rounded-control bg-slab px-4 py-3 t-label text-ink-2"><LockSimple size={18} weight="fill" className="shrink-0" aria-hidden />{children}</p>
)
