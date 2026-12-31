import { useMe } from '@/app/me'
import { Skeleton } from '@/ui/Feedback'
import { CrewView } from './CrewView'
import { DeskView } from './DeskView'
import { OwnerView } from './OwnerView'
import type { Detail } from './words'

/**
 * One complaint, shown the way this person needs it: the crew member who has it gets the job, the office gets the controls, and
 * everyone else gets the journey. `panel` is for the side of the board. `fresh` prints the slip, once, right after it is raised.
 */
export function TicketBody({ ticket: x, here, panel, fresh = false, onPrinted, onLeave }: { ticket: Detail; here: string; panel?: boolean; fresh?: boolean; onPrinted?: () => void; onLeave: () => void }) {
  const me = useMe()
  const { role } = me.active
  if (role === 'technician' && x.you.worker) return <CrewView ticket={x} onLeave={onLeave} />
  if (role === 'supervisor' || role === 'helpdesk' || role === 'admin' || role === 'hq') return <DeskView ticket={x} here={here} panel={panel} fresh={fresh} onPrinted={onPrinted} onLeave={onLeave} />
  return <OwnerView ticket={x} here={here} fresh={fresh} onPrinted={onPrinted ?? (() => {})} />
}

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
