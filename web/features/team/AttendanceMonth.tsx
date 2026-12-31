import { CalendarBlank, DownloadSimple, Printer, UsersThree } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { memo, useState } from 'react'
import { fmtMonth, istDay, istWeekday, startOfDay } from '@shared/time'
import { useSociety } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { print } from '@/lib/download'
import { useWide } from '@/lib/hooks'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { MonthGrid, MonthNav } from '@/ui/Calendar'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Sheet } from '@/ui/Sheet'
import { AbsentStrike, LateNotch, markClass } from './Days'
import { useGrid } from './grid'
import type { MonthView } from './marks'
import { MarkSheet, type OneDay } from './MarkSheet'
import { downloadMonth, usePrintMonth } from './register'
import { jobTitle, markFace, MARKS, useDays } from './words'

type PersonMonth = MonthView['people'][number]
type Cell = PersonMonth['cells'][number]

/** The whole month on one sheet: people down the side, days across. Days nobody wrote down stay hollow. */
export function AttendanceMonth({ month, onMonth, onDay }: { month: string; onMonth: (m: string) => void; onDay: (day: string) => void }) {
  const api = useApi()
  const wide = useWide()
  const society = useSociety()
  const { t, dated } = useDays()
  const q = useQuery(api.team.attendance.queryOptions({ month }))
  const book = q.data?.view === 'month' ? q.data : undefined
  const sheet = usePrintMonth(book)
  const now = istDay().slice(0, 7)
  const blank = Boolean(book?.people.length) && month < now && book!.people.every((p) => p.cells.every((c) => !c.status))
  const [open, setOpen] = useState<OneDay | null>(null)
  const [person, setPerson] = useState<string | null>(null)
  const one = book?.people.find((p) => p.userId === person) ?? null
  const pick = (p: PersonMonth, c: Cell) => c.day <= istDay() && setOpen({ userId: p.userId, name: p.name, day: c.day, shift: c.shift, status: c.status, marked: c.marked })
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthNav month={month} onChange={onMonth} max={now} className="max-[899px]:w-full" />
        <div className="flex gap-2 max-[899px]:grid max-[899px]:w-full max-[899px]:grid-cols-2">
          <Button tone="line" size="s" icon={Printer} disabled={!book?.people.length || blank} onClick={print}>{t('Print', 'प्रिंट')}</Button>
          <Button tone="line" size="s" icon={DownloadSimple} disabled={!book?.people.length || blank} onClick={() => book && downloadMonth(book, society.code)}>{t('Spreadsheet', 'एक्सेल फ़ाइल')}</Button>
        </div>
      </div>
      <Await query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(d) =>
          d.view !== 'month' ? null : !d.people.length ? (
            <Empty icon={UsersThree} title={t('Nobody worked here that month', 'उस महीने यहां कोई नहीं था')} />
          ) : blank ? (
            <Empty icon={CalendarBlank} title={t(`Nothing was written down in ${fmtMonth(month)}`, `${dated(fmtMonth(month))} में कुछ दर्ज नहीं हुआ`)} action={<Button tone="slab" onClick={() => onMonth(now)}>{t('This month', 'यह महीना')}</Button>}>
              {t('To fill in an old day, open One day and pick its date.', 'पुराना दिन भरने के लिए "एक दिन" खोलकर तारीख चुनें।')}
            </Empty>
          ) : (
            <>
              {wide ? <Grid book={d} onPick={pick} onDay={onDay} /> : <People book={d} onPick={setPerson} />}
              <Legend />
            </>
          )
        }
      </Await>
      <Sheet open={Boolean(one) && !open} onClose={() => setPerson(null)} title={one?.name}>{one && <OneMonth month={month} person={one} onPick={(c) => pick(one, c)} />}</Sheet>
      <MarkSheet entry={open} onClose={() => setOpen(null)} />
      {sheet}
    </div>
  )
}

function Legend() {
  const { t, pick } = useDays()
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 px-1 t-small text-ink-2">
      {MARKS.map((s) => (
        <li key={s} className="flex items-center gap-1.5"><span aria-hidden className={cx('relative size-4 overflow-hidden rounded-[0.3rem]', markClass(s, true))}>{s === 'late' && <LateNotch />}{s === 'absent' && <AbsentStrike />}</span>{pick(markFace[s])}</li>
      ))}
      <li className="flex items-center gap-1.5"><span aria-hidden className={cx('size-4 rounded-[0.3rem]', markClass(null, true))} />{t('Not written down', 'दर्ज नहीं')}</li>
    </ul>
  )
}

const sunday = (day: string) => istWeekday(startOfDay(day)) === 0

function Grid({ book, onPick, onDay }: { book: MonthView; onPick: (p: PersonMonth, c: Cell) => void; onDay: (day: string) => void }) {
  const { t, date, letter } = useDays()
  const today = istDay()
  const g = useGrid(book.people.length, book.days.length)
  const totals = [t('Days', 'दिन'), t('Late', 'देर'), t('Leave', 'छुट्टी'), t('Absent', 'गैर'), t('Hours', 'घंटे')]
  return (
    <div className="card overflow-x-auto">
      <div ref={g.box} role="grid" tabIndex={-1} aria-label={t('Attendance for the month', 'महीने की हाज़िरी')} onKeyDown={g.onKeyDown} className="grid min-w-[62rem] pb-2" style={{ gridTemplateColumns: `minmax(10.5rem, 1.6fr) repeat(${book.days.length}, minmax(1.2rem, 1fr)) repeat(4, 2.9rem) 3.9rem` }}>
        <div role="row" className="contents">
          <span role="columnheader" aria-label={t('Name', 'नाम')} className="sticky left-0 z-10 rounded-tl-card bg-card px-4 py-2.5 t-small text-ink-3 shadow-[inset_1px_1px_0_var(--line)]">{t('Name', 'नाम')}</span>
          {book.days.map((d) => (
            <span key={d} role="columnheader">
              <button type="button" tabIndex={-1} disabled={d > today} title={t(`Everyone on ${date(d)}`, `${date(d)} को सभी`)} onClick={() => onDay(d)} className={cx('w-full rounded-md pb-1.5 pt-2 text-center text-[0.75rem] leading-tight t-num enabled:hover:bg-slab disabled:cursor-default', d === today ? 'font-[760] text-enamel-text' : sunday(d) ? 'text-stop-text' : 'text-ink-3')}>{letter(d)}<br />{Number(d.slice(8))}</button>
            </span>
          ))}
          {totals.map((w) => <span key={w} role="columnheader" className="self-end pb-1.5 pr-1.5 text-right text-[0.75rem] text-ink-3 last:pr-4">{w}</span>)}
        </div>
        {book.people.map((p, r) => <PersonLine key={p.userId} person={p} r={r} focus={g.at.r === r ? g.at.c : r === 0 && g.at.r >= book.people.length ? 0 : -1} today={today} onPick={onPick} onFocus={(c) => g.setAt({ r, c })} />)}
      </div>
    </div>
  )
}

/** Drawn again only when its own days change: thirty people make a thousand cells. */
const PersonLine = memo(
  function PersonLine({ person: p, r, focus, today, onPick, onFocus }: { person: PersonMonth; r: number; focus: number; today: string; onPick: (p: PersonMonth, c: Cell) => void; onFocus: (c: number) => void }) {
    const { t, pick, date, lang } = useDays()
    const n = p.totals
    const sums = [n.present + n.late + n.halfDay, n.late, n.leave, n.absent, Math.round(n.minutes / 60)]
    return (
      <div role="row" className="contents">
        <span role="rowheader" aria-label={p.name} className="sticky left-0 z-10 flex min-w-0 items-center border-t border-line bg-card py-1.5 pl-4 pr-2 shadow-[inset_1px_0_0_var(--line)]"><span className="min-w-0"><span className="block truncate t-label font-[640]">{p.name}</span><span className="block truncate text-[0.75rem] text-ink-3">{jobTitle(p, lang)}</span></span></span>
        {p.cells.map((c, i) => {
          const past = c.day < today
          const before = c.day < p.since
          const say = c.status ? pick(markFace[c.status]) : before ? t('not here yet', 'तब यहां नहीं थे') : past ? t('not written down', 'दर्ज नहीं') : t('to come', 'आगे')
          return (
            <span key={c.day} role="gridcell" className="border-t border-line p-px py-1.5">
              <button type="button" data-at={`${r}:${i}`} tabIndex={focus === i ? 0 : -1} onFocus={() => onFocus(i)} disabled={c.day > today || (before && !c.status)} onClick={() => onPick(p, c)} title={`${p.name}, ${date(c.day)}: ${say}`} aria-label={`${date(c.day)}: ${say}`} className={cx('relative grid h-7 w-full place-items-center overflow-hidden rounded-[0.35rem] text-[0.6875rem] font-[700] [font-stretch:80%] disabled:cursor-default', before && !c.status ? 'text-ink-3' : markClass(c.status, past), c.status === null && past && !before && 'border-dashed', c.day === today && 'outline-[1.5px] -outline-offset-1 outline-enamel-text/50')}>
                {c.status === 'late' && <LateNotch />}
                {before && !c.status && <span aria-hidden>·</span>}
                <span className="relative">{c.status === 'leave' || c.status === 'absent' ? markFace[c.status].letter : ''}</span>
              </button>
            </span>
          )
        })}
        {sums.map((v, i) => <span key={i} role="gridcell" className={cx('self-stretch border-t border-line pr-1.5 pt-[0.7rem] text-right t-label t-num last:pr-4', i === 0 || i === 4 ? 'font-[680]' : v ? '' : 'text-transparent')}>{v}</span>)}
      </div>
    )
  },
  (a, b) => a.person === b.person && a.focus === b.focus && a.today === b.today,
)

/** On a phone each person is one line with their month as a thread of small marks. */
function People({ book, onPick }: { book: MonthView; onPick: (userId: string) => void }) {
  const { t, lang } = useDays()
  const today = istDay()
  return (
    <ul className="card ruled overflow-clip">
      {book.people.map((p) => {
        const n = p.totals
        return (
          <li key={p.userId}>
            <button type="button" onClick={() => onPick(p.userId)} className="block w-full px-4 py-3 text-left active:bg-slab">
              <span className="flex items-center gap-3">
                <Avatar name={p.name} photoId={p.photoId} size={36} />
                <span className="min-w-0 flex-1"><span className="block truncate font-[640]">{p.name}</span><span className="block truncate t-small text-ink-3">{jobTitle(p, lang)}</span></span>
                <span className="shrink-0 text-right leading-tight"><span className="text-xl t-figure">{n.present + n.late + n.halfDay}</span><span className="block t-small text-ink-3">{t('days', 'दिन')}</span></span>
              </span>
              <span aria-hidden className="mt-2.5 flex gap-[2px]">
                {p.cells.map((c) => <span key={c.day} className={cx('relative h-4 min-w-0 flex-1 overflow-hidden rounded-[2px]', c.status === 'week_off' ? 'bg-slab' : c.status === 'present' || c.status === 'late' ? 'bg-go' : c.status === 'absent' ? 'bg-stop' : c.status === 'leave' ? 'bg-enamel' : c.status === 'half_day' ? '[background:linear-gradient(0deg,var(--go)_50%,var(--go-soft)_50%)]' : c.day < today ? 'shadow-[inset_0_0_0_1px_var(--ink-3)]' : 'bg-slab/50')}>{c.status === 'late' && <span className="absolute inset-x-0 top-0 h-[35%] bg-bay" />}</span>)}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function OneMonth({ month, person: p, onPick }: { month: string; person: PersonMonth; onPick: (c: Cell) => void }) {
  const { pick, date, t } = useDays()
  const today = istDay()
  const byDay = new Map(p.cells.map((c) => [c.day, c]))
  const dayCell = (day: string) => {
    const c = byDay.get(day)
    if (!c) return null
    return (
      <button type="button" disabled={day > today} onClick={() => onPick(c)} aria-label={`${date(day)}: ${c.status ? pick(markFace[c.status]) : t('not written down', 'दर्ज नहीं')}`} className={cx('relative grid h-11 w-full place-items-center overflow-hidden rounded-[0.625rem] font-[620] t-num active:scale-90 disabled:opacity-50', markClass(c.status, day < today), day === today && 'shadow-[inset_0_0_0_2.5px_var(--enamel-text)]')}>
        {c.status === 'late' && <LateNotch />}
        {c.status === 'absent' && <AbsentStrike />}
        <span className="relative">{Number(day.slice(8))}</span>
      </button>
    )
  }
  return <div className="space-y-4 pb-3"><MonthGrid month={month} cell={dayCell} /><Legend /></div>
}
