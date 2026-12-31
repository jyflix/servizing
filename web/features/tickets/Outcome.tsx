import { fmtDuration } from '@shared/time'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { Avatar } from '@/ui/Avatar'
import { Proof } from './Photos'
import { firstOf, type Detail } from './words'

/** Who fixed it, how long it took, what they did, and the work itself to look at. */
export function Outcome({ ticket: x }: { ticket: Detail }) {
  const { t, length } = useWords()
  const who = x.assignee?.name ?? null
  const took = x.resolvedAt ? x.resolvedAt.getTime() - x.clockFrom.getTime() : null
  const early = x.resolvedAt ? x.dueAt.getTime() - x.resolvedAt.getTime() : 0
  if (!who && !x.fixNote) return null
  return (
    <section className="card space-y-4 p-5">
      <div className="flex items-center gap-3.5">
        {who && <Avatar name={who} size={48} />}
        <div className="min-w-0 flex-1">
          <p className="font-[680] leading-snug">{who ? t(`${firstOf(who)} fixed it${took ? ` in ${fmtDuration(took)}` : ''}`, `${firstOf(who)} ने ${took ? `${length(took)} में ` : ''}ठीक किया`) : t('Fixed', 'ठीक हो गया')}</p>
          {took !== null && <p className={cx('t-label', early >= 0 ? 'text-go-text' : 'text-stop-text')}>{early >= 0 ? t('In the time we promised', 'वादे के समय में') : t(`${fmtDuration(early)} later than we promised`, `वादे से ${length(early)} देर से`)}</p>}
        </div>
      </div>
      {x.fixNote && <p className="leading-snug [overflow-wrap:anywhere]">{x.fixNote}</p>}
      <Proof ticket={x} />
    </section>
  )
}
