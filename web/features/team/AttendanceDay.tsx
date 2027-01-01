import { ArrowUUpLeft, CheckCircle, Checks, MoonStars, PencilSimple } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { SHIFTS, type DayStatus } from '@shared/duty'
import { addDays, istDay, istMinutes, MINUTE, minutesOf } from '@shared/time'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useMedia, useNow } from '@/lib/hooks'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button, IconButton } from '@/ui/Button'
import { DayStrip } from '@/ui/Calendar'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Section } from '@/ui/Surface'
import { LateNotch, markClass } from './Days'
import { useMarks, type DayRow, type DayView, type Marks } from './marks'
import { MarkSheet, mayMark, type OneDay } from './MarkSheet'
import { shiftOver } from './ShiftRibbon'
import { UNDO_MS } from './useHeld'
import { jobTitle, markFace, startsAt, useBoss, useDays } from './words'

const QUICK: readonly DayStatus[] = ['present', 'late', 'leave', 'absent']
/** Room for a whole line of the register beside the menu: a name, two times and four answers. */
const useSheet = () => useMedia('(min-width: 1000px)')
const roleOrder = ['guard', 'technician', 'supervisor', 'helpdesk', 'accountant', 'admin']

/** The book for one day. Whoever nobody can vouch for comes first, each with four answers one tap away. */
export function AttendanceDay({ day, onDay }: { day: string; onDay: (day: string) => void }) {
  const api = useApi()
  const { t } = useDays()
  const today = istDay()
  // The last three weeks, or the days around an older one: a strip that leaves days out would be read wrong.
  const last = day < addDays(today, -20) ? addDays(day, 10) : today
  const days = useMemo(() => Array.from({ length: 21 }, (_, i) => addDays(last, i - 20)), [last])
  const q = useQuery(api.team.attendance.queryOptions({ day }, { staleTime: 0, refetchInterval: 5 * MINUTE }))
  return (
    <div className="space-y-6">
      <DayStrip days={days} value={day} onChange={onDay} label={t('Day', 'दिन')} />
      <Await query={q} skeleton={<SkeletonRows rows={7} />}>{(d) => (d.view === 'day' ? <Book key={d.day} book={d} onDay={onDay} /> : null)}</Await>
    </div>
  )
}

function Book({ book, onDay }: { book: DayView; onDay: (day: string) => void }) {
  const api = useApi()
  const { t } = useDays()
  const wide = useSheet()
  const me = useMe()
  const now = useNow(60_000)
  const isToday = book.day === istDay()
  // Until the morning shift begins, whoever works the night stands in the book of the day before. Not every society has somebody there.
  const early = isToday && istMinutes(now) < minutesOf(SHIFTS.A.from)
  const before = useQuery(api.team.attendance.queryOptions({ day: addDays(book.day, -1) }, { enabled: early }))
  const nights = early && before.data?.view === 'day' ? before.data.people.filter((r) => r.shift === 'C' || r.state === 'on_duty') : []
  const night = nights.length > 0
  const [on, short] = (['on_duty', 'missing'] as const).map((state) => nights.filter((r) => r.state === state).length) as [number, number]
  const nightWords = short
    ? on ? t(`Night shift: ${on} on duty, ${short} not here.`, `रात की शिफ्ट: ${on} ड्यूटी पर, ${short} नहीं आए।`) : t('Nobody has come for the night shift.', 'रात की शिफ्ट में कोई नहीं आया।')
    : on ? t('The night shift is still on duty.', 'रात की शिफ्ट अभी ड्यूटी पर है।') : ''
  const marks = useMarks(book.day, book.people)
  const [open, setOpen] = useState<OneDay | null>(null)
  const rows = useMemo(() => [...book.people].sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role) || a.name.localeCompare(b.name)), [book.people])
  // On days gone by, a shift nobody came to or wrote down is what still needs a word from somebody.
  const needs = (r: DayRow) => (isToday ? r.state === 'missing' : !r.marked && r.shift !== 'OFF')
  // Whoever has been answered for stays in place until the whole list is done, so nothing moves under a thumb on its way down.
  const [done, setDone] = useState<string[]>([])
  /** Whoever was marked by "all of them". */
  const [swept, setSwept] = useState<string[]>([])
  const ask = rows.filter((r) => needs(r) || done.includes(r.userId))
  const settled = done.length > 0 && ask.every((r) => !needs(r) && !marks.held[r.userId])
  useEffect(() => {
    if (!settled) return
    const timer = setTimeout(() => setDone([]), 900)
    return () => clearTimeout(timer)
  }, [settled])
  const mark = (userId: string, status: DayStatus) => {
    if (ask.some((r) => r.userId === userId)) setDone((d) => [...d.filter((x) => x !== userId), userId])
    marks.mark(userId, status)
  }
  const rest = rows.filter((r) => !ask.includes(r))
  const inState = (...states: DayRow['state'][]) => rest.filter((r) => states.includes(r.state))
  const lists = isToday
    ? ([[t('On duty', 'ड्यूटी पर'), inState('on_duty')], [t('Coming later', 'बाद में आएंगे'), inState('expected')], [t('Gone home', 'घर गए'), inState('finished')], [t('Away', 'छुट्टी या गैरहाज़िर'), inState('leave', 'absent', 'week_off')]] as const)
    : ([[t('Came to work', 'काम पर आए'), rest.filter((r) => r.status === 'present' || r.status === 'late' || r.status === 'half_day')], [t('Away', 'छुट्टी या गैरहाज़िर'), rest.filter((r) => r.status === 'leave' || r.status === 'absent' || r.status === 'week_off' || (!r.status && r.shift === 'OFF'))]] as const)
  const list = (people: DayRow[], asks?: boolean) =>
    people.map((r) => (
      <motion.li key={r.userId} exit={{ opacity: 0, x: 60, transition: { duration: 0.16 } }} transition={spring.calm}>
        <BookRow row={r} marks={{ ...marks, mark }} needs={asks} onOpen={() => setOpen(r)} />
      </motion.li>
    ))
  // A day from before the app, or one the supervisor was away: nearly everybody was there, so start from that.
  const blank = ask.filter((r) => needs(r) && !marks.held[r.userId] && mayMark(me, r.userId))
  const everyone = () => {
    setSwept(blank.map((r) => r.userId))
    blank.forEach((r) => mark(r.userId, 'present'))
  }
  // One tap wrote them all, so one tap takes them all back.
  const loose = swept.filter((id) => marks.held[id] && !marks.held[id].sent)
  const allHere = loose.length > 1 ? (
    <Button size="s" tone="line" icon={ArrowUUpLeft} onClick={() => loose.forEach(marks.undo)}>{t(`Undo all ${loose.length}`, `सभी ${loose.length} वापस`)}</Button>
  ) : (
    !isToday && blank.length > 3 && <Button size="s" tone="line" icon={Checks} onClick={everyone}>{t(`Mark all ${blank.length} present`, `सभी ${blank.length} हाज़िर लिखें`)}</Button>
  )
  const askTitle = !isToday ? t('Nobody wrote these down', 'इनका दिन दर्ज नहीं है') : ask.every((r) => shiftOver(r, now)) ? t('Did not come', 'नहीं आए') : t('Not here yet', 'अभी नहीं आए')
  const groups = [[askTitle, ask, true] as const, ...lists.map(([title, people]) => [title, people, false] as const)].filter(([, people]) => people.length)
  const count = (people: readonly DayRow[], asks: boolean) => (asks ? people.filter((r) => needs(r) && !marks.held[r.userId]).length : people.length)
  if (!rows.length) return <Empty title={t('Nobody was on the team that day', 'उस दिन टीम में कोई नहीं था')} />
  // The overview sends people here because somebody has not come. The page has to say the same, also once that has been written down.
  const absent = isToday ? rows.filter((r) => r.state === 'absent').map((r) => r.name) : []
  const settledWords = !isToday
    ? t('Every shift of this day is written down.', 'इस दिन की हर शिफ्ट दर्ज है।')
    : absent.length
      ? t(`${named(absent, 'and', 'more')} ${absent.length === 1 ? 'is' : 'are'} absent today. Nobody else is missing.`, `आज ${named(absent, 'और', 'लोग')} गैरहाज़िर हैं। बाकी सबका पता है।`)
      : t('Nobody is missing right now.', 'अभी कोई बाकी नहीं है।')
  return (
    <div className="space-y-6">
      {night && (
        <p className={cx('flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-card px-4 py-3 font-[620]', short ? 'bg-bay-soft' : 'bg-slab')}>
          <MoonStars size={24} weight="duotone" className="shrink-0 text-ink-2" aria-hidden />
          <span className="min-w-0 flex-1 basis-56">{nightWords ? `${nightWords} ${t('It stands in the book of yesterday.', 'वह कल के पन्ने पर लिखी है।')}` : t('The night shift stands in the book of yesterday.', 'रात की शिफ्ट कल के पन्ने पर लिखी है।')}</span>
          <Button size="s" tone="line" onClick={() => onDay(addDays(book.day, -1))}>{t('Open yesterday', 'कल का पन्ना खोलें')}</Button>
        </p>
      )}
      {!ask.length && !night && !(early && before.isPending) && <p className="flex items-center gap-3 rounded-card bg-go-soft px-4 py-3.5 font-[620] text-go-text"><CheckCircle size={26} weight="duotone" className="shrink-0" aria-hidden />{settledWords}</p>}
      {wide ? (
        // One page of the register: the same columns from top to bottom, with a line where the kind of person changes.
        <div className="card @container overflow-clip pb-1">
          <div className={cx(COLUMNS, 'px-4 pb-1 pt-3 t-small text-ink-3')}><span>{t('Name', 'नाम')}</span><span>{t('Shift', 'शिफ्ट')}</span><span>{t('Came', 'आए')}<span className={UNDER}>{t(', left', ', गए')}</span></span><span className={BESIDE}>{t('Left', 'गए')}</span></div>
          {groups.map(([title, people, asks]) => (
            <section key={title}>
              <h2 className={cx('flex items-baseline gap-2 border-t border-line px-4 pb-1.5 pt-3.5 t-heading', asks && 'bg-bay-soft/60')}>{title}<span className="font-[500] text-ink-3 t-num">{count(people, asks)}</span>{asks && <span className="ml-auto">{allHere}</span>}</h2>
              <ul className={cx('ruled', asks && 'bg-bay-soft/60')}><AnimatePresence initial={false}>{list(people, asks)}</AnimatePresence></ul>
            </section>
          ))}
        </div>
      ) : (
        groups.map(([title, people, asks]) => <Section key={title} title={title} count={count(people, asks)} action={asks ? allHere : undefined}><ul className={cx('card ruled overflow-clip', asks && '!bg-bay-soft')}><AnimatePresence initial={false}>{list(people, asks)}</AnimatePresence></ul></Section>)
      )}
      <MarkSheet entry={open} onClose={() => setOpen(null)} />
    </div>
  )
}

/** `Sunita Sharma`, `Sunita Sharma and Raju Solanki`, `Sunita Sharma, Raju Solanki and 3 more` */
const named = (list: readonly string[], and: string, more: string): string =>
  list.length > 3 ? `${list.slice(0, 2).join(', ')} ${and} ${list.length - 2} ${more}` : [list.slice(0, -1).join(', '), list.at(-1)].filter(Boolean).join(` ${and} `)

/** With less room, when they left stands under when they came, and with less still, as with large letters on a tablet, the four answers under the name. */
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_5.25rem_4.75rem_2.75rem] items-center gap-x-3 gap-y-2 @min-[43rem]:grid-cols-[minmax(0,1fr)_5.25rem_4.75rem_17rem_2.75rem] @min-[62rem]:grid-cols-[minmax(0,1fr)_8rem_5.5rem_5.5rem_21rem_2.75rem]'
const UNDER = '@min-[62rem]:hidden'
const BESIDE = 'hidden @min-[62rem]:block'
const ANSWERS = 'col-span-full row-start-2 @min-[43rem]:col-auto @min-[43rem]:row-auto'

function BookRow({ row: r, marks, needs, onOpen }: { row: DayRow; marks: Marks; needs?: boolean; onOpen: () => void }) {
  const wide = useSheet()
  const me = useMe()
  const { t, time, shift, lang, mins } = useDays()
  const held = marks.held[r.userId]
  const status = held?.value ?? (r.marked ? r.status : null)
  const mine = !mayMark(me, r.userId)
  const boss = useBoss()
  // A tap that would wipe out the time somebody came in opens the full entry instead.
  const tap = (s: DayStatus) => (r.inAt && (s === 'leave' || s === 'absent') ? onOpen() : marks.mark(r.userId, s))
  const plan = r.shift === 'OFF' ? t('Day off', 'छुट्टी का दिन') : shift(r.shift)
  const starts = r.shift === 'OFF' ? '' : startsAt(r.shift)
  const by = r.markedBy ? t(`written by ${r.markedBy}`, `${r.markedBy} ने लिखा`) : ''
  const guess = needs && r.status === 'absent' && !r.marked
  const said = held ? (
    <div className={cx('grid grid-cols-2 gap-1.5', !wide && 'mt-3')} role="status">
      <span className={cx('relative grid min-h-11 place-items-center overflow-hidden rounded-xl font-[680]', markClass(held.value, true))}>{held.value === 'late' && <LateNotch />}{t(markFace[held.value].en, markFace[held.value].hi)}</span>
      {held.sent ? <span className="grid min-h-11 place-items-center t-label text-ink-2">{t('Saved', 'सेव हो गया')}</span> : <button type="button" onClick={() => marks.undo(r.userId)} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-card font-[660] shadow-[inset_0_0_0_1.5px_var(--slab-2)] active:scale-95"><ArrowUUpLeft size={18} weight="bold" aria-hidden />{t('Undo', 'वापस')}</button>}
    </div>
  ) : null
  const burn = held && !held.sent && <motion.span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] origin-left bg-enamel" initial={{ scaleX: 1 }} animate={{ scaleX: 0 }} transition={{ duration: UNDO_MS / 1000, ease: 'linear' }} />
  const who = (sub: string) => (
    <button type="button" onClick={onOpen} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl text-left">
      <Avatar name={r.name} photoId={r.photoId} size={38} />
      <span className="min-w-0 flex-1">
        <span className="block font-[640] leading-snug [overflow-wrap:anywhere]">{r.name}</span>
        <span className="mt-0.5 block t-small text-ink-2">{sub}</span>
      </span>
    </button>
  )
  if (wide)
    return (
      <div className={cx(COLUMNS, 'relative px-4 py-2')}>
        {who([jobTitle(r, lang), status === 'half_day' && t('half day', 'आधा दिन'), by, guess && t('counts as absent for now', 'अभी गैरहाज़िर माना गया')].filter(Boolean).join(', '))}
        <span className="t-label text-ink-2">{plan}{starts && <span className="block t-small text-ink-3">{t(`from ${starts}`, `${starts} से`)}</span>}</span>
        <span className="t-label t-num">{r.inAt && time(r.inAt)}{r.lateBy > 0 && <span className="block t-small text-bay-text">+{mins(r.lateBy)}</span>}{r.outAt && <span className={cx('block text-ink-3', UNDER)}>{time(r.outAt)}</span>}</span>
        <span className={cx('t-label t-num', BESIDE)}>{r.outAt && time(r.outAt)}</span>
        <div className={ANSWERS}>{said || (mine ? <span className="t-small text-ink-3">{t(`${boss} keeps yours`, `आपकी ${boss} लिखते हैं`)}</span> : <Quick value={status} onPick={tap} name={r.name} quiet={!needs} />)}</div>
        {!mine && <IconButton icon={PencilSimple} label={t(`Times and note for ${r.name}`, `${r.name} का समय और नोट`)} onClick={onOpen} className="text-ink-3 hover:text-ink" />}
        {burn}
      </div>
    )
  return (
    <div className="relative px-4 py-3">
      <div className="flex items-center gap-3">
        {who([jobTitle(r, lang), needs || r.state === 'expected' ? `${plan}, ${starts}` : plan].filter(Boolean).join(' · '))}
        {!needs && (
          <span className="shrink-0 text-right">
            {r.inAt ? <span className="block t-label t-num">{time(r.inAt)}{r.outAt && <span className="block text-ink-3">{time(r.outAt)}</span>}</span> : null}
            {status && status !== 'present' && <MarkWord status={status} />}
            {status === 'present' && !r.inAt && <MarkWord status="present" />}
          </span>
        )}
      </div>
      {said || (needs && !mine && <Quick value={status} onPick={tap} name={r.name} spread />)}
      {guess && !held && <p className="mt-2 t-small text-ink-2">{t('Counts as absent until somebody writes it down.', 'जब तक कोई नहीं लिखता, गैरहाज़िर माना जाएगा।')}</p>}
      {burn}
    </div>
  )
}

export function MarkWord({ status }: { status: DayStatus }) {
  const { pick } = useDays()
  return (
    <span className={cx('relative inline-flex items-center overflow-hidden rounded-lg px-2.5 py-1 t-small font-[660]', markClass(status, true))}>
      {status === 'late' && <LateNotch />}
      <span className="relative">{pick(markFace[status])}</span>
    </span>
  )
}

/** Present, late, leave, absent: the four words of a register. The one that stands is filled in, and `quiet` keeps the rest low. */
function Quick({ value, onPick, name, spread, quiet }: { value: DayStatus | null; onPick: (s: DayStatus) => void; name: string; spread?: boolean; quiet?: boolean }) {
  const { pick, t } = useDays()
  return (
    <div className={cx(spread && '@container mt-3')}>
      <div role="group" aria-label={t(`Mark ${name}`, `${name} की हाज़िरी`)} className={cx('grid grid-cols-4 gap-1.5', spread && '@max-[15rem]:grid-cols-2')}>
        {QUICK.map((s) => {
          const on = value === s
          return (
            <button key={s} type="button" aria-pressed={on} disabled={on} onClick={() => onPick(s)} className={cx('relative min-h-11 overflow-hidden rounded-xl px-1 text-[0.9375rem] font-[620] transition-transform duration-100 active:scale-95', on ? markClass(s, true) : quiet ? 'text-ink-3 hover:bg-slab hover:text-ink' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab')}>
              {on && s === 'late' && <LateNotch />}
              <span className="relative">{pick(markFace[s])}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
