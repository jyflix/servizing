import { Suspense } from 'react'
import { CalendarCheck, Medal, Megaphone, QrCode, Siren, UserCheck, WarningCircle, Wrench } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Route, Routes } from 'react-router'
import { page } from '@/app/page'
import { BaseProvider } from '@/app/base'
import { NotFound } from '@/app/Root'
import { Shell, type NavItem } from '@/app/Shell'
import { SosPage } from '@/features/care/SosPage'
import { SosRecord } from '@/features/care/SosRecord'
import { Jobs } from '@/features/tickets/Jobs'
import { useApi } from '@/lib/api'

// Nobody sees it, so if its file does not arrive nobody misses it either: what waits is sent from the page of the check.
const Outbox = page(() => import('@/features/upkeep/Outbox').catch(() => ({ Outbox: () => null })), 'Outbox')
const NoticePage = page(() => import('@/features/community/NoticePage'), 'NoticePage')
const Notices = page(() => import('@/features/community/Notices'), 'Notices')
const MyDuty = page(() => import('@/features/team/MyDuty'), 'MyDuty')
const MyWork = page(() => import('@/features/tickets/MyWork'), 'MyWork')
const RaisePage = page(() => import('@/features/tickets/RaisePage'), 'RaisePage')
const TicketPage = page(() => import('@/features/tickets/TicketPage'), 'TicketPage')
const EquipmentPage = page(() => import('@/features/upkeep/EquipmentPage'), 'EquipmentPage')
const MyUpkeep = page(() => import('@/features/upkeep/MyUpkeep'), 'MyUpkeep')
const ScanEquipment = page(() => import('@/features/upkeep/ScanEquipment'), 'ScanEquipment')
const WorkOrderPage = page(() => import('@/features/upkeep/WorkOrderPage'), 'WorkOrderPage')

export default function Crew() {
  const api = useApi()
  const fresh = useQuery(api.tickets.jobs.queryOptions()).data?.open.filter((j) => j.status === 'assigned').length
  const nav: NavItem[] = [
    { to: '/crew', icon: Wrench, label: 'Jobs', labelHi: 'काम', end: true, badge: fresh },
    { to: '/crew/upkeep', icon: CalendarCheck, label: 'Upkeep', labelHi: 'देखरेख' },
    { to: '/crew/duty', icon: UserCheck, label: 'My duty', labelHi: 'मेरी ड्यूटी' },
    { to: '/crew/me', icon: Medal, label: 'My record', labelHi: 'मेरा रिकॉर्ड' },
    { to: '/crew/scan', icon: QrCode, label: 'Scan equipment', labelHi: 'मशीन स्कैन' },
    { to: '/crew/complaints/new', icon: WarningCircle, label: 'Report a fault', labelHi: 'खराबी बताएं' },
    { to: '/crew/notices', icon: Megaphone, label: 'Notices', labelHi: 'सूचनाएं' },
    { to: '/crew/sos', icon: Siren, label: 'SOS', labelHi: 'SOS' },
  ]
  return (
    <BaseProvider base="/crew">
      <Shell nav={nav}>
        <Suspense><Outbox /></Suspense>
        <Routes>
          <Route index element={<Jobs />} />
          <Route path="complaints/new" element={<RaisePage />} />
          <Route path="complaints/:id" element={<TicketPage />} />
          <Route path="upkeep" element={<MyUpkeep />} />
          <Route path="upkeep/:id" element={<WorkOrderPage />} />
          <Route path="equipment/:id" element={<EquipmentPage />} />
          <Route path="scan" element={<ScanEquipment />} />
          <Route path="duty" element={<MyDuty />} />
          <Route path="me" element={<MyWork />} />
          <Route path="notices" element={<Notices />} />
          <Route path="notices/:id" element={<NoticePage />} />
          <Route path="sos" element={<SosPage back="/crew" />} />
          <Route path="sos/:id" element={<SosRecord back="/crew" />} />
          <Route path="*" element={<NotFound home="/crew" />} />
        </Routes>
      </Shell>
    </BaseProvider>
  )
}
