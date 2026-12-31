import { CurrencyInr, House, IdentificationCard, Wrench } from '@phosphor-icons/react'
import { Route, Routes } from 'react-router'
import { NotFound } from '@/app/Root'
import { Shell, type NavItem } from '@/app/Shell'
import { GatePage } from './GatePage'
import { RingProvider } from './Ring'

const nav: NavItem[] = [
  { to: '/resident', icon: House, label: 'Home', labelHi: 'होम', end: true },
  { to: '/resident/gate', icon: IdentificationCard, label: 'Gate', labelHi: 'गेट' },
  { to: '/resident/complaints', icon: Wrench, label: 'Complaints', labelHi: 'शिकायत' },
  { to: '/resident/bills', icon: CurrencyInr, label: 'Bills', labelHi: 'बिल' },
]

export default function Resident() {
  return (
    <RingProvider>
      <Shell nav={nav}>
        <Routes>
          <Route path="gate" element={<GatePage />} />
          <Route path="*" element={<NotFound home="/resident" />} />
        </Routes>
      </Shell>
    </RingProvider>
  )
}
