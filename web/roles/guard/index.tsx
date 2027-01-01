import { Broom, Footprints, House, Megaphone, NotePencil, Package, Siren, Truck, UserCheck, UsersThree, WarningDiamond, Wrench } from '@phosphor-icons/react'
import { Route, Routes } from 'react-router'
import { page } from '@/app/page'
import { BaseProvider } from '@/app/base'
import { NotFound } from '@/app/Root'
import { Shell, type NavItem } from '@/app/Shell'
import { SosPage } from '@/features/care/SosPage'
import { SosRecord } from '@/features/care/SosRecord'
import { Inside } from './Inside'
import { NewEntry } from './NewEntry'
import { Post } from './Post'
import { Verdicts } from './Verdicts'

const NoticePage = page(() => import('@/features/community/NoticePage'), 'NoticePage')
const Notices = page(() => import('@/features/community/Notices'), 'Notices')
const HelperDesk = page(() => import('@/features/people/HelperDesk'), 'HelperDesk')
const GuardLog = page(() => import('@/features/security/GuardLog'), 'GuardLog')
const Incidents = page(() => import('@/features/security/Incidents'), 'Incidents')
const Patrol = page(() => import('@/features/security/Patrol'), 'Patrol')
const TodayPermits = page(() => import('@/features/security/TodayPermits'), 'TodayPermits')
const MyDuty = page(() => import('@/features/team/MyDuty'), 'MyDuty')
const RaisePage = page(() => import('@/features/tickets/RaisePage'), 'RaisePage')
const TicketPage = page(() => import('@/features/tickets/TicketPage'), 'TicketPage')
const Parcels = page(() => import('./Parcels'), 'Parcels')

const nav: NavItem[] = [
  { to: '/guard', icon: House, label: 'Gate', labelHi: 'गेट', end: true },
  { to: '/guard/inside', icon: UsersThree, label: 'Inside', labelHi: 'अंदर' },
  { to: '/guard/helpers', icon: Broom, label: 'House help', labelHi: 'सहायक' },
  { to: '/guard/parcels', icon: Package, label: 'Parcels', labelHi: 'पार्सल' },
  { to: '/guard/duty', icon: UserCheck, label: 'My duty', labelHi: 'मेरी ड्यूटी' },
  { to: '/guard/patrol', icon: Footprints, label: 'Patrol', labelHi: 'गश्त' },
  { to: '/guard/log', icon: NotePencil, label: 'Log book', labelHi: 'रजिस्टर' },
  { to: '/guard/permits', icon: Truck, label: 'Moving and works', labelHi: 'शिफ्टिंग और काम' },
  { to: '/guard/incidents', icon: WarningDiamond, label: 'Incidents', labelHi: 'घटनाएं' },
  { to: '/guard/complaints/new', icon: Wrench, label: 'Report a fault', labelHi: 'खराबी बताएं' },
  { to: '/guard/notices', icon: Megaphone, label: 'Notices', labelHi: 'सूचनाएं' },
  { to: '/guard/sos', icon: Siren, label: 'SOS', labelHi: 'SOS' },
]

export default function Guard() {
  return (
    <BaseProvider base="/guard">
      <Shell nav={nav}>
        <Routes>
          <Route index element={<Post />} />
          <Route path="new/:kind" element={<NewEntry />} />
          <Route path="inside" element={<Inside />} />
          <Route path="parcels" element={<Parcels />} />
          <Route path="helpers" element={<HelperDesk />} />
          <Route path="duty" element={<MyDuty />} />
          <Route path="patrol" element={<Patrol />} />
          <Route path="log" element={<GuardLog />} />
          <Route path="permits" element={<TodayPermits />} />
          <Route path="incidents" element={<Incidents />} />
          <Route path="complaints/new" element={<RaisePage />} />
          <Route path="complaints/:id" element={<TicketPage />} />
          <Route path="notices" element={<Notices />} />
          <Route path="notices/:id" element={<NoticePage />} />
          <Route path="sos" element={<SosPage back="/guard" />} />
          <Route path="sos/:id" element={<SosRecord back="/guard" />} />
          <Route path="*" element={<NotFound home="/guard" />} />
        </Routes>
      </Shell>
      <Verdicts />
    </BaseProvider>
  )
}
