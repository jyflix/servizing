import { CheckSquareOffset, CurrencyInr, HandCoins, Megaphone, Receipt, Scales, Siren, SquaresFour, UserCheck, Wallet } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Route, Routes } from 'react-router'
import { page } from '@/app/page'
import { BaseProvider } from '@/app/base'
import { NotFound } from '@/app/Root'
import { Shell, type NavItem } from '@/app/Shell'
import { SosPage } from '@/features/care/SosPage'
import { SosRecord } from '@/features/care/SosRecord'
import { MoneyOverview } from '@/features/money/MoneyOverview'
import { useApi } from '@/lib/api'

const NoticePage = page(() => import('@/features/community/NoticePage'), 'NoticePage')
const Notices = page(() => import('@/features/community/Notices'), 'Notices')
const BillPage = page(() => import('@/features/money/BillPage'), 'BillPage')
const Dues = page(() => import('@/features/money/Dues'), 'Dues')
const Expenses = page(() => import('@/features/money/Expenses'), 'Expenses')
const FlatAccount = page(() => import('@/features/money/FlatAccount'), 'FlatAccount')
const Invoices = page(() => import('@/features/money/Invoices'), 'Invoices')
const IssueBills = page(() => import('@/features/money/IssueBills'), 'IssueBills')
const Payments = page(() => import('@/features/money/Payments'), 'Payments')
const Rates = page(() => import('@/features/money/Rates'), 'Rates')
const TakePayment = page(() => import('@/features/money/TakePayment'), 'TakePayment')
const MyDuty = page(() => import('@/features/team/MyDuty'), 'MyDuty')

export default function Accounts() {
  const api = useApi()
  const toCheck = useQuery(api.billing.overview.queryOptions()).data?.toCheck
  const nav: NavItem[] = [
    { to: '/accounts', icon: SquaresFour, label: 'Overview', end: true },
    { to: '/accounts/payments', icon: CheckSquareOffset, label: 'Payments', badge: toCheck?.count },
    { to: '/accounts/bills', icon: Receipt, label: 'Bills' },
    { to: '/accounts/dues', icon: HandCoins, label: 'Dues' },
    { to: '/accounts/expenses', icon: Wallet, label: 'Spending' },
    { to: '/accounts/take-payment', icon: CurrencyInr, label: 'Take a payment' },
    { to: '/accounts/rates', icon: Scales, label: 'Rates' },
    { to: '/accounts/notices', icon: Megaphone, label: 'Notices' },
    { to: '/accounts/duty', icon: UserCheck, label: 'My duty' },
    { to: '/accounts/sos', icon: Siren, label: 'SOS' },
  ]
  return (
    <BaseProvider base="/accounts">
      <Shell nav={nav}>
        <Routes>
          <Route index element={<MoneyOverview />} />
          <Route path="payments" element={<Payments />} />
          <Route path="take-payment" element={<TakePayment />} />
          <Route path="bills" element={<Invoices />} />
          <Route path="bills/new" element={<IssueBills />} />
          <Route path="bills/:id" element={<BillPage />} />
          <Route path="dues" element={<Dues />} />
          <Route path="dues/:id" element={<FlatAccount />} />
          <Route path="expenses" element={<Expenses />} />
          <Route path="rates" element={<Rates />} />
          <Route path="duty" element={<MyDuty />} />
          <Route path="notices" element={<Notices />} />
          <Route path="notices/:id" element={<NoticePage />} />
          <Route path="sos" element={<SosPage back="/accounts" />} />
          <Route path="sos/:id" element={<SosRecord back="/accounts" />} />
          <Route path="*" element={<NotFound home="/accounts" />} />
        </Routes>
      </Shell>
    </BaseProvider>
  )
}
