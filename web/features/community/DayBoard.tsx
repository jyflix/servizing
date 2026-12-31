import { useEffect, useMemo, useRef } from 'react'
import { plural } from '@shared/money'
import { endOfDay, fmtClock, istDay, istMinutes, MINUTE, minutesOf, startOfDay } from '@shared/time'
import { Plan } from '@/art/Plans'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { Menu, type MenuItem } from '@/ui/Menu'
import type { Booking, Place } from './words'

const LANE = 36
const DAY_MIN = 24 * 60

type Span = [from: number, to: number]
const hoursOf = (a: Place): Span => [minutesOf(a.opensAt), a.closesAt === '23:59' ? DAY_MIN : minutesOf(a.closesAt)]
/** When a place is shut on the day being shown, in minutes. One that stays open past midnight is shut in the middle of the day. */
const shutHours = (a: Place): Span[] => {
  const [from, to] = hoursOf(a)
  return to > from ? [[0, from], [to, DAY_MIN]] : to === 0 ? [[0, from]] : [[to, from]]
}
/** The minutes at which a booking can start on that day, counted from the opening of the day itself and of the night before. */
const startsOf = (a: Place): number[] => {
  const [from, to] = hoursOf(a)
  const open = to > from ? to - from : to + DAY_MIN - from
  const slot = Math.min(a.slotMinutes, open)
  return [from - DAY_MIN, from].flatMap((opening) => Array.from({ length: Math.floor(open / slot) }, (_, i) => opening + i * slot)).filter((m) => m >= 0 && m < DAY_MIN)
}
export interface Busy {
  from: number
  to: number
  people: number
}

/**
 * One day of every place: rows of places, columns of hours, and each booking hung where it belongs as the flat's own plate.
 * An empty stretch can be clicked to book it for somebody.
 */
export function DayBoard({ places, bookings, day, picked, onPick, onSlot, onEmpty, menu, busy }: {
  places: Place[]
  bookings: Booking[]
  day: string
  picked: string | null
  onPick: (b: Booking) => void
  /** A time at a shared place, with everyone who is down for it. */
  onSlot: (place: Place, list: Booking[], from: Date) => void
  onEmpty?: (place: Place, at: Date) => void
  menu?: (place: Place) => MenuItem[]
  /** For people who may see how full a place is but not who has it. */
  busy?: Map<string, Busy[]>
}) {
  const now = useNow(60_000)
  const scroller = useRef<HTMLDivElement>(null)
  const start = startOfDay(day).getTime()
  const [first, last] = useMemo(() => {
    const spans = places.map(hoursOf).filter(([from, to]) => to > from && to - from < DAY_MIN)
    if (!spans.length) return [6 * 60, DAY_MIN]
    return [Math.floor(Math.min(...spans.map((s) => s[0])) / 60) * 60, Math.ceil(Math.max(...spans.map((s) => s[1])) / 60) * 60]
  }, [places])
  const hours = Array.from({ length: (last - first) / 60 }, (_, i) => first + i * 60)
  const at = (m: number) => ((Math.min(last, Math.max(first, m)) - first) / (last - first)) * 100
  const minute = (d: Date) => (d.getTime() - start) / MINUTE
  const today = istDay(now) === day
  const nowAt = today ? istMinutes(now) : -1
  // On a narrow desk the board scrolls sideways. Start it near now.
  useEffect(() => {
    const el = scroller.current
    if (el && nowAt > 0) el.scrollLeft = (at(nowAt - 90) / 100) * (el.scrollWidth - 190)
  }, [day]) // eslint-disable-line react/exhaustive-deps

  return (
    <div className="card overflow-clip">
      <div ref={scroller} className="overflow-x-auto">
        <div className="min-w-[62rem]" style={{ ['--cols' as string]: hours.length }}>
          <div className="grid grid-cols-[11.5rem_minmax(0,1fr)] border-b border-line text-ink-3 t-small">
            <span className="sticky left-0 z-20 bg-card" />
            <span className="grid" style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }}>
              {hours.map((h) => <span key={h} className={cx('border-l border-line py-2 pl-1.5 t-num', today && nowAt >= h && nowAt < h + 60 && 'font-[700] text-stop-text')}>{fmtClock(h).replace(':00', '')}</span>)}
            </span>
          </div>
          {places.map((a) => {
            const list = bookings.filter((b) => b.amenityId === a.id && b.startsAt < endOfDay(day) && b.endsAt.getTime() > start)
            const starts = startsOf(a)
            const shut = a.status === 'closed'
            const lanes = a.shared || busy ? [] : toLanes(list)
            const height = a.shared || busy ? 60 : Math.max(60, lanes.length * LANE + 18)
            const gap = shut ? widestGap(list.map((b) => [at(minute(b.startsAt)), at(minute(b.endsAt))])) : undefined
            const click = (e: React.MouseEvent<HTMLButtonElement>) => {
              const box = e.currentTarget.getBoundingClientRect()
              const m = first + ((e.clientX - box.left) / box.width) * (last - first)
              const from = starts.find((s) => s <= m && m < s + a.slotMinutes)
              if (from !== undefined) onEmpty?.(a, new Date(start + from * MINUTE))
            }
            return (
              <div key={a.id} className="grid grid-cols-[11.5rem_minmax(0,1fr)] border-b border-line last:border-b-0">
                <div className="sticky left-0 z-20 flex items-center gap-2.5 bg-card py-2 pl-3 pr-1.5 shadow-[1px_0_0_var(--line)]">
                  <Plan kind={a.kind} className={cx('h-9 w-12 shrink-0 rounded-md', shut && 'opacity-50 grayscale')} />
                  <span className="min-w-0 flex-1 leading-tight" title={a.name}><span className="line-clamp-2 hyphens-auto font-[640] t-label [overflow-wrap:anywhere]">{a.name}</span></span>
                  {menu && <span className="-ml-2 [&>button]:!size-9"><Menu items={menu(a)} label={`More for ${a.name}`} /></span>}
                </div>
                <div className="relative" style={{ height, backgroundImage: 'linear-gradient(to right, var(--line) 1px, transparent 1px)', backgroundSize: `calc(100% / ${hours.length}) 100%` }}>
                  {/* The hours it is not open. */}
                  {shutHours(a).map(([f, t]) => at(t) > at(f) && <span key={f} className="absolute inset-y-0 bg-slab/70" style={{ left: `${at(f)}%`, width: `${at(t) - at(f)}%` }} aria-hidden />)}
                  {shut ? (
                    <span className="absolute inset-0 [background:repeating-linear-gradient(-55deg,var(--stop-soft)_0_12px,transparent_12px_24px)]">
                      <span className="absolute inset-y-0 z-[6] flex items-center px-3 font-[620] text-stop-text t-label" style={gap}><span className="line-clamp-2 rounded-lg bg-card px-2.5 py-1">Closed. {a.closedNote}</span></span>
                    </span>
                  ) : (
                    onEmpty && <button type="button" tabIndex={-1} aria-hidden onClick={click} className="absolute inset-0 size-full cursor-copy hover:bg-enamel-soft/40" />
                  )}
                  {busy ? (
                    busy.get(a.id)?.map((b) => <Level key={b.from} left={at(b.from)} width={at(b.to) - at(b.from)} people={b.people} of={a.capacity} taken={!a.shared} />)
                  ) : a.shared ? (
                    starts.map((from) => {
                      const s = new Date(start + from * MINUTE)
                      const e = new Date(s.getTime() + a.slotMinutes * MINUTE)
                      const there = list.filter((b) => b.startsAt < e && b.endsAt > s)
                      const people = there.reduce((n, b) => n + b.people, 0)
                      return people > 0 && <Level key={from} left={at(from)} width={at(from + a.slotMinutes) - at(from)} people={people} of={a.capacity} label={`${a.name}, ${fmtClock(from)}: ${plural(people, 'person', 'people')} of ${a.capacity}`} onClick={() => onSlot(a, there, s)} />
                    })
                  ) : (
                    lanes.flatMap((lane, k) =>
                      lane.map((b) => {
                        const left = at(minute(b.startsAt))
                        const width = at(minute(b.endsAt)) - left
                        const over = b.endsAt.getTime() <= now
                        const wait = b.status === 'pending'
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => onPick(b)}
                            title={`${b.unit}, ${b.bookedBy}. ${b.when}`}
                            aria-label={`${b.unit}, ${b.amenity}, ${b.when}${wait ? ', waiting for an answer' : ''}`}
                            className={cx(
                              'absolute z-10 flex items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-[0.45rem] px-[0.4rem] text-left font-[720] leading-none tracking-[0.01em] transition-[filter] duration-75 t-small [font-stretch:80%] hover:brightness-115',
                              wait ? 'bg-bay text-bay-ink shadow-[inset_0_0_0_2px_var(--bay),inset_0_0_0_3px_#2a1f00]' : 'bg-[#1d3ba8] text-white shadow-[inset_0_0_0_2px_#1d3ba8,inset_0_0_0_3px_#fff]',
                              over && 'opacity-50',
                              picked === b.id && 'outline-[3px] outline-offset-1 outline-bay',
                            )}
                            style={{ left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)`, height: LANE - 6, top: (height - lanes.length * LANE) / 2 + k * LANE + 3 }}
                          >
                            <span className="relative top-[0.05em] text-[0.875rem] t-num">{b.unit}</span>
                            {width > 9 && <span className="min-w-0 truncate font-[560] opacity-85 [font-stretch:94%]">{b.bookedBy}</span>}
                          </button>
                        )
                      }),
                    )
                  )}
                  {/* Behind the plates, so the flat that is there now can still be read. */}
                  {nowAt >= first && nowAt <= last && <span className="pointer-events-none absolute inset-y-0 z-[5] w-0.5 bg-stop" style={{ left: `${at(nowAt)}%` }} aria-hidden />}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** The longest stretch of a row with nothing booked in it, where a few words can stand. In shares of its width. */
function widestGap(taken: [from: number, to: number][]): { left: string; width: string } {
  let best = { from: 0, to: 0 }
  let from = 0
  for (const [start, end] of [...taken.sort((x, y) => x[0] - y[0]), [100, 100] as const]) {
    if (start - from > best.to - best.from) best = { from, to: start }
    from = Math.max(from, end)
  }
  return { left: `${best.from}%`, width: `${best.to - best.from}%` }
}

/** Puts overlapping bookings of one place under each other. */
function toLanes(list: Booking[]): Booking[][] {
  const lanes: Booking[][] = []
  for (const b of [...list].sort((x, y) => x.startsAt.getTime() - y.startsAt.getTime())) {
    const lane = lanes.find((l) => l.at(-1)!.endsAt <= b.startsAt)
    if (lane) lane.push(b)
    else lanes.push([b])
  }
  return lanes
}

/** How full a shared place is at one time: the column fills from the floor, and turns red when nobody else fits. A court or a hall that is `taken` is only doing its job. */
function Level({ left, width, people, of, taken, label, onClick }: { left: number; width: number; people: number; of: number; taken?: boolean; label?: string; onClick?: () => void }) {
  const full = people >= of
  const inner = (
    <>
      <span className={cx('absolute inset-x-0 bottom-0 rounded-t-[4px]', full && !taken ? 'bg-stop/80' : taken ? 'bg-chart-1/45' : 'bg-chart-3/55')} style={{ height: `${Math.max(8, Math.min(100, (people / of) * 100))}%` }} aria-hidden />
      <span className="relative font-[700] t-small t-num">{people}</span>
    </>
  )
  const box = { left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)` }
  return onClick ? <button type="button" aria-label={label} title={label} onClick={onClick} className="absolute inset-y-1.5 z-10 grid place-items-center overflow-hidden rounded-[5px] hover:bg-slab" style={box}>{inner}</button> : <span className="absolute inset-y-1.5 z-10 grid place-items-center overflow-hidden rounded-[5px]" style={box}>{inner}</span>
}
