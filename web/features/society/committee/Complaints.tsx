import { CheckCircle } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { categoryOf } from '@shared/catalog'
import { clockOf } from '@shared/ticketClock'
import { count } from '@shared/money'
import { istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { categoryIcon, TicketRow } from '@/features/tickets/face'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Rows, Section } from '@/ui/Surface'
import { useDeskFigures } from '../DeskView'
import { deskFinding, type DeskReport } from '../findings'
import { Figures, FindingText } from '../Figures'
import { periodAt, periodName, type Period } from '../period'

/** How repairs go, without saying whose home they were in. */
export function Complaints() {
  const api = useApi()
  const base = useBase()
  const w = useWords()
  const { t, lang } = w
  const now = useNow(60_000)
  const today = istDay(now)
  const period = periodAt('month', today, today)
  const q = useQuery(api.reports.desk.queryOptions({ from: period.from, to: period.to }))
  const before = useQuery(api.reports.desk.queryOptions(period.before))
  const shared = useQuery(api.tickets.common.queryOptions({}))
  const late = shared.data?.items.filter((x) => clockOf(x, now).state === 'late') ?? []
  const others = shared.data?.items.filter((x) => !late.includes(x)) ?? []
  return (
    <Page wide title={t('Complaints', 'शिकायतें')} sub={periodName(period, lang)} back={`${base}/committee`} className="!max-w-6xl">
      <div className="grid items-start gap-7 min-[900px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Await query={q} skeleton={<SkeletonRows rows={6} />}>
          {(d) => (
            <div className="space-y-7">
              <FindingText {...deskFinding(d, before.data, period, w)} />
              <DeskFigures d={d} before={before.data} period={period} />
              {d.byCategory.length > 0 && (
                <Section title={t('What people complained about', 'लोगों ने किस बारे में शिकायत की')}>
                  <ul className="card ruled overflow-clip">
                    {d.byCategory.map((c) => {
                      const I = categoryIcon(c.category)
                      return (
                        <li key={c.category} className="flex items-center gap-3 px-4 py-3">
                          <I size={22} weight="duotone" className="shrink-0 text-ink-3" aria-hidden />
                          <span className="min-w-0 flex-1 font-[600]">{w.pick(categoryOf(c.category))}</span>
                          {c.late > 0 && <span className="t-small font-[620] text-stop-text">{t(`${count(c.late)} late`, `${count(c.late)} में देर`)}</span>}
                          <span className={cx('w-8 text-right text-[1.125rem] t-figure t-num', !c.raised && 'text-ink-3')}>{count(c.raised)}</span>
                        </li>
                      )
                    })}
                  </ul>
                  <p className="mt-2.5 px-1 t-small text-ink-2">{t('Flats and names are left out here. What happens inside a home stays between the family and the office.', 'यहां फ्लैट और नाम नहीं दिखते। घर के अंदर की बात परिवार और ऑफ़िस के बीच रहती है।')}</p>
                </Section>
              )}
            </div>
          )}
        </Await>
        <Section title={t('Open in the shared areas', 'साझा जगहों की खुली शिकायतें')} count={shared.data?.items.length || undefined}>
          <Await query={shared} isEmpty={(d) => !d.items.length} empty={<div className="card"><Empty compact icon={CheckCircle} title={t('Nothing is open', 'कुछ खुला नहीं है')}>{t('Lifts, lobbies, gardens and water are all fine.', 'लिफ्ट, लॉबी, बगीचा और पानी सब ठीक है।')}</Empty></div>}>
            {() => (
              <Rows>
                {[...late, ...others].map((x) => <TicketRow key={x.id} ticket={x} to={`${base}/complaints/${x.id}`} sub={x.place} />)}
              </Rows>
            )}
          </Await>
        </Section>
      </div>
    </Page>
  )
}

function DeskFigures({ d, before, period }: { d: DeskReport; before: DeskReport | undefined; period: Period }) {
  return <Figures items={useDeskFigures(d, before)} period={period} />
}
