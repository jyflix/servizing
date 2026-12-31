import { LinkBreak } from '@phosphor-icons/react'
import { useMe } from '@/app/me'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Empty, Skeleton } from '@/ui/Feedback'
import { CrewView } from './CrewView'
import { DeskView } from './DeskView'
import { OwnerView } from './OwnerView'
import type { Detail } from './words'

/**
 * One complaint, shown the way this person needs it: the crew member who has it gets the job, the office gets the controls, and
 * everyone else gets the journey. `panel` is for the side of the board. `fresh` prints the slip, once, right after it is raised.
 * `early` is a complaint as the list knew it, while the rest is still being fetched.
 */
export function TicketBody({ ticket: x, here, panel, early = false, fresh = false, onPrinted, onLeave }: { ticket: Detail; here: string; panel?: boolean; early?: boolean; fresh?: boolean; onPrinted?: () => void; onLeave: () => void }) {
  const me = useMe()
  const { role } = me.active
  if (role === 'technician' && x.you.worker) return <CrewView ticket={x} early={early} onLeave={onLeave} />
  if (role === 'supervisor' || role === 'helpdesk' || role === 'admin' || role === 'hq') return <DeskView ticket={x} here={here} panel={panel} early={early} fresh={fresh} onPrinted={onPrinted} onLeave={onLeave} />
  return <OwnerView ticket={x} here={here} early={early} fresh={fresh} onPrinted={onPrinted ?? (() => {})} />
}

/** For a link that leads nowhere. Trying again would not help, so there is a way on instead. */
export function NotHere({ onLeave, panel }: { onLeave: () => void; panel?: boolean }) {
  const { t } = useWords()
  const me = useMe()
  return (
    <Empty icon={LinkBreak} title={t('We could not find this complaint', 'यह शिकायत नहीं मिली')} action={<Button tone="slab" onClick={onLeave}>{panel ? t('Close', 'बंद करें') : me.active.role === 'technician' ? t('See my jobs', 'मेरे काम देखें') : t('See all complaints', 'सभी शिकायतें देखें')}</Button>}>
      {me.active.role === 'resident' ? t('The link may be old, or for another flat.', 'लिंक पुराना हो सकता है, या किसी और फ्लैट का है।') : t('The link may be old, or for another society.', 'लिंक पुराना हो सकता है, या किसी और सोसाइटी का है।')}
    </Empty>
  )
}
export const isMissing = (error: unknown): boolean => (error as { data?: { code?: string } } | null)?.data?.code === 'NOT_FOUND'

/** The shape of the page while it is on its way. */
export function TicketSkeleton({ panel }: { panel?: boolean }) {
  return (
    <div className={panel ? 'space-y-5' : 'grid gap-6 min-[900px]:grid-cols-2'}>
      <div className="space-y-4">
        <Skeleton className={panel ? 'h-36' : 'h-52'} />
        <div className="card space-y-4 p-5">
          <Skeleton className="h-6 w-3/5" />
          <div className="flex items-center justify-between">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="size-9 !rounded-full" />)}</div>
          <Skeleton className="h-14 w-4/5" />
        </div>
      </div>
      <div className="card space-y-3 p-5">{[70, 90, 55, 80].map((w) => <span key={w} className="block" style={{ width: `${w}%` }}><Skeleton className="h-4" /></span>)}</div>
    </div>
  )
}
