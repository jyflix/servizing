import { useQuery } from '@tanstack/react-query'
import { plural, rupees } from '@shared/money'
import { fmtDate } from '@shared/time'
import { useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi } from '@/lib/api'
import { useNow, useWide } from '@/lib/hooks'
import { useParam } from '@/lib/nav'
import { Await, SkeletonRows } from '@/ui/Feedback'
import { Building, type Foot } from './Building'
import { Feed } from './Feed'
import { questions, type Lens } from './lens'
import { SetUp } from './SetUp'
import { Shares } from './Shares'
import { Today } from './Today'

/** An admin's first page, and head office's when it opens a society. The building is the dashboard. */
export function Overview() {
  const { status } = useSociety()
  return status === 'onboarding' ? <SetUp /> : <Running />
}

function Running() {
  const api = useApi()
  const society = useSociety()
  const wide = useWide()
  const now = useNow(60_000)
  // In the address, so that coming back from a flat finds the same question on the building.
  const [asked, ask] = useParam('show')
  const lens: Lens = asked && asked in questions ? (asked as Lens) : 'complaints'
  const q = useQuery(api.society.overview.queryOptions())
  const o = q.data
  const foot: Partial<Record<Lens, Foot>> = {
    dues: { title: 'Overdue in all', sub: o?.money ? rupees(o.money.overduePaise) : '', to: '/dues' },
    occupancy: { title: 'Every flat', sub: 'who lives there, their cars and helpers', to: '/people' },
    visitors: { title: 'Inside now', sub: o ? plural(o.gate.inside, 'visitor') : '', to: '/gate-log' },
  }
  const building = <Building foot={foot} lens={lens} onLens={(l) => ask(l === 'complaints' ? null : l)} small={`${society.name}, ${fmtDate(now, { weekday: true, year: false })}`} actions={<TopActions />} />
  const today = <Await query={q} skeleton={<SkeletonRows rows={5} />}>{(o) => <Today overview={o} />}</Await>
  const shares = o && <Shares overview={o} />
  // It answers first, and would stand at the top only to be pushed down a moment later.
  const feed = <div className={q.isPending ? 'invisible' : undefined}><Feed overview={o} /></div>
  if (!wide)
    return (
      <div className="mx-auto w-full max-w-2xl pb-8">
        {building}
        <div className="mt-6 space-y-7 px-4">
          {today}
          {shares}
          {feed}
        </div>
      </div>
    )
  return (
    // Two columns where there is room for both. In a narrower window it is one, in the order an admin reads them.
    <div className="mx-auto grid w-full max-w-[92rem] grid-cols-[minmax(0,1fr)] items-start gap-6 px-6 pb-8 pt-5 min-[1100px]:grid-cols-[minmax(0,1.62fr)_minmax(21rem,1fr)]">
      <div className="contents min-[1100px]:block min-[1100px]:space-y-7">
        <div>{building}</div>
        <div className="order-3">{shares}</div>
      </div>
      <div className="contents min-[1100px]:block min-[1100px]:space-y-7">
        <div className="order-2">{today}</div>
        <div className="order-4">{feed}</div>
      </div>
    </div>
  )
}
