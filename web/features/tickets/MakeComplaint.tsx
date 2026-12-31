import { CaretRight, Wrench } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { goto } from '@/lib/nav'
import { ButtonLink } from '@/ui/Button'
import { statusWords } from './face'
import { titleOf } from './words'

/**
 * What a guard found on a round, or an incident that broke something, made into a job for the crew. The place and the words come
 * along, so nobody has to carry them in their head from one page to the next. A complaint about that place since then is named here.
 */
export function MakeComplaint({ place, words, since, className }: { place: string; words: string; since: Date; className?: string }) {
  const api = useApi()
  const me = useMe()
  const base = useBase()
  const { t } = useWords()
  const q = useQuery(api.tickets.list.queryOptions({ search: place.slice(0, 60), from: istDay(since) }, { enabled: place !== '' && me.can('ticket.viewAll') }))
  const made = q.data?.items.find((x) => !x.unit && x.place === place && x.createdAt >= since)
  const may = me.can('ticket.raiseForOthers')
  if (!may && !made) return null
  return (
    <span className={cx('flex flex-wrap items-center gap-x-4 gap-y-2', className)}>
      {made && (
        <Link to={`${base}/complaints/${made.id}`} viewTransition onClick={() => goto('push')} className="inline-flex min-h-10 items-center gap-1.5 font-[640] text-enamel-text">
          {t(`#${made.number} ${titleOf(made, t)}, ${statusWords[made.status].en.toLowerCase()}`, `#${made.number} ${titleOf(made, t)}, ${statusWords[made.status].hi}`)}
          <CaretRight size={14} weight="bold" className="shrink-0" aria-hidden />
        </Link>
      )}
      {may && <ButtonLink to={`${base}/complaints/new?${new URLSearchParams({ place, words })}`} size="s" tone={made ? 'ghost' : 'slab'} icon={Wrench}>{made ? t('Make another', 'एक और दर्ज करें') : t('Make it a complaint', 'शिकायत दर्ज करें')}</ButtonLink>}
    </span>
  )
}
