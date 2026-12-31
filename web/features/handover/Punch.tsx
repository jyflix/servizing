import { HANDOVER_STAGES } from '@shared/catalog'
import { cx } from '@/lib/cx'
import type { Handover } from './words'

/** Twelve steps on a punch card, three to a stage. A filled one is done, a hollow ring is late, a pale one is still to come. */
export function Punch({ handover: h, size = 8 }: { handover: Handover; size?: number }) {
  return (
    <span className="inline-flex shrink-0 gap-[5px]" role="img" aria-label={`${h.done} of ${h.total} steps done${h.late ? `, ${h.late} late` : ''}`}>
      {HANDOVER_STAGES.map((stage) => (
        <span key={stage.id} className="flex gap-[2px]">
          {h.steps
            .filter((s) => s.stage === stage.id)
            .map((s) => <span key={s.id} style={{ width: size, height: size }} className={cx('rounded-[2.5px]', s.doneOn ? 'bg-go' : s.late ? 'shadow-[inset_0_0_0_2px_var(--stop)]' : 'bg-slab-2')} />)}
        </span>
      ))}
    </span>
  )
}
