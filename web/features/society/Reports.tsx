import { Printer } from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { TopActions } from '@/app/Shell'
import { useApi } from '@/lib/api'
import { print as printPage } from '@/lib/download'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Segmented } from '@/ui/Segmented'
import { DeskView } from './DeskView'
import { Downloads } from './Downloads'
import { GateView } from './GateView'
import { Paper } from './Paper'
import { PeriodPicker, usePeriod } from './PeriodPicker'

type View = 'desk' | 'gate'

/** Two reports for a meeting: how repairs went, and how the gate went. Each opens with what it found. */
export function Reports() {
  const api = useApi()
  const { t } = useWords()
  const wide = useWide()
  const state = usePeriod()
  const { period } = state
  const [asked, setView] = useParam('view')
  const view: View = asked === 'gate' ? 'gate' : 'desk'
  const range = { from: period?.from ?? '', to: period?.to ?? '' }
  const past = period?.before ?? range
  const options = { enabled: Boolean(period), placeholderData: keepPreviousData, staleTime: 60_000 }
  const desk = useQuery(api.reports.desk.queryOptions(range, options))
  const gate = useQuery(api.reports.gate.queryOptions(range, options))
  const deskBefore = useQuery(api.reports.desk.queryOptions(past, options))
  const gateBefore = useQuery(api.reports.gate.queryOptions(past, options))
  const stale = desk.isPlaceholderData || gate.isPlaceholderData || deskBefore.isPlaceholderData || gateBefore.isPlaceholderData
  const ready = Boolean(period && desk.data && gate.data && !stale)
  // While the next period loads, the last one stays up, faded, and it keeps its own name.
  const [held, setHeld] = useState(period)
  if (period && !stale && held !== period) setHeld(period)
  const shown = stale ? (held ?? period) : period

  // The paper is kept at hand on a desk, so that the browser's own print command works as well. It stays once it is there:
  // printing itself makes the window narrower for a moment.
  const [paper, setPaper] = useState(wide)
  useEffect(() => {
    if (wide) setPaper(true)
  }, [wide])
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    if (!printing || !ready) return
    // Long enough for the charts to have finished drawing themselves.
    const timer = setTimeout(() => {
      printPage()
      setPrinting(false)
    }, paper && wide ? 60 : 900)
    return () => clearTimeout(timer)
  }, [printing, ready]) // eslint-disable-line react/exhaustive-deps
  const print = <Button tone="slab" size={wide ? 'm' : 's'} icon={Printer} busy={printing} disabled={!ready} onClick={() => { setPaper(true); setPrinting(true) }}>{t('Print', 'प्रिंट')}</Button>

  return (
    <Page wide title={t('Reports', 'रिपोर्ट')} actions={<>{print}<TopActions /></>}>
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
        <Segmented<View> label={t('Report', 'रिपोर्ट')} value={view} onChange={(v) => setView(v === 'gate' ? v : null)} options={[{ value: 'desk', label: t('Helpdesk', 'हेल्पडेस्क') }, { value: 'gate', label: t('Gate', 'गेट') }]} className="w-full min-[700px]:w-[15rem]" />
        <PeriodPicker state={state} />
      </div>
      {period && shown && (
        <div className={cx('space-y-9 pt-1 transition-opacity duration-150', stale && 'opacity-55')} aria-busy={stale}>
          {view === 'desk' ? (
            <Await query={desk} skeleton={<ReportSkeleton />}>{(d) => <DeskView d={d} before={deskBefore.data} period={shown} />}</Await>
          ) : (
            <Await query={gate} skeleton={<ReportSkeleton />}>{(d) => <GateView d={d} before={gateBefore.data} period={shown} />}</Await>
          )}
          <Downloads period={period} />
        </div>
      )}
      {paper && ready && period && <Paper key={`${period.from}${period.to}`} desk={{ now: desk.data!, before: deskBefore.data }} gate={{ now: gate.data!, before: gateBefore.data }} period={period} />}
    </Page>
  )
}

const ReportSkeleton = () => (
  <div className="space-y-7">
    <div className="max-w-xl space-y-3"><Skeleton className="h-8" /><Skeleton className="h-8 w-2/3" /><Skeleton className="h-4 w-5/6" /></div>
    <Skeleton className="h-24 !rounded-card" />
    <div className="grid gap-6 min-[1100px]:grid-cols-[1.5fr_1fr]"><Skeleton className="h-80 !rounded-card" /><Skeleton className="h-80 !rounded-card" /></div>
  </div>
)
