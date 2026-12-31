import { Suspense } from 'react'
import { AirplaneTakeoff, CalendarBlank, CalendarCheck, Certificate, ChartBar, ClipboardText, Footprints, Gauge, IdentificationCard, Kanban, Megaphone, Package, Siren, Storefront, UserCheck, UsersThree, Wallet, WarningDiamond, Wrench } from '@phosphor-icons/react'
import { Route, Routes } from 'react-router'
import { page } from '@/app/page'
import { BaseProvider } from '@/app/base'
import { NotFound } from '@/app/Root'
import { Shell, type NavItem } from '@/app/Shell'
import { SosPage } from '@/features/care/SosPage'
import { SosRecord } from '@/features/care/SosRecord'
import { Board } from '@/features/tickets/Board'

// Nobody sees it, so if its file does not arrive nobody misses it either: what waits is sent from the page of the check.
const Outbox = page(() => import('@/features/upkeep/Outbox').catch(() => ({ Outbox: () => null })), 'Outbox')
const NoticePage = page(() => import('@/features/community/NoticePage'), 'NoticePage')
const Notices = page(() => import('@/features/community/Notices'), 'Notices')
const GateLog = page(() => import('@/features/security/GateLog'), 'GateLog')
const Incidents = page(() => import('@/features/security/Incidents'), 'Incidents')
const PatrolReview = page(() => import('@/features/security/PatrolReview'), 'PatrolReview')
const Reports = page(() => import('@/features/society/Reports'), 'Reports')
const Attendance = page(() => import('@/features/team/Attendance'), 'Attendance')
const Leaves = page(() => import('@/features/team/Leaves'), 'Leaves')
const MyDuty = page(() => import('@/features/team/MyDuty'), 'MyDuty')
const Roster = page(() => import('@/features/team/Roster'), 'Roster')
const Staff = page(() => import('@/features/team/Staff'), 'Staff')
const StaffPage = page(() => import('@/features/team/StaffPage'), 'StaffPage')
const RaisePage = page(() => import('@/features/tickets/RaisePage'), 'RaisePage')
const TicketPage = page(() => import('@/features/tickets/TicketPage'), 'TicketPage')
const Expenses = page(() => import('@/features/money/Expenses'), 'Expenses')
const Equipment = page(() => import('@/features/upkeep/Equipment'), 'Equipment')
const EquipmentPage = page(() => import('@/features/upkeep/EquipmentPage'), 'EquipmentPage')
const Stock = page(() => import('@/features/upkeep/Stock'), 'Stock')
const Upkeep = page(() => import('@/features/upkeep/Upkeep'), 'Upkeep')
const Vendors = page(() => import('@/features/upkeep/Vendors'), 'Vendors')
const Licences = page(() => import('@/features/upkeep/Licences'), 'Licences')
const LogBook = page(() => import('@/features/upkeep/LogBook'), 'LogBook')
const WorkOrderPage = page(() => import('@/features/upkeep/WorkOrderPage'), 'WorkOrderPage')

const nav: NavItem[] = [
  { to: '/supervisor', icon: Kanban, label: 'Board', labelHi: 'बोर्ड', end: true },
  { to: '/supervisor/team', icon: UsersThree, label: 'Team', labelHi: 'टीम' },
  { to: '/supervisor/upkeep', icon: CalendarCheck, label: 'Upkeep', labelHi: 'देखरेख' },
  { to: '/supervisor/patrols', icon: Footprints, label: 'Patrols', labelHi: 'गश्त' },
  { to: '/supervisor/attendance', icon: ClipboardText, label: 'Attendance', labelHi: 'हाज़िरी' },
  { to: '/supervisor/roster', icon: CalendarBlank, label: 'Roster', labelHi: 'रोस्टर' },
  { to: '/supervisor/leaves', icon: AirplaneTakeoff, label: 'Leave', labelHi: 'छुट्टी' },
  { to: '/supervisor/equipment', icon: Wrench, label: 'Equipment', labelHi: 'मशीनें' },
  { to: '/supervisor/stock', icon: Package, label: 'Store room', labelHi: 'स्टोर' },
  { to: '/supervisor/vendors', icon: Storefront, label: 'Vendors', labelHi: 'कंपनियां' },
  { to: '/supervisor/licences', icon: Certificate, label: 'Licences', labelHi: 'लाइसेंस' },
  { to: '/supervisor/log-book', icon: Gauge, label: 'Plant log', labelHi: 'प्लांट लॉग' },
  { to: '/supervisor/expenses', icon: Wallet, label: 'Spending', labelHi: 'खर्च' },
  { to: '/supervisor/gate-log', icon: IdentificationCard, label: 'Gate log', labelHi: 'गेट रजिस्टर' },
  { to: '/supervisor/incidents', icon: WarningDiamond, label: 'Incidents', labelHi: 'घटनाएं' },
  { to: '/supervisor/reports', icon: ChartBar, label: 'Reports', labelHi: 'रिपोर्ट' },
  { to: '/supervisor/notices', icon: Megaphone, label: 'Notices', labelHi: 'सूचनाएं' },
  { to: '/supervisor/duty', icon: UserCheck, label: 'My duty', labelHi: 'मेरी ड्यूटी' },
  { to: '/supervisor/sos', icon: Siren, label: 'SOS', labelHi: 'SOS' },
]

export default function Supervisor() {
  return (
    <BaseProvider base="/supervisor">
      <Shell nav={nav}>
        <Suspense><Outbox /></Suspense>
        <Routes>
          <Route index element={<Board />} />
          <Route path="complaints" element={<Board />} />
          <Route path="complaints/new" element={<RaisePage />} />
          <Route path="complaints/:id" element={<TicketPage />} />
          <Route path="team" element={<Staff />} />
          <Route path="team/:id" element={<StaffPage />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="roster" element={<Roster />} />
          <Route path="leaves" element={<Leaves />} />
          <Route path="upkeep" element={<Upkeep />} />
          <Route path="upkeep/:id" element={<WorkOrderPage />} />
          <Route path="equipment" element={<Equipment />} />
          <Route path="equipment/:id" element={<EquipmentPage />} />
          <Route path="stock" element={<Stock />} />
          <Route path="patrols" element={<PatrolReview />} />
          <Route path="gate-log" element={<GateLog />} />
          <Route path="incidents" element={<Incidents />} />
          <Route path="expenses" element={<Expenses />} />
          <Route path="vendors" element={<Vendors />} />
          <Route path="licences" element={<Licences />} />
          <Route path="log-book" element={<LogBook />} />
          <Route path="reports" element={<Reports />} />
          <Route path="duty" element={<MyDuty />} />
          <Route path="notices" element={<Notices />} />
          <Route path="notices/:id" element={<NoticePage />} />
          <Route path="sos" element={<SosPage back="/supervisor" />} />
          <Route path="sos/:id" element={<SosRecord back="/supervisor" />} />
          <Route path="*" element={<NotFound home="/supervisor" />} />
        </Routes>
      </Shell>
    </BaseProvider>
  )
}
