import { CaretRight, UserCheck } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { SHIFTS, shiftSpan } from '@shared/duty'
import { fmtClock, minutesOf } from '@shared/time'
import { useBase } from '@/app/base'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { goto } from '@/lib/nav'

/** Pay follows the punch, so a forgotten one is worth the top of the first page, for the crew and at the gate. */
export function DutyFirst() {
  const api = useApi()
  const base = useBase()
  const { t } = useWords()
  const now = useNow(60_000)
  const { data } = useQuery(api.team.myDay.queryOptions())
  if (!data?.canPunchIn || (data.today.state !== 'expected' && data.today.state !== 'missing')) return null
  const { day, shift } = data.today
  const from = shift === 'OFF' ? null : fmtClock(minutesOf(SHIFTS[shift].from))
  // The office waits a while before it calls somebody late. The shift has begun all the same, and the duty page says so.
  const begun = shift !== 'OFF' && shiftSpan(day, shift).from.getTime() <= now
  return (
    <Link to={`${base}/duty`} viewTransition onClick={() => goto('push')} className={cx('flex min-h-20 items-center gap-4 rounded-card p-4 active:scale-[0.985]', data.today.state === 'missing' ? 'bg-bay text-bay-ink' : 'bg-bay-soft text-bay-text')}>
      <UserCheck size={34} weight="fill" className="shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-[740] leading-tight">{t('Start your duty first', 'पहले ड्यूटी शुरू करें')}</span>
        {from && <span className="mt-0.5 block t-label">{begun ? t(`Your shift began at ${from}`, `शिफ्ट ${from} पर शुरू हो चुकी है`) : t(`Your shift begins at ${from}`, `शिफ्ट ${from} पर शुरू होगी`)}</span>}
      </span>
      <CaretRight size={22} weight="bold" className="shrink-0" aria-hidden />
    </Link>
  )
}
