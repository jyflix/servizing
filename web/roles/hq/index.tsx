import { Buildings, ClockCounterClockwise, Key, Megaphone, UsersThree } from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import { Route, Routes, useParams } from 'react-router'
import { page } from '@/app/page'
import { BaseProvider } from '@/app/base'
import { MeProvider, useMe, useMeQuery } from '@/app/me'
import { NotFound } from '@/app/Root'
import { Shell, type NavItem } from '@/app/Shell'
import { ApiProvider, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { LiveRefresh } from '@/lib/live'
import { AdminPages, useAdminNav } from '@/roles/admin/pages'
import { Button } from '@/ui/Button'
import { Empty, Trouble } from '@/ui/Feedback'
import { Ahead, Kept } from './ahead'
import { Portfolio } from './Portfolio'
import { Entering, InsideStrip, useLeave, useStreet, useWalking, WayStyles } from './way'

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
  useStreet()
  return (
    <>
      <WayStyles />
      <Routes>
        <Route path="society/:societyId/*" element={<OneSociety />} />
        <Route
          path="*"
          element={
            <BaseProvider base="/hq">
              <Ahead>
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
              </Ahead>
            </BaseProvider>
          }
        />
      </Routes>
    </>
  )
}

/** Head office inside one society: the society admin's own pages, with everything it does acting there. */
function OneSociety() {
  const { societyId = '' } = useParams()
  const api = useApi()
  const queryClient = useQueryClient()
  // Whichever of head office's own lists has been seen already knows the name, long before the society answers.
  const name = queryClient.getQueryData(api.org.portfolio.queryKey())?.societies.find((s) => s.id === societyId)?.name ?? queryClient.getQueryData(api.org.admins.queryKey())?.find((s) => s.societyId === societyId)?.society
  return (
    <ApiProvider key={societyId} societyId={societyId}>
      <Kept societyId={societyId}>
        <LiveRefresh />
        <Scoped base={`/hq/society/${societyId}`} name={name} />
      </Kept>
    </ApiProvider>
  )
}
function Scoped({ base, name }: { base: string; name: string | undefined }) {
  const me = useMeQuery()
  const leave = useLeave()
  // An old link, or one from another builder.
  if (me.data && !me.data.society)
    return (
      <>
        <InsideStrip name={undefined} />
        <Empty icon={Buildings} title="This is not one of your societies" action={<Button onClick={leave}>See all societies</Button>}>The link may be old, or it was meant for somebody else.</Empty>
      </>
    )
  if (me.data)
    return (
      <MeProvider me={me.data}>
        <BaseProvider base={base}>
          <Inside base={base} />
        </BaseProvider>
      </MeProvider>
    )
  if (me.isError) return <><InsideStrip name={name} /><Trouble error={me.error} retry={() => void me.refetch()} /></>
  return <Entering name={name} />
}
function Inside({ base }: { base: string }) {
  const me = useMe()
  const adminNav = useAdminNav(base)
  const walking = useWalking(base)
  return (
    <div className={cx('inside contents', walking)}>
      <Shell nav={adminNav} banner={<InsideStrip name={me.society?.name} />}>
        <AdminPages home={base} />
      </Shell>
    </div>
  )
}
