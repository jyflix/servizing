import { useQuery } from '@tanstack/react-query'
import { addDays, istDay } from '@shared/time'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Await, Skeleton } from '@/ui/Feedback'

const hour = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`

/** Two things worth knowing about the last seven days, kept small: how soon flats answer, and when the gate is busy. */
export function GateFigures({ className }: { className?: string }) {
  const api = useApi()
  const { t, length } = useWords()
  const today = istDay(useNow(60_000))
  const q = useQuery(api.reports.gate.queryOptions({ from: addDays(today, -6), to: today }, { staleTime: 5 * 60_000 }))
  return (
    <aside className={cx('min-w-0', className)} aria-label={t('The last seven days', 'पिछले सात दिन')}>
      <Await query={q} skeleton={<Skeleton className="h-28 rounded-card min-[1100px]:h-72" />}>
        {(r) => (
          <div className="card grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-6 gap-y-5 p-4 min-[1100px]:grid-cols-1 min-[1100px]:p-5">
            <p className="col-span-full -mb-3 t-small text-ink-3">{t('The last 7 days', 'पिछले 7 दिन')}</p>
            <div>
              <p className="t-label text-ink-2">{t('Flats answer in', 'जवाब आता है')}</p>
              <p className="mt-1.5 whitespace-nowrap text-[1.75rem] t-figure min-[1100px]:text-[2.125rem]">{r.answers.medianMs === null ? t('No rings', 'घंटी नहीं') : length(r.answers.medianMs)}</p>
              {r.answers.answeredPct !== null && <p className="mt-1.5 t-small text-ink-2">{t(`${r.answers.answeredPct} of 100 rings answered`, `100 में से ${r.answers.answeredPct} घंटी का जवाब`)}</p>}
            </div>
            <Hours report={r} />
          </div>
        )}
      </Await>
    </aside>
  )
}

function Hours({ report: r }: { report: Out['reports']['gate'] }) {
  const { t } = useWords()
  const top = Math.max(1, ...r.byHour.map((h) => h.total))
  return (
    <figure className="min-w-0">
      <figcaption className="t-label text-ink-2">{r.busiestHour === null ? t('No entries yet', 'अभी कोई एंट्री नहीं') : <>{t('Busiest', 'सबसे व्यस्त')} <span className="font-[680] text-ink">{t(`${hour(r.busiestHour)} to ${hour(r.busiestHour + 1)}`, `${hour(r.busiestHour)} से ${hour(r.busiestHour + 1)}`)}</span></>}</figcaption>
      <div className="mt-2 flex h-12 items-end gap-px min-[1100px]:h-20 min-[1100px]:gap-0.5" role="img" aria-label={r.byHour.filter((h) => h.total).map((h) => `${hour(h.hour)}: ${h.total}`).join(', ')}>
        {r.byHour.map((h) => (
          <span key={h.hour} title={`${hour(h.hour)}: ${h.total}`} className="flex h-full min-w-0 flex-1 items-end">
            <span className={cx('w-full rounded-t-[2px]', h.hour === r.busiestHour ? 'bg-chart-1' : 'bg-chart-1/40')} style={{ height: h.total ? `${Math.max(4, (h.total / top) * 100)}%` : 1 }} />
          </span>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[0.75rem] leading-none text-ink-3" aria-hidden>
        {[0, 6, 12, 18].map((h) => <span key={h} className="flex-1">{hour(h)}</span>)}
      </div>
    </figure>
  )
}
