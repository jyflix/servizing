import { CalendarCheck, CaretRight, CheckCircle, Truck, UserPlus, Wrench, type Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'
import { fmtSpan } from '@shared/duty'
import { addDays, fmtDuration, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { useNow } from '@/lib/hooks'
import { useGo } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { SkeletonRows } from '@/ui/Feedback'
import { Plate } from '@/ui/Plate'
import { permitFace, relationWords } from './words'

interface Item {
  id: string
  unit: string | null
  title: string
  sub: string
  end?: string
  /** Waiting longer than anyone should. */
  hot?: boolean
  to: string
}
interface Group {
  key: string
  icon: Icon
  title: string
  all: string
  items: Item[]
}
const FEW = 4
const waited = (ms: number) => (ms < 3_600_000 ? fmtDuration(ms) : fmtDuration(Math.round(ms / 3_600_000) * 3_600_000).replace(/ \d+ h$/, (h) => (ms > 86_400_000 ? '' : h)))

/** Everything that waits for the desk today, as one list. What nobody has touched for longest says so. */
export function Waiting() {
  const api = useApi()
  const me = useMe()
  const base = useBase()
  const now = useNow(60_000)
  const today = istDay(now)
  const joins = useQuery(api.people.requests.queryOptions())
  const bookings = useQuery(api.amenities.calendar.queryOptions({}, { enabled: me.can('booking.manage') }))
  const permits = useQuery(api.security.permits.queryOptions({ only: 'open' }))
  const done = useQuery(api.security.permits.queryOptions({ only: 'all' }))
  const flats = useQuery(api.people.flats.queryOptions())
  const loose = useQuery(api.tickets.list.queryOptions({ status: ['new'], assigneeId: null }))
  const loading = joins.isPending || permits.isPending || loose.isPending

  // A family whose truck has left still gets the gate's alerts until the desk says they have gone.
  const gone = (done.data?.items ?? []).filter((p) => p.kind === 'move_out' && p.status === 'done' && p.toDay >= addDays(today, -21) && flats.data?.find((f) => f.id === p.unitId)?.occupancy !== 'vacant' && flats.data)
  const soon = (permits.data?.items ?? []).filter((p) => p.status === 'approved' && (p.kind === 'move_in' || p.kind === 'move_out') && p.fromDay <= addDays(today, 2))
  const groups: Group[] = [
    { key: 'complaints', icon: Wrench, title: 'Complaints nobody has', all: `${base}/complaints?status=new`, items: (loose.data?.items ?? []).map((x) => ({ id: x.id, unit: x.unit, title: x.title, sub: x.unit ? '' : x.place, end: waited(now - x.createdAt.getTime()), hot: x.priority === 'emergency' || x.respondBy.getTime() < now, to: `${base}/complaints/${x.id}` })) },
    { key: 'joins', icon: UserPlus, title: 'Asking to join', all: `${base}/requests`, items: (joins.data?.items ?? []).map((r) => ({ id: r.id, unit: r.unit, title: r.name, sub: relationWords[r.relation].en, end: waited(now - r.askedAt.getTime()), hot: now - r.askedAt.getTime() > 2 * 86_400_000, to: `${base}/requests?id=${r.id}` })) },
    { key: 'permits', icon: Truck, title: 'Permits to decide', all: `${base}/permits`, items: (permits.data?.items ?? []).filter((p) => p.canDecide).map((p) => ({ id: p.id, unit: p.unit, title: permitFace[p.kind].en, sub: fmtSpan(p.fromDay, p.toDay), hot: p.fromDay <= addDays(today, 1), to: `${base}/permits?id=${p.id}` })) },
    { key: 'bookings', icon: CalendarCheck, title: 'Bookings to decide', all: `${base}/bookings`, items: (bookings.data?.waiting ?? []).map((b) => ({ id: b.id, unit: b.unit, title: b.amenity, sub: b.when, hot: b.startsAt.getTime() - now < 86_400_000, to: `${base}/bookings?booking=${b.id}` })) },
    {
      key: 'moves', icon: Truck, title: 'Families on the move', all: `${base}/permits`,
      items: [
        ...gone.map((p) => ({ id: p.id, unit: p.unit, title: 'Has moved out', sub: 'Record it, so the gate stops ringing them', hot: true, to: `${base}/people/${p.unitId}?move=out` })),
        ...soon.map((p) => ({ id: p.id, unit: p.unit, title: p.kind === 'move_in' ? 'Moving in' : 'Moving out', sub: [p.fromDay <= today ? 'Today' : fmtSpan(p.fromDay, p.fromDay), p.contractor].filter(Boolean).join(', '), to: `${base}/permits?id=${p.id}` })),
      ],
    },
  ]
  const full = groups.filter((g) => g.items.length)
  return (
    <section aria-label="Waiting for the desk" className="min-w-0">
      {loading ? <SkeletonRows rows={6} /> : full.length ? (
        <div className="card overflow-clip">
          <h2 className="flex items-baseline justify-between gap-3 px-4 pb-3 pt-4 t-heading">Waiting for you<span className="font-[500] text-ink-3 t-num">{full.reduce((n, g) => n + g.items.length, 0)}</span></h2>
          {full.map((g) => <Block key={g.key} group={g} />)}
        </div>
      ) : (
        <p className="card flex items-center gap-3 p-5 text-ink-2"><CheckCircle size={28} weight="duotone" className="shrink-0 text-go-text" aria-hidden />Nothing is waiting. Requests, bookings and permits show here as they come in.</p>
      )}
    </section>
  )
}

function Block({ group: g }: { group: Group }) {
  const go = useGo()
  return (
    <section className="border-b border-line last:border-0">
      <h3>
        <button type="button" onClick={() => go(g.all)} className="flex min-h-10 w-full items-center gap-2 bg-slab/45 px-4 py-1.5 text-left t-label text-ink-2 transition-colors duration-100 hover:bg-slab hover:text-ink">
          <g.icon size={18} weight="duotone" aria-hidden />
          <span className="flex-1">{g.title}</span>
          {g.items.length > FEW && <span className="text-enamel-text">{`All ${g.items.length}`}</span>}
          <CaretRight size={14} weight="bold" className="text-ink-3" aria-hidden />
        </button>
      </h3>
      <ul className="ruled">
        <AnimatePresence initial={false}>
          {g.items.slice(0, FEW).map((i) => (
            <motion.li key={i.id} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40, transition: { duration: 0.14 } }} transition={spring.base}>
              <button type="button" onClick={() => go(i.to)} className="flex min-h-[3.25rem] w-full items-center gap-3 px-4 py-2 text-left transition-colors duration-100 hover:bg-slab/50 active:bg-slab">
                <span className="flex w-[4.4rem] shrink-0">{i.unit ? <Plate label={i.unit} size="s" className="!text-[0.875rem]" /> : <Everyone />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-[600] leading-snug">{i.title}</span>
                  {i.sub && <span className="block truncate t-small text-ink-2">{i.sub}</span>}
                </span>
                {i.end ? <span className={i.hot ? 'shrink-0 t-small font-[650] text-stop-text t-num' : 'shrink-0 t-small text-ink-3 t-num'}>{i.end}</span> : i.hot && <span className="shrink-0 t-small font-[650] text-bay-text">Soon</span>}
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  )
}
const Everyone = (): ReactNode => <span className="rounded-[0.3125rem] bg-slab px-1.5 py-0.5 t-small font-[640] text-ink-2">Common</span>
