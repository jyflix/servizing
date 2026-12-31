import { Broom, Buildings, CalendarCheck, CurrencyInr, FileText, Headset, IdentificationCard, Megaphone, Siren, Sun, Truck, UserCheck, UserPlus, WarningDiamond, Wrench } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Route, Routes } from 'react-router'
import { page } from '@/app/page'
import { BaseProvider } from '@/app/base'
import { useSociety } from '@/app/me'
import { NotFound } from '@/app/Root'
import { Shell, type NavItem } from '@/app/Shell'
import { SosPage } from '@/features/care/SosPage'
import { SosRecord } from '@/features/care/SosRecord'
import { DeskHome } from '@/features/people/DeskHome'
import { ToRequests } from '@/features/people/ToRequests'
import { useApi } from '@/lib/api'

const Wellbeing = page(() => import('@/features/care/Wellbeing'), 'Wellbeing')
const AmenityCalendar = page(() => import('@/features/community/AmenityCalendar'), 'AmenityCalendar')
const Documents = page(() => import('@/features/community/Documents'), 'Documents')
const NoticePage = page(() => import('@/features/community/NoticePage'), 'NoticePage')
const Notices = page(() => import('@/features/community/Notices'), 'Notices')
const TakePayment = page(() => import('@/features/money/TakePayment'), 'TakePayment')
const FlatPage = page(() => import('@/features/people/FlatPage'), 'FlatPage')
const Flats = page(() => import('@/features/people/Flats'), 'Flats')
const HelperDesk = page(() => import('@/features/people/HelperDesk'), 'HelperDesk')
const PermitDesk = page(() => import('@/features/people/PermitDesk'), 'PermitDesk')
const Requests = page(() => import('@/features/people/Requests'), 'Requests')
const GateLog = page(() => import('@/features/security/GateLog'), 'GateLog')
const Incidents = page(() => import('@/features/security/Incidents'), 'Incidents')
const MyDuty = page(() => import('@/features/team/MyDuty'), 'MyDuty')
const Board = page(() => import('@/features/tickets/Board'), 'Board')
const RaisePage = page(() => import('@/features/tickets/RaisePage'), 'RaisePage')
const TicketPage = page(() => import('@/features/tickets/TicketPage'), 'TicketPage')

export default function Desk() {
  const api = useApi()
  const { features } = useSociety()
  const waiting = useQuery(api.people.requests.queryOptions()).data?.items.length
  const nav: NavItem[] = [
    { to: '/desk', icon: Headset, label: 'Front desk', end: true, group: 'Today' },
    { to: '/desk/complaints', icon: Wrench, label: 'Complaints', group: 'Today' },
    { to: '/desk/people', icon: Buildings, label: 'Flats', group: 'Today' },
    { to: '/desk/bookings', icon: CalendarCheck, label: 'Bookings', group: 'Today' },
    ...(features.wellbeing ? [{ to: '/desk/wellbeing', icon: Sun, label: 'Morning calls', group: 'Today' }] : []),
    { to: '/desk/requests', icon: UserPlus, label: 'Join requests', badge: waiting, group: 'Residents' },
    { to: '/desk/permits', icon: Truck, label: 'Moving and works', group: 'Residents' },
    { to: '/desk/helpers', icon: Broom, label: 'House help', group: 'Residents' },
    { to: '/desk/take-payment', icon: CurrencyInr, label: 'Take a payment', group: 'Residents' },
    { to: '/desk/notices', icon: Megaphone, label: 'Notices', group: 'Society' },
    { to: '/desk/documents', icon: FileText, label: 'Documents', group: 'Society' },
    { to: '/desk/gate-log', icon: IdentificationCard, label: 'Gate log', group: 'Society' },
    { to: '/desk/incidents', icon: WarningDiamond, label: 'Incidents', group: 'Society' },
    { to: '/desk/duty', icon: UserCheck, label: 'My duty', group: 'Me' },
    { to: '/desk/sos', icon: Siren, label: 'SOS', group: 'Me' },
  ]
  return (
    <BaseProvider base="/desk">
      <Shell nav={nav}>
        <Routes>
          <Route index element={<DeskHome />} />
          <Route path="complaints" element={<Board />} />
          <Route path="complaints/new" element={<RaisePage />} />
          <Route path="complaints/:id" element={<TicketPage />} />
          <Route path="people" element={<Flats />} />
          <Route path="people/requests" element={<ToRequests />} />
          <Route path="people/:id" element={<FlatPage />} />
          <Route path="requests" element={<Requests />} />
          <Route path="permits" element={<PermitDesk />} />
          <Route path="helpers" element={<HelperDesk />} />
          <Route path="take-payment" element={<TakePayment />} />
          <Route path="bookings" element={<AmenityCalendar />} />
          <Route path="wellbeing" element={<Wellbeing />} />
          <Route path="notices" element={<Notices />} />
          <Route path="notices/:id" element={<NoticePage />} />
          <Route path="documents" element={<Documents />} />
          <Route path="gate-log" element={<GateLog />} />
          <Route path="incidents" element={<Incidents />} />
          <Route path="duty" element={<MyDuty />} />
          <Route path="sos" element={<SosPage back="/desk" />} />
          <Route path="sos/:id" element={<SosRecord back="/desk" />} />
          <Route path="*" element={<NotFound home="/desk" />} />
        </Routes>
      </Shell>
    </BaseProvider>
  )
}
