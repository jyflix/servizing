import { AirplaneTakeoff, Broom, Buildings, CalendarBlank, CalendarCheck, Certificate, ChartBar, CheckSquareOffset, ClipboardText, ClockCounterClockwise, CurrencyInr, FileText, Footprints, Gauge, GearSix, HandCoins, Handshake, Heartbeat, IdentificationCard, Key, Kanban, Lifebuoy, ListChecks, Megaphone, Package, Receipt, Scales, SquaresFour, Storefront, Sun, Truck, UserCheck, UserPlus, UsersThree, Wallet, WarningDiamond, Wrench } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Navigate, Route, Routes } from 'react-router'
import { page } from '@/app/page'
import { useMe, useSociety } from '@/app/me'
import { NotFound } from '@/app/Root'
import type { NavItem } from '@/app/Shell'
import { ToRequests } from '@/features/people/ToRequests'
import { SosPage } from '@/features/care/SosPage'
import { SosRecord } from '@/features/care/SosRecord'
import { Overview } from '@/features/society/Overview'
import { useApi } from '@/lib/api'

const SosHistory = page(() => import('@/features/care/SosHistory'), 'SosHistory')
const Wellbeing = page(() => import('@/features/care/Wellbeing'), 'Wellbeing')
const AmenityCalendar = page(() => import('@/features/community/AmenityCalendar'), 'AmenityCalendar')
const AmenitySetup = page(() => import('@/features/community/AmenitySetup'), 'AmenitySetup')
const Documents = page(() => import('@/features/community/Documents'), 'Documents')
const NoticePage = page(() => import('@/features/community/NoticePage'), 'NoticePage')
const Notices = page(() => import('@/features/community/Notices'), 'Notices')
const Polls = page(() => import('@/features/community/Polls'), 'Polls')
const PulseResults = page(() => import('@/features/community/PulseResults'), 'PulseResults')
const BillPage = page(() => import('@/features/money/BillPage'), 'BillPage')
const Dues = page(() => import('@/features/money/Dues'), 'Dues')
const Expenses = page(() => import('@/features/money/Expenses'), 'Expenses')
const FlatAccount = page(() => import('@/features/money/FlatAccount'), 'FlatAccount')
const Invoices = page(() => import('@/features/money/Invoices'), 'Invoices')
const IssueBills = page(() => import('@/features/money/IssueBills'), 'IssueBills')
const MoneyOverview = page(() => import('@/features/money/MoneyOverview'), 'MoneyOverview')
const Payments = page(() => import('@/features/money/Payments'), 'Payments')
const Rates = page(() => import('@/features/money/Rates'), 'Rates')
const TakePayment = page(() => import('@/features/money/TakePayment'), 'TakePayment')
const FlatPage = page(() => import('@/features/people/FlatPage'), 'FlatPage')
const Flats = page(() => import('@/features/people/Flats'), 'Flats')
const HelperDesk = page(() => import('@/features/people/HelperDesk'), 'HelperDesk')
const ImportResidents = page(() => import('@/features/people/ImportResidents'), 'ImportResidents')
const PermitDesk = page(() => import('@/features/people/PermitDesk'), 'PermitDesk')
const Requests = page(() => import('@/features/people/Requests'), 'Requests')
const GateLog = page(() => import('@/features/security/GateLog'), 'GateLog')
const Incidents = page(() => import('@/features/security/Incidents'), 'Incidents')
const PatrolReview = page(() => import('@/features/security/PatrolReview'), 'PatrolReview')
const AuditLog = page(() => import('@/features/society/AuditLog'), 'AuditLog')
const Reports = page(() => import('@/features/society/Reports'), 'Reports')
const Settings = page(() => import('@/features/society/Settings'), 'Settings')
const Attendance = page(() => import('@/features/team/Attendance'), 'Attendance')
const Leaves = page(() => import('@/features/team/Leaves'), 'Leaves')
const MyDuty = page(() => import('@/features/team/MyDuty'), 'MyDuty')
const Roster = page(() => import('@/features/team/Roster'), 'Roster')
const Staff = page(() => import('@/features/team/Staff'), 'Staff')
const StaffPage = page(() => import('@/features/team/StaffPage'), 'StaffPage')
const Board = page(() => import('@/features/tickets/Board'), 'Board')
const RaisePage = page(() => import('@/features/tickets/RaisePage'), 'RaisePage')
const TicketPage = page(() => import('@/features/tickets/TicketPage'), 'TicketPage')
const Equipment = page(() => import('@/features/upkeep/Equipment'), 'Equipment')
const EquipmentPage = page(() => import('@/features/upkeep/EquipmentPage'), 'EquipmentPage')
const Licences = page(() => import('@/features/upkeep/Licences'), 'Licences')
const LogBook = page(() => import('@/features/upkeep/LogBook'), 'LogBook')
const Stock = page(() => import('@/features/upkeep/Stock'), 'Stock')
const Upkeep = page(() => import('@/features/upkeep/Upkeep'), 'Upkeep')
const Vendors = page(() => import('@/features/upkeep/Vendors'), 'Vendors')
const WorkOrderPage = page(() => import('@/features/upkeep/WorkOrderPage'), 'WorkOrderPage')
const Handovers = page(() => import('@/features/handover/Handovers'), 'Handovers')

/** One society's whole menu. A society admin gets it at `/admin`; head office gets the same one inside any society it opens. */
export function useAdminNav(base: string): NavItem[] {
  const api = useApi()
  const { features, status } = useSociety()
  const me = useMe()
  const waiting = useQuery(api.people.requests.queryOptions()).data?.items.length
  const at = (path: string) => (path ? `${base}/${path}` : base)
  return [
    { to: at(''), icon: SquaresFour, label: 'Overview', end: true, group: 'Today' },
    { to: at('complaints'), icon: Kanban, label: 'Complaints', group: 'Today' },
    { to: at('gate-log'), icon: IdentificationCard, label: 'Gate log', group: 'Today' },
    { to: at('people'), icon: Buildings, label: 'Flats', group: 'People' },
    { to: at('requests'), icon: UserPlus, label: 'Join requests', badge: waiting, group: 'People' },
    ...(status === 'onboarding' ? [{ to: at('handovers'), icon: Key, label: 'Handovers', group: 'People' }] : []),
    // The register is kept at the gate and at the desk. From head office, who works in a flat is on the page of the flat.
    ...(me.can('helper.manage') ? [{ to: at('helpers'), icon: Broom, label: 'House help', group: 'People' }] : []),
    { to: at('permits'), icon: Truck, label: 'Moving and works', group: 'People' },
    { to: at('team'), icon: UsersThree, label: 'Team', group: 'Staff' },
    // Head office looks at the team, and the society keeps its book.
    ...(me.can('attendance.manage')
      ? [
          { to: at('attendance'), icon: ClipboardText, label: 'Attendance', group: 'Staff' },
          { to: at('roster'), icon: CalendarBlank, label: 'Roster', group: 'Staff' },
        ]
      : []),
    // Head office answers when an admin asks.
    ...(me.can('leave.decide') ? [{ to: at('leaves'), icon: AirplaneTakeoff, label: 'Leave', group: 'Staff' }] : []),
    // An admin stands on the roster like everybody else: with a shift, leave to ask for, and a book that waits for them.
    ...(me.can('attendance.mark') ? [{ to: at('duty'), icon: UserCheck, label: 'My duty', group: 'Staff' }] : []),
    { to: at('money'), icon: CurrencyInr, label: 'Money', end: true, group: 'Money' },
    { to: at('payments'), also: at('take-payment'), icon: CheckSquareOffset, label: 'Payments', group: 'Money' },
    { to: at('bills'), icon: Receipt, label: 'Bills', group: 'Money' },
    { to: at('dues'), icon: HandCoins, label: 'Dues', group: 'Money' },
    { to: at('expenses'), icon: Wallet, label: 'Spending', group: 'Money' },
    { to: at('rates'), icon: Scales, label: 'Rates', group: 'Money' },
    { to: at('upkeep'), icon: ListChecks, label: 'Upkeep', group: 'The place' },
    { to: at('equipment'), icon: Wrench, label: 'Equipment', group: 'The place' },
    // Head office looks after the society from outside, and nobody takes a bulb from there.
    ...(me.can('stock.use') ? [{ to: at('stock'), icon: Package, label: 'Store room', group: 'The place' }] : []),
    { to: at('vendors'), icon: Storefront, label: 'Vendors', group: 'The place' },
    { to: at('licences'), icon: Certificate, label: 'Licences', group: 'The place' },
    { to: at('log-book'), icon: Gauge, label: 'Plant log', group: 'The place' },
    { to: at('notices'), icon: Megaphone, label: 'Notices', group: 'Community' },
    { to: at('polls'), icon: Handshake, label: 'Polls', group: 'Community' },
    { to: at('bookings'), icon: CalendarCheck, label: 'Bookings', group: 'Community' },
    { to: at('documents'), icon: FileText, label: 'Documents', group: 'Community' },
    { to: at('pulse'), icon: Heartbeat, label: 'Resident pulse', group: 'Community' },
    { to: at('patrols'), icon: Footprints, label: 'Patrols', group: 'Safety' },
    { to: at('incidents'), icon: WarningDiamond, label: 'Incidents', group: 'Safety' },
    { to: at('sos-history'), icon: Lifebuoy, label: 'SOS', group: 'Safety' },
    ...(features.wellbeing ? [{ to: at('wellbeing'), icon: Sun, label: 'Morning calls', group: 'Safety' }] : []),
    { to: at('reports'), icon: ChartBar, label: 'Reports', group: 'Running it' },
    { to: at('settings'), icon: GearSix, label: 'Settings', group: 'Running it' },
    { to: at('audit'), icon: ClockCounterClockwise, label: 'History', group: 'Running it' },
  ]
}

export function AdminPages({ home }: { home: string }) {
  const me = useMe()
  return (
    <Routes>
      <Route index element={<Overview />} />
      <Route path="complaints" element={<Board />} />
      <Route path="complaints/new" element={<RaisePage />} />
      <Route path="complaints/:id" element={<TicketPage />} />
      <Route path="gate-log" element={<GateLog />} />
      <Route path="patrols" element={<PatrolReview />} />
      <Route path="incidents" element={<Incidents />} />
      <Route path="people" element={<Flats />} />
      <Route path="people/requests" element={<ToRequests />} />
      <Route path="people/import" element={<ImportResidents />} />
      <Route path="people/:id" element={<FlatPage />} />
      <Route path="requests" element={<Requests />} />
      <Route path="handovers" element={<Handovers />} />
      <Route path="helpers" element={<HelperDesk />} />
      <Route path="permits" element={<PermitDesk />} />
      <Route path="team" element={<Staff />} />
      <Route path="team/:id" element={<StaffPage />} />
      <Route path="attendance" element={<Attendance />} />
      <Route path="roster" element={<Roster />} />
      <Route path="leaves" element={<Leaves />} />
      <Route path="money" element={<MoneyOverview />} />
      <Route path="payments" element={<Payments />} />
      <Route path="take-payment" element={<TakePayment />} />
      <Route path="bills" element={<Invoices />} />
      <Route path="bills/new" element={<IssueBills />} />
      <Route path="bills/:id" element={<BillPage />} />
      <Route path="dues" element={<Dues />} />
      <Route path="dues/:id" element={<FlatAccount />} />
      <Route path="expenses" element={<Expenses />} />
      <Route path="rates" element={<Rates />} />
      <Route path="upkeep" element={<Upkeep />} />
      <Route path="upkeep/:id" element={<WorkOrderPage />} />
      <Route path="equipment" element={<Equipment />} />
      <Route path="equipment/:id" element={<EquipmentPage />} />
      <Route path="stock" element={<Stock />} />
      <Route path="vendors" element={<Vendors />} />
      <Route path="licences" element={<Licences />} />
      <Route path="log-book" element={<LogBook />} />
      <Route path="notices" element={<Notices />} />
      <Route path="notices/:id" element={<NoticePage />} />
      <Route path="polls" element={<Polls />} />
      <Route path="bookings" element={<AmenityCalendar />} />
      <Route path="bookings/setup" element={<AmenitySetup />} />
      <Route path="documents" element={<Documents />} />
      <Route path="pulse" element={<PulseResults />} />
      <Route path="sos-history" element={<SosHistory />} />
      {me.can('attendance.mark') && <Route path="duty" element={<MyDuty />} />}
      <Route path="wellbeing" element={<Wellbeing />} />
      <Route path="reports" element={<Reports />} />
      <Route path="settings" element={<Settings />} />
      <Route path="audit" element={<AuditLog />} />
      {/* Head office cannot press it from afar. Whoever comes here from an alert wants to see that alert. */}
      <Route path="sos" element={me.can('sos.raise') ? <SosPage back={home} /> : <Navigate to={`${home}/sos-history`} replace />} />
      <Route path="sos/:id" element={<SosRecord back={home} />} />
      <Route path="*" element={<NotFound home={home} />} />
    </Routes>
  )
}
