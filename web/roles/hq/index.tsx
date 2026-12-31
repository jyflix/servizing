import { ArrowLeft, Buildings, ClockCounterClockwise, Key, Megaphone, UsersThree } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Route, Routes, useParams } from 'react-router'
import { page } from '@/app/page'
import { BaseProvider } from '@/app/base'
import { MeProvider, useMe, useMeQuery } from '@/app/me'
import { NotFound } from '@/app/Root'
import { Shell, type NavItem } from '@/app/Shell'
import { ApiProvider, useApi } from '@/lib/api'
import { LiveRefresh } from '@/lib/live'
import { useGo } from '@/lib/nav'
import { AdminPages, useAdminNav } from '@/roles/admin/pages'
import { Await } from '@/ui/Feedback'
import { Portfolio } from './Portfolio'

const Admins = page(() => import('./Admins'), 'Admins')
const Broadcast = page(() => import('./Broadcast'), 'Broadcast')
const Handovers = page(() => import('@/features/handover/Handovers'), 'Handovers')
const NewSociety = page(() => import('./NewSociety'), 'NewSociety')
const OrgAudit = page(() => import('./OrgAudit'), 'OrgAudit')

const nav: NavItem[] = [
  { to: '/hq', icon: Buildings, label: 'Societies', end: true },
  { to: '/hq/handovers', icon: Key, label: 'Handovers' },
  { to: '/hq/broadcast', icon: Megaphone, label: 'Broadcast' },
  { to: '/hq/people', icon: UsersThree, label: 'Admins' },
  { to: '/hq/audit', icon: ClockCounterClockwise, label: 'History' },
]

export default function Hq() {
  return (
    <Routes>
      <Route path="society/:societyId/*" element={<OneSociety />} />
      <Route
        path="*"
        element={
          <BaseProvider base="/hq">
            <Shell nav={nav}>
              <Routes>
                <Route index element={<Portfolio />} />
                <Route path="new" element={<NewSociety />} />
                <Route path="handovers" element={<Handovers />} />
                <Route path="broadcast" element={<Broadcast />} />
                <Route path="people" element={<Admins />} />
                <Route path="audit" element={<OrgAudit />} />
                <Route path="*" element={<NotFound home="/hq" />} />
              </Routes>
            </Shell>
          </BaseProvider>
        }
      />
    </Routes>
  )
}

/** Head office inside one society: the society admin's own pages, with everything it does acting there. */
function OneSociety() {
  const { societyId = '' } = useParams()
  return (
    <ApiProvider key={societyId} societyId={societyId}>
      <LiveRefresh />
      <Scoped base={`/hq/society/${societyId}`} />
    </ApiProvider>
  )
}
function Scoped({ base }: { base: string }) {
  const me = useMeQuery()
  return (
    <Await query={me}>
      {(m) => (
        <MeProvider me={m}>
          <BaseProvider base={base}>
            <Inside base={base} />
          </BaseProvider>
        </MeProvider>
      )}
    </Await>
  )
}
function Inside({ base }: { base: string }) {
  const me = useMe()
  const api = useApi()
  const go = useGo()
  const adminNav = useAdminNav(base)
  // Asked here so a link to a society that is not ours fails kindly, inside the frame.
  useQuery(api.society.overview.queryOptions())
  return (
    <Shell
      nav={adminNav}
      banner={
        <button type="button" onClick={() => go('/hq', 'pop')} className="flex min-h-11 w-full items-center gap-2.5 bg-ink px-5 text-left text-paper t-label">
          <ArrowLeft size={17} weight="bold" aria-hidden />
          <span className="truncate">All societies</span>
          <span className="ml-auto truncate opacity-70">You are in {me.society?.name}</span>
        </button>
      }
    >
      <AdminPages home={base} />
    </Shell>
  )
}
