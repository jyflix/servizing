import { BaseProvider } from '@/app/base'
import { Shell } from '@/app/Shell'
import { AdminPages, useAdminNav } from './pages'

export default function Admin() {
  const nav = useAdminNav('/admin')
  return (
    <BaseProvider base="/admin">
      <Shell nav={nav}>
        <AdminPages home="/admin" />
      </Shell>
    </BaseProvider>
  )
}
