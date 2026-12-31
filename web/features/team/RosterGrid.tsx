import { AirplaneTakeoff, LockSimple } from '@phosphor-icons/react'
import { memo, type KeyboardEvent, type PointerEvent } from 'react'
import type { RosterShift } from '@shared/duty'
import { fmtWeekday, istDay } from '@shared/time'
import { cx } from '@/lib/cx'
import { Avatar } from '@/ui/Avatar'
import { patchStyle } from './Days'
import { useGrid } from './grid'
import { cellNow, gateCover, keyOf, locked, paint, unpaint, type Brush, type Cell, type Member, type Week } from './roster'
import type { RosterDraft } from './useRosterDraft'
import { jobTitle, shiftFace, useDays } from './words'

const KEYS: Record<string, RosterShift> = { m: 'A', g: 'G', e: 'B', n: 'C', o: 'OFF', 1: 'A', 2: 'G', 3: 'B', 4: 'C', 5: 'OFF' }
/** The days stay in view right under the shifts to paint with. Paper lies behind their rounded corners, so nothing shows there while the chart runs past. */
const HEAD = 'sticky top-[calc(var(--strip,0px)+8.4rem)] z-10 bg-paper'
type Sort = { title: [string, string]; people: Member[] }
export const inGroups = (people: Member[]): Sort[] =>
  [
    { title: ['Guards', 'गार्ड'] as [string, string], people: people.filter((p) => p.role === 'guard') },
    { title: ['Maintenance crew', 'मेंटेनेंस टीम'] as [string, string], people: people.filter((p) => p.role === 'technician') },
    { title: ['Office', 'ऑफिस'] as [string, string], people: people.filter((p) => p.role !== 'guard' && p.role !== 'technician') },
  ].filter((g) => g.people.length)

/**
 * A week of people and days, painted like a wall chart. Tap a cell or drag across several with the shift that is picked up.
 * From the keyboard: arrows move, a letter paints, Shift with an arrow paints along the way.
 */
export function RosterGrid({ week, d, brush, onBrush, gate, flagged }: { week: Week; d: RosterDraft; brush: Brush; onBrush: (b: Brush) => void; gate: string; flagged: Set<string> }) {
  const { t, lang, date } = useDays()
  const today = istDay()
  const groups = inGroups(week.people)
  const rows = groups.flatMap((g) => g.people)

  const put = (r: number, c: number, b: Brush) => {
    const m = rows[r]
    const cell = m?.cells[c]
    if (m && cell && !locked(cell, today)) d.change((now) => paint(now, m, cell, b))
  }

  const g = useGrid(rows.length, 7, (to, e) => e.shiftKey && put(to.r, to.c, brush))
  const spotOf = (el: Element | null) => (el?.closest<HTMLElement>('[data-at]')?.dataset.at ?? '').split(':').map(Number) as [number, number]

  // Followed on the window, so a stroke that strays off the chart for a moment is still the same stroke.
  const press = (e: PointerEvent) => {
    if (e.button !== 0) return
    const [r, c] = spotOf(e.target as Element)
    if (Number.isNaN(c) || c === undefined) return
    // The finger stays with the first cell, so the ones under it are looked up by hand.
    ;(e.target as Element).releasePointerCapture?.(e.pointerId)
    let last = { r, c }
    d.begin()
    put(r, c, brush)
    const slide = (x: globalThis.PointerEvent) => {
      const [r1, c1] = spotOf(document.elementFromPoint(x.clientX, x.clientY))
      if (c1 === undefined || Number.isNaN(c1) || (last.r === r1 && last.c === c1)) return
      // A quick hand skips cells between two events. They are filled in along the way.
      const steps = Math.max(Math.abs(r1 - last.r), Math.abs(c1 - last.c))
      for (let i = 1; i <= steps; i++) put(Math.round(last.r + ((r1 - last.r) * i) / steps), Math.round(last.c + ((c1 - last.c) * i) / steps), brush)
      last = { r: r1, c: c1 }
    }
    const lift = () => {
      window.removeEventListener('pointermove', slide)
      window.removeEventListener('pointerup', lift)
      window.removeEventListener('pointercancel', lift)
      d.finish()
    }
    window.addEventListener('pointermove', slide)
    window.addEventListener('pointerup', lift)
    window.addEventListener('pointercancel', lift)
  }
  const keys = (e: KeyboardEvent) => {
    const { r, c } = g.at
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') return void (e.preventDefault(), e.shiftKey ? d.redo() : d.undo())
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') return void (e.preventDefault(), d.redo())
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const to = KEYS[e.key.toLowerCase()]
    if (to) {
      e.preventDefault()
      const b = { ...brush, shift: to }
      onBrush(b)
      put(r, c, b)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      put(r, c, brush)
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      const m = rows[r]
      if (m) d.change((now) => unpaint(now, m, m.cells[c]!))
    } else g.onKeyDown(e)
  }
  let r = -1
  return (
    <div
      ref={g.box}
      role="grid"
      tabIndex={-1}
      aria-label={t('Roster for the week', 'हफ़्ते का रोस्टर')}
      onPointerDown={press}
      onKeyDown={keys}
      className="card grid select-none pb-3 pr-2.5 outline-none"
      style={{ gridTemplateColumns: 'minmax(11rem, 14.5rem) repeat(7, minmax(0, 1fr))' }}
    >
      <div role="row" className="contents">
        <span role="columnheader" aria-label={t('Name', 'नाम')} className={HEAD}><span className="block h-full rounded-tl-card bg-card shadow-[inset_1px_1px_0_var(--line)]" /></span>
        {week.days.map((x, i) => (
          <span key={x.day} role="columnheader" aria-label={date(x.day)} className={cx(HEAD, i === 6 && '-mr-2.5')}>
            <span className={cx('flex h-full flex-col items-center bg-card pb-1.5 pt-3', i === 6 ? 'rounded-tr-card pr-2.5 shadow-[inset_-1px_1px_0_var(--line)]' : 'shadow-[inset_0_1px_0_var(--line)]', x.past && 'text-ink-3')}>
              <span className={cx('flex items-center gap-1 t-small', x.today ? 'font-[720] text-enamel-text' : 'text-ink-3')}>{x.past && <LockSimple size={11} weight="fill" aria-hidden />}{lang === 'hi' ? date(x.day).split(',')[0] : fmtWeekday(x.day, false)}</span>
              <span className={cx('grid h-8 min-w-8 place-items-center rounded-full px-1.5 text-lg font-[720] t-num', x.today && 'bg-enamel text-white')}>{Number(x.day.slice(8))}</span>
            </span>
          </span>
        ))}
      </div>
      <Cover week={week} d={d} gate={gate} />
      {groups.map((group) => (
        <div key={group.title[0]} role="rowgroup" className="contents">
          <p className="col-span-8 -mr-2.5 border-t border-line px-4 pb-1 pt-3 t-small font-[640] text-ink-3">{t(...group.title)}</p>
          {group.people.map((m) => {
            r++
            const row = r
            return (
              <div key={m.userId} role="row" className="contents">
                <span role="rowheader" aria-label={m.name} className="flex min-w-0 items-center gap-2.5 py-1 pl-4 pr-2">
                  <Avatar name={m.name} photoId={m.photoId} size={32} />
                  <span className="min-w-0"><span className="block truncate t-label font-[660]">{m.name}</span><span className="block truncate text-[0.75rem] leading-tight text-ink-3">{jobTitle(m, lang)}</span></span>
                </span>
                {m.cells.map((c, i) => {
                  const now = cellNow(d.draft, m, c)
                  return <RosterCell key={c.day} at={`${row}:${i}`} name={m.name} usualPost={m.post} shift={now.shift} post={now.post} rostered={now.rostered} painted={now.painted} onLeave={c.onLeave} day={c.day} past={c.day < today} tab={g.tab(row, i)} flag={flagged.has(keyOf(m.userId, c.day))} onFocus={g.setAt} />
                })}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

type CellProps = { at: string; name: string; usualPost: string; shift: RosterShift; post: string; rostered: boolean; painted: boolean; onLeave: boolean; day: Cell['day']; past: boolean; tab: 0 | -1; flag: boolean; onFocus: (s: { r: number; c: number }) => void }

/** Drawn again only when it changes, so a stroke stays under the finger on a slow tablet. */
const RosterCell = memo(function RosterCell({ at, name, usualPost, shift, post, rostered, painted, onLeave, day, past, tab, flag, onFocus }: CellProps) {
  const { t, pick, date } = useDays()
  const f = shiftFace[shift]
  const elsewhere = shift !== 'OFF' && post !== usualPost && post
  const [r = 0, c = 0] = at.split(':').map(Number)
  const say = onLeave ? t('on leave', 'छुट्टी पर') : `${shift === 'OFF' ? t('day off', 'छुट्टी') : pick(f)}${elsewhere ? `, ${post}` : ''}${rostered ? '' : t(', normal shift, not planned', ', आम शिफ्ट, तय नहीं')}${painted ? t(', not saved', ', सेव नहीं') : ''}`
  return (
    <span role="gridcell" className="p-[2.5px]">
      <button
        type="button"
        data-at={at}
        tabIndex={tab}
        onFocus={() => onFocus({ r, c })}
        aria-disabled={past || onLeave || undefined}
        aria-label={`${name}, ${date(day)}: ${say}`}
        title={past ? t('This day has passed', 'यह दिन बीत चुका') : undefined}
        className={cx('relative flex h-12 w-full touch-pan-y items-center justify-center gap-1.5 overflow-hidden rounded-xl px-1 t-label font-[660]', past ? 'cursor-not-allowed opacity-45' : onLeave ? 'cursor-not-allowed' : 'cursor-cell')}
        style={onLeave ? { background: 'repeating-linear-gradient(-45deg, var(--slab) 0 6px, transparent 6px 12px)', color: 'var(--ink-2)' } : patchStyle(shift, !rostered)}
      >
        {onLeave ? <AirplaneTakeoff size={18} weight="fill" className="shrink-0" aria-hidden /> : <f.icon size={18} weight="fill" className="shrink-0" aria-hidden />}
        <span className="min-w-0 max-[1180px]:hidden"><span className="block truncate leading-tight">{onLeave ? t('Leave', 'छुट्टी') : pick(f)}</span>{elsewhere && !onLeave && <span className="block truncate text-[0.6875rem] font-[560] leading-tight">{post}</span>}</span>
        {painted && <span aria-hidden className="absolute right-1 top-1 size-2.5 rounded-full bg-ink shadow-[0_0_0_2px_var(--card)]" />}
        {flag && <span aria-hidden className="absolute inset-0 rounded-xl shadow-[inset_0_0_0_3px_var(--bay)]" />}
      </button>
    </span>
  )
})

/** How many guards stand at the main gate in each of the three shifts. An empty box is a gap. */
function Cover({ week, d, gate }: { week: Week; d: RosterDraft; gate: string }) {
  const { t, pick, date } = useDays()
  if (!week.people.some((p) => p.role === 'guard')) return null
  return (
    <div role="row" className="contents">
      <span role="rowheader" aria-label={gate} className="flex items-center px-4 py-2 t-small font-[640] text-ink-2">{t(`At ${gate}`, gate)}</span>
      {week.days.map((x, i) => {
        const { at } = gateCover(week.people, d.draft, i, gate)
        return (
          <span key={x.day} role="gridcell" aria-label={`${date(x.day)}: ${(['A', 'B', 'C'] as const).map((s) => `${pick(shiftFace[s])} ${at[s]}`).join(', ')}`} className={cx('flex min-w-0 items-center justify-center gap-0.5 px-1 py-2 min-[1180px]:gap-1', x.past && 'opacity-45')}>
            {(['A', 'B', 'C'] as const).map((s) => (
              <span key={s} aria-hidden title={pick(shiftFace[s])} className={cx('grid h-6 min-w-0 max-w-8 flex-1 place-items-center rounded-lg text-[0.75rem] font-[720] t-num', !at[s] && 'text-stop-text shadow-[inset_0_0_0_2px_var(--stop)]')} style={at[s] ? patchStyle(s) : undefined}>{at[s]}</span>
            ))}
          </span>
        )
      })}
    </div>
  )
}
