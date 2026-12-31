import { Users } from '@phosphor-icons/react'
import type { CSSProperties, ReactNode, Ref } from 'react'
import { Plan } from '@/art/Plans'
import { placeHi } from '@/features/gate/placeWords'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Lamp, Status } from '@/ui/Lamp'
import { Plate } from '@/ui/Plate'
import { bookingWords, runsOver, ticketNo, whole, type Visit } from './words'

/** Small bites along one edge, where paper was torn off along its holes. */
const bites = (edge: 'top' | 'bottom'): CSSProperties => {
  const mask = `linear-gradient(#000 0 0) ${edge === 'bottom' ? 'top' : 'bottom'} / 100% calc(100% - 6px) no-repeat, radial-gradient(circle 3.6px at 50% ${edge === 'bottom' ? '100%' : '0%'}, #0000 95%, #000) ${edge} / 12px 6.5px repeat-x`
  return { mask, WebkitMask: mask }
}
export const tornBottom = bites('bottom')
export const tornTop = bites('top')

/**
 * A booking that has just been torn off flies from the middle of the screen to its place among the tickets, folding down to the
 * small one as it goes. Both ends wear this name while it does.
 */
export const flying = { viewTransitionName: 'ticket' }
export const Flight = () => (
  <style href="ticket-flight" precedence="default">
    {`::view-transition-group(ticket){z-index:3;animation-duration:.38s;animation-timing-function:var(--ease-move);overflow:clip;overflow-clip-margin:16px}
::view-transition-old(ticket){animation-duration:.13s}
::view-transition-new(ticket){animation-duration:.18s}`}
  </style>
)

/** When, in the words a person would use, with the hour large enough to read at the door. */
function When({ visit: v, big }: { visit: Visit; big?: boolean }) {
  const { t, day, time } = useWords()
  const now = useNow(60_000)
  const on = v.startsAt.getTime() <= now && now < v.endsAt.getTime() && v.first.status === 'confirmed'
  const end = `${runsOver(v) ? `${day(v.endsAt)}, ` : ''}${time(v.endsAt)}`
  const until = whole(t(`to ${end}`, `से ${end}`))
  return (
    <>
      <p className={cx('font-[620]', big ? 'text-lg' : 't-label')}>{on ? <span className="inline-flex items-center gap-1.5 text-go-text"><Lamp tone="go" live />{t('On now', 'अभी चल रही है')}</span> : day(v.startsAt)}</p>
      <p className={cx('mt-0.5 flex flex-wrap items-baseline gap-x-1.5 font-[780] leading-[1.08] [font-stretch:104%] t-num', big ? 'text-[1.875rem]' : 'text-[1.375rem]')}>
        <span className="whitespace-nowrap">{time(v.startsAt)}</span>
        <span className={cx('font-[600] leading-[1.3] text-ink-2 [font-stretch:100%]', big ? 'text-lg' : 'text-[0.9375rem]')}>{until}</span>
      </p>
    </>
  )
}

/** A booking as the ticket it is: the place from above, the hour, whose it is, and its number or what it is waiting for. */
export function Ticket({ visit: v, big, dead, end, ref, className }: { visit: Visit; big?: boolean; dead?: boolean; end?: ReactNode; ref?: Ref<HTMLDivElement>; className?: string }) {
  const { t } = useWords()
  const b = v.first
  const s = bookingWords[b.status]
  return (
    <div ref={ref} className={cx(dead && 'opacity-60 grayscale', className)} style={{ filter: 'drop-shadow(0 6px 14px rgb(10 18 14 / 0.13))' }}>
      <div className={cx('grid overflow-hidden rounded-t-[1.25rem] bg-card text-left', big ? 'grid-rows-[9.5rem_auto]' : 'grid-cols-[clamp(4.5rem,23vw,5.75rem)_minmax(0,1fr)]')} style={tornBottom}>
        <span className="relative block overflow-hidden"><Plan kind={b.kind} className="absolute inset-0 size-full" /></span>
        <div className={cx('min-w-0 border-dashed border-slab-2', big ? 'border-t-2 px-6 pb-6 pt-5' : 'border-l-2 px-4 pb-4 pt-3.5')}>
          <div className="flex items-start justify-between gap-3">
            <p className={cx('min-w-0 leading-snug [overflow-wrap:anywhere]', big ? 't-title' : 'font-[680]')}>{t(b.amenity, placeHi(b.amenity))}</p>
            <Plate label={b.unit} size={big ? 'm' : 's'} className="mt-0.5" />
          </div>
          <div className={big ? 'mt-3' : 'mt-1.5'}><When visit={v} big={big} /></div>
          {b.place && <p className={cx('mt-1 text-ink-2', big ? '' : 't-small')}>{t(b.place, placeHi(b.place))}</p>}
          <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-1.5 text-ink-2 t-small', big ? 'mt-4' : 'mt-2.5')}>
            {b.status === 'confirmed' ? <span className="rounded-md bg-slab px-1.5 py-0.5 font-[680] text-ink t-num">{t('No.', 'नं.')} {ticketNo(b.id)}</span> : <Status tone={s.tone}>{t(s.en, s.hi)}</Status>}
            <span className="flex items-center gap-1"><Users size={15} weight="fill" aria-hidden /><span className="sr-only">{t('People', 'लोग')} </span>{b.people}</span>
            {end && <span className="ml-auto">{end}</span>}
          </div>
        </div>
      </div>
    </div>
  )
}
