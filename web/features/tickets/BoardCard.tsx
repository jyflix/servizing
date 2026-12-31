import { UserPlus, UserSwitch, WarningOctagon } from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import type { PointerEvent } from 'react'
import { TICKET_FLOW } from '@shared/tickets'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { Avatar } from '@/ui/Avatar'
import { Lamp } from '@/ui/Lamp'
import { Plate } from '@/ui/Plate'
import { statusWords } from './face'
import { placeHi } from '@/features/gate/placeWords'
import { TimeLeft } from './TimeLeft'
import { jobTitle } from './jobWords'
import { firstOf, holdWords, inWords, type Item } from './words'

export const canGive = (x: Item): boolean => TICKET_FLOW.assign.from.includes(x.status)

interface CardProps {
  ticket: Item
  onOpen: () => void
  onGive?: () => void
  onGrab?: (e: PointerEvent<HTMLElement>) => void
  chosen?: boolean
  /** Somebody else's while one person is being looked at. */
  faint?: boolean
  /** The copy under the pointer while a card is being carried. */
  carried?: boolean
}

/** One complaint on the board: the door, what is wrong, how long is left, and whose it is. */
export function BoardCard({ ticket: x, onOpen, onGive, onGrab, chosen, faint, carried }: CardProps) {
  const words = useWords()
  const { t } = words
  const api = useApi()
  const queryClient = useQueryClient()
  const me = useMe()
  const urgent = x.priority === 'emergency'
  const s = statusWords[x.status]
  const { main, more } = jobTitle(x, t)
  const where = x.unit ?? t(x.place, placeHi(x.place))
  const state = x.status === 'on_hold' ? `${t(holdWords(x.holdReason).en, holdWords(x.holdReason).hi)}${x.holdUntil ? `, ${inWords(x.holdUntil, words)}` : ''}` : x.status === 'resolved' && x.resolvedAt ? t(`Finished ${inWords(x.resolvedAt, words)}`, `${inWords(x.resolvedAt, words)} को पूरा`) : t(s.en, s.hi)
  return (
    <article className={cx('group relative rounded-2xl bg-card transition-[box-shadow,opacity] duration-100', chosen ? 'shadow-[inset_0_0_0_2.5px_var(--enamel-text)]' : urgent ? 'shadow-[inset_0_0_0_2px_var(--stop)]' : 'shadow-[inset_0_0_0_1px_var(--line)]', faint && 'opacity-35', carried && 'rotate-2 shadow-lift')}>
      <button
        type="button"
        onClick={onOpen}
        onPointerDown={onGrab}
        // Asked for as the pointer arrives, so the panel is usually full by the time it has slid in.
        onPointerEnter={() => void queryClient.prefetchQuery(api.tickets.get.queryOptions({ ticketId: x.id }))}
        aria-current={chosen || undefined}
        aria-label={`#${x.number}, ${where}, ${x.title}, ${t(s.en, s.hi)}${x.assignee ? `, ${x.assignee.name}` : ''}`}
        className={cx('block w-full rounded-2xl px-3 pb-3 pt-3 text-left', onGrab && 'cursor-grab active:cursor-grabbing')}
      >
        <span className="flex items-start justify-between gap-2">
          {x.unit ? <Plate label={x.unit} size="s" /> : <span className="min-w-0 pt-px font-[660] leading-tight t-small [overflow-wrap:anywhere]">{where}</span>}
          <TimeLeft ticket={x} />
        </span>
        <span className="mt-2 line-clamp-2 font-[640] leading-[1.25] [overflow-wrap:anywhere]">{main}</span>
        {more && <span className="mt-0.5 line-clamp-1 text-ink-2 t-small [overflow-wrap:anywhere]">{more}</span>}
        {urgent && <span className="mt-1.5 flex items-center gap-1 font-[700] text-stop-text t-small"><WarningOctagon size={15} weight="fill" aria-hidden />{t('Emergency', 'इमरजेंसी')}</span>}
        {(x.assignee || !onGive) && (
          <span className="mt-2.5 flex items-center gap-2">
            {x.assignee && <Avatar name={x.assignee.name} size={26} />}
            <span className="min-w-0 flex-1 leading-tight t-small">
              {x.assignee && <span className="block truncate font-[640]">{firstOf(x.assignee.name)}</span>}
              <span className="flex items-center gap-1.5 text-ink-2"><Lamp tone={s.tone} live={s.live} size={7} /><span className="min-w-0 [overflow-wrap:anywhere]">{state}</span></span>
            </span>
          </span>
        )}
      </button>
      {onGive && me.can('ticket.triage') && canGive(x) && (x.assignee ? (
        <button type="button" onClick={onGive} aria-label={t(`Give ${where} to someone else`, `${where} किसी और को दें`)} title={t('Give it to someone else', 'किसी और को दें')} className="absolute bottom-1.5 right-1.5 grid size-10 place-items-center rounded-xl text-ink-3 opacity-0 hover:bg-slab hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 max-[899px]:size-11 max-[899px]:opacity-100">
          <UserSwitch size={19} weight="bold" aria-hidden />
        </button>
      ) : (
        <div className="px-3 pb-3">
          <button type="button" onClick={onGive} aria-label={t(`Choose who goes, ${where}`, `किसे दें, ${where}`)} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-enamel-soft font-[640] text-enamel-text transition-transform duration-100 active:scale-[0.98] t-label max-[899px]:min-h-12">
            <UserPlus size={18} weight="bold" aria-hidden />
            {t('Choose who goes', 'किसे दें')}
          </button>
        </div>
      ))}
    </article>
  )
}
