import { Broom, House, Package, UsersThree } from '@phosphor-icons/react'
import { Route, Routes } from 'react-router'
import { NotFound } from '@/app/Root'
import { Shell, type NavItem } from '@/app/Shell'
import { Inside } from './Inside'
import { NewEntry } from './NewEntry'
import { Parcels } from './Parcels'
import { Post } from './Post'

const nav: NavItem[] = [
  { to: '/guard', icon: House, label: 'Gate', labelHi: 'गेट', end: true },
  { to: '/guard/inside', icon: UsersThree, label: 'Inside', labelHi: 'अंदर' },
  { to: '/guard/helpers', icon: Broom, label: 'House help', labelHi: 'सहायक' },
  { to: '/guard/parcels', icon: Package, label: 'Parcels', labelHi: 'पार्सल' },
]

export default function Guard() {
  return (
    <Shell nav={nav}>
      <Routes>
        <Route index element={<Post />} />
        <Route path="new/:kind" element={<NewEntry />} />
        <Route path="inside" element={<Inside />} />
        <Route path="parcels" element={<Parcels />} />
        <Route path="*" element={<NotFound home="/guard" />} />
      </Routes>
    </Shell>
  )
}
