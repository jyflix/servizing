import { CaretRight, CheckCircle } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { Link } from 'react-router'
import { greeting, istMinutes } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { goto } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Ticker } from '@/ui/Moments'
import { Section } from '@/ui/Surface'
import { needsOf } from './needs'

const isNight = (now: number) => istMinutes(now) < 4 * 60 || istMinutes(now) >= 21 * 60

/** What needs the admin now, in sentences that begin with their number. The heaviest is on top, and each one leads to where it is dealt with. */
export function Today({ overview: o }: { overview: Out['society']['overview'] }) {
  const api = useApi()
  const base = useBase()
  const me = useMe()
  const now = useNow(60_000)
  const asked = useQuery(api.people.requests.queryOptions(undefined, { enabled: o.requests > 0 && me.can('people.manage') }))
  const staff = useQuery(api.team.staff.queryOptions(undefined, { enabled: o.staff.present < o.staff.expected && me.can('staff.view') }))
  const claims = useQuery(api.billing.payments.queryOptions({ status: 'submitted' }, { enabled: Boolean(o.money?.toCheck) }))
  const list = needsOf(o, base, {
    asked: asked.data?.items,
    missing: staff.data?.items.filter((p) => p.today && (p.today.state === 'missing' || p.today.state === 'absent')).map((p) => p.name),
    claims: claims.data && { amountPaise: claims.data.amountPaise, oldest: claims.data.items[0]?.createdAt },
  })
  const lines = list.map((n) => n.id).join()
  return (
    <Section title={isNight(now) ? 'Tonight' : `This ${greeting(now)}`}>
      {list.length ? (
        <ul className="card ruled overflow-clip">
          <AnimatePresence initial={false} mode="popLayout">
            {list.map((n) => (
              <motion.li key={n.id} layout="position" layoutDependency={lines} initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40, transition: { duration: 0.16 } }} transition={spring.calm}>
                <Link to={n.to} viewTransition onClick={() => goto('push')} className="flex min-h-[3.75rem] items-center gap-3.5 py-3 pl-2.5 pr-4 transition-colors duration-100 hover:bg-slab/50 active:bg-slab">
                  <Ticker value={n.figure} className={cx('block w-11 shrink-0 text-right text-[1.75rem] t-figure', n.weight >= 80 ? 'text-stop-text' : n.weight >= 50 ? 'text-bay-text' : 'text-ink-2')} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-[600] leading-snug [overflow-wrap:anywhere]">{n.text}</span>
                    {n.sub && <span className="mt-0.5 block t-small text-ink-2 [overflow-wrap:anywhere]">{n.sub}</span>}
                  </span>
                  <CaretRight size={16} weight="bold" className="-mr-1 shrink-0 text-ink-3" aria-hidden />
                </Link>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        <div className="card flex items-center gap-4 p-5">
          <CheckCircle size={38} weight="duotone" className="shrink-0 text-go-text" aria-hidden />
          <div>
            <p className="t-heading">Nothing needs you</p>
            <p className="t-label text-ink-2">Nothing is late, and everyone who should be here is here.</p>
          </div>
        </div>
      )}
    </Section>
  )
}
