import { CurrencyInr, House, IdentificationCard, UsersFour, Wrench } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { saysIfFixed } from '@shared/tickets'
import { page } from '@/app/page'
import { useMe } from '@/app/me'
import { NotFound } from '@/app/Root'
import { BaseProvider } from '@/app/base'
import { Shell, type NavItem } from '@/app/Shell'
import { SosPage } from '@/features/care/SosPage'
import { SosRecord } from '@/features/care/SosRecord'
import { useRinging } from '@/features/gate/ringing'
import { useApi } from '@/lib/api'
import { GatePage } from './GatePage'
import { Home } from './Home'
import { RingProvider } from './Ring'

const BookAmenity = page(() => import('@/features/community/BookAmenity'), 'BookAmenity')
const Bookings = page(() => import('@/features/community/Bookings'), 'Bookings')
const Documents = page(() => import('@/features/community/Documents'), 'Documents')
const NoticePage = page(() => import('@/features/community/NoticePage'), 'NoticePage')
const Notices = page(() => import('@/features/community/Notices'), 'Notices')
const Polls = page(() => import('@/features/community/Polls'), 'Polls')
const PulsePage = page(() => import('@/features/community/PulsePage'), 'PulsePage')
const SocietyHub = page(() => import('@/features/community/SocietyHub'), 'SocietyHub')
const BillPage = page(() => import('@/features/money/BillPage'), 'BillPage')
const MyBills = page(() => import('@/features/money/MyBills'), 'MyBills')
const WhereItGoes = page(() => import('@/features/money/WhereItGoes'), 'WhereItGoes')
const Directory = page(() => import('@/features/people/Directory'), 'Directory')
const MyHelpers = page(() => import('@/features/people/MyHelpers'), 'MyHelpers')
const MyHome = page(() => import('@/features/people/MyHome'), 'MyHome')
const MyPermits = page(() => import('@/features/people/MyPermits'), 'MyPermits')
const Committee = page(() => import('@/features/society/Committee'), 'Committee')
const MyComplaints = page(() => import('@/features/tickets/MyComplaints'), 'MyComplaints')
const RaisePage = page(() => import('@/features/tickets/RaisePage'), 'RaisePage')
const TicketPage = page(() => import('@/features/tickets/TicketPage'), 'TicketPage')

export default function Resident() {
  return (
    <RingProvider>
      <Pages />
    </RingProvider>
  )
}

function Pages() {
  const api = useApi()
  const me = useMe()
  const { list } = useRinging()
  const { search } = useLocation()
  const tickets = useQuery(api.tickets.mine.queryOptions({}))
  const toConfirm = tickets.data?.items.filter((t) => t.status === 'resolved' && saysIfFixed(t, me.homes, me.child)).length ?? 0
  const nav: NavItem[] = [
    { to: '/resident', icon: House, label: 'Home', labelHi: 'होम', end: true },
    { to: '/resident/gate', icon: IdentificationCard, label: 'Gate', labelHi: 'गेट', badge: list.length },
    { to: '/resident/complaints', icon: Wrench, label: 'Complaints', labelHi: 'शिकायत', badge: toConfirm },
    { to: '/resident/bills', icon: CurrencyInr, label: 'Bills', labelHi: 'बिल' },
    { to: '/resident/society', icon: UsersFour, label: 'Society', labelHi: 'सोसाइटी' },
  ]
  return (
    <BaseProvider base="/resident">
      <Shell nav={nav}>
        <Routes>
          <Route index element={<Home />} />
          <Route path="gate" element={<GatePage />} />
          <Route path="helpers" element={<MyHelpers />} />
          <Route path="home" element={<MyHome />} />
          <Route path="permits" element={<MyPermits />} />
          <Route path="complaints" element={<MyComplaints />} />
          <Route path="complaints/new" element={<RaisePage />} />
          <Route path="complaints/:id" element={<TicketPage />} />
          <Route path="bills" element={<MyBills />} />
          <Route path="bills/where-it-goes" element={<WhereItGoes />} />
          <Route path="bills/:id" element={<BillPage />} />
          <Route path="society" element={<SocietyHub />} />
          <Route path="society/notices" element={<Notices />} />
          <Route path="society/notices/:id" element={<NoticePage />} />
          <Route path="society/polls" element={<Polls />} />
          <Route path="society/bookings" element={<Bookings />} />
          <Route path="society/bookings/:amenityId" element={<BookAmenity />} />
          <Route path="society/documents" element={<Documents />} />
          <Route path="society/directory" element={<Directory />} />
          <Route path="society/pulse" element={<PulsePage />} />
          {/* The message about a bill that waits goes to the office as well, where this is its address. */}
          <Route path="expenses" element={<Navigate to={`/resident/committee/spending${search}`} replace />} />
          <Route path="committee/*" element={me.active.committee ? <Committee /> : <Navigate to="/resident/society" replace />} />
          <Route path="sos" element={<SosPage back="/resident" />} />
          <Route path="sos/:id" element={<SosRecord back="/resident" />} />
          {/* Messages use one address for everyone. Residents have these pages under Society. */}
          {['notices/:id', 'polls', 'bookings', 'documents', 'pulse'].map((path) => (
            <Route key={path} path={path} element={<UnderSociety />} />
          ))}
          <Route path="*" element={<NotFound home="/resident" />} />
        </Routes>
      </Shell>
    </BaseProvider>
  )
}

function UnderSociety() {
  const { pathname, search } = useLocation()
  return <Navigate to={pathname.replace('/resident/', '/resident/society/') + search} replace />
}
