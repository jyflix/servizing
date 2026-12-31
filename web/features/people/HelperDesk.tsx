import { Broom } from '@phosphor-icons/react'
import { useMe } from '@/app/me'
import { Empty } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Counter } from './Counter'
import { Register } from './Register'

/** For a guard, the check-in counter. For the office, the register of everyone who works in people's homes. */
export function HelperDesk() {
  const me = useMe()
  if (me.active.role === 'guard') return <Counter />
  if (me.can('helper.manage')) return <Register />
  return (
    <Page title="House help" wide>
      <Empty icon={Broom} title="Kept by the society's own office">The guards and the helpdesk register house help and check them in. Open a flat to see who works there.</Empty>
    </Page>
  )
}
