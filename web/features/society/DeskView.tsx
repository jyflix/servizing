import { useMemo } from 'react'
import { categoryOf } from '@shared/catalog'
import { count } from '@shared/money'
import { useBase } from '@/app/base'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { useGo } from '@/lib/nav'
import { CategoryIcon } from '@/features/tickets/face'
import { Avatar } from '@/ui/Avatar'
import { Bars, ChartCard, Lines, Meter, series } from '@/ui/charts'
import { Section } from '@/ui/Surface'
import { Table, type Column } from '@/ui/Table'
import { deskFinding, ENOUGH, roughly, type DeskReport } from './findings'
import { Figures, FindingText, type Figure } from './Figures'
import { buckets, type Bucket, type Period } from './period'

type Kind = DeskReport['byCategory'][number]
type Crew = DeskReport['byCrew'][number]

/** The figures under the finding, each with what it was before. */
export function useDeskFigures(d: DeskReport, before: DeskReport | undefined): Figure[] {
  const { t } = useWords()
  return [
    { value: count(d.raised), label: t('came in', 'आईं'), was: before && count(before.raised) },
    { value: count(d.fixed), label: t('fixed', 'ठीक हुईं'), was: before && count(before.fixed) },
    { value: count(d.late), label: t('missed the promised time', 'वादे से देर'), was: before && count(before.late), bad: d.late > 0 },
    { value: count(d.reopened), label: t('came back', 'दोबारा खुलीं'), was: before && count(before.reopened) },
    { value: count(d.stillOpen), label: t('of these still open', 'इनमें से अब भी खुली') },
  ]
}

/**
 * Raised and fixed, for each mark on the chart, with the totals so far. A handful a day jumps up and down and says nothing;
 * added up, it shows whether the crew keeps pace.
 */
export function useDeskDays(d: DeskReport) {
  const { lang } = useWords()
  return useMemo(() => {
    const by = new Map(d.byDay.map((x) => [x.day, x]))
    const sum = (b: Bucket, key: 'raised' | 'fixed') => b.days.reduce((n, day) => n + (by.get(day)?.[key] ?? 0), 0)
    let [allRaised, allFixed] = [0, 0]
    return buckets(d.from, d.to, lang).map((b) => {
      const [raised, fixed] = [sum(b, 'raised'), sum(b, 'fixed')]
      allRaised += raised
      allFixed += fixed
      return { ...b, raised, fixed, allRaised, allFixed }
    })
  }, [d, lang])
}
/** Whether the crew keeps up with what comes in. */
export function useKeepingUp(d: DeskReport): string {
  const { t } = useWords()
  const gap = d.raised - d.fixed
  if (gap > 0) return t(`${count(gap)} more came in than ${d.fixed === 1 ? 'was' : 'were'} fixed`, `जितनी ठीक हुईं, उससे ${count(gap)} ज़्यादा आईं`)
  return gap < 0 ? t(`${count(-gap)} more were fixed than came in`, `जितनी आईं, उससे ${count(-gap)} ज़्यादा ठीक हुईं`) : t('As many were fixed as came in', 'जितनी आईं, उतनी ही ठीक हुईं')
}

export function DeskView({ d, before, period }: { d: DeskReport; before: DeskReport | undefined; period: Period }) {
  const w = useWords()
  const { t, pick, length } = w
  const base = useBase()
  const go = useGo()
  const figures = useDeskFigures(d, before)
  const days = useDeskDays(d)
  const keeping = useKeepingUp(d)
  const slow = d.byCategory.filter((c) => c.medianMs !== null && c.fixed > 0).sort((a, b) => b.medianMs! - a.medianMs!)
  const kinds: Column<Kind>[] = [
    { key: 'kind', head: t('Kind', 'किस तरह की'), phone: 'title', sort: (c) => pick(categoryOf(c.category)), cell: (c) => <KindName id={c.category} /> },
    { key: 'raised', head: t('Came in', 'आईं'), align: 'right', phone: 'end', sort: (c) => c.raised, cell: (c) => count(c.raised) },
    { key: 'time', head: t('On time', 'समय पर'), align: 'right', sort: (c) => (c.fixed ? c.onTimePct : null), cell: (c) => <OnTime pct={c.onTimePct} n={c.fixed} /> },
    { key: 'late', head: t('Late', 'देर से'), align: 'right', sort: (c) => c.late, cell: (c) => <Phoned label={t('late', 'देर से')} value={c.late} bad /> },
    { key: 'visit', head: t('First visit', 'पहली बार में'), align: 'right', phone: 'hide', sort: (c) => (c.fixed ? c.firstVisitPct : null), cell: (c) => (c.fixed && c.firstVisitPct !== null ? `${c.firstVisitPct}%` : '') },
    { key: 'back', head: t('Came back', 'दोबारा खुलीं'), align: 'right', sort: (c) => c.reopened, cell: (c) => <Phoned label={t('came back', 'दोबारा')} value={c.reopened} /> },
  ]
  const crew: Column<Crew>[] = [
    { key: 'name', head: t('Name', 'नाम'), phone: 'title', sort: (c) => c.name, cell: (c) => <Person name={c.name} title={c.title} /> },
    { key: 'fixed', head: t('Jobs done', 'काम पूरे'), align: 'right', phone: 'end', sort: (c) => c.fixed, cell: (c) => count(c.fixed) },
    { key: 'time', head: t('On time', 'समय पर'), align: 'right', sort: (c) => (c.fixed >= ENOUGH ? c.onTimePct : null), cell: (c) => <Fair pct={c.onTimePct} n={c.fixed} label={t('on time', 'समय पर')} /> },
    { key: 'visit', head: t('First visit', 'पहली बार में'), align: 'right', sort: (c) => (c.fixed >= ENOUGH ? c.firstVisitPct : null), cell: (c) => <Fair pct={c.firstVisitPct} n={c.fixed} label={t('first visit', 'पहली बार में')} /> },
    { key: 'rating', head: t('Rating', 'रेटिंग'), align: 'right', sort: (c) => c.rating, cell: (c) => <Stars c={c} /> },
  ]
  return (
    <div className="space-y-7">
      <FindingText {...deskFinding(d, before, period, w)} />
      <Figures items={figures} period={period} />
      {(d.raised > 0 || d.fixed > 0) && (
        <>
          <div className="grid items-start gap-6 min-[1100px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <ChartCard
              title={keeping}
              sub={t('Added up day by day. Fixed also counts complaints from before, so it can run ahead.', 'दिन-ब-दिन जोड़कर। ठीक हुईं में पहले की शिकायतें भी हैं, इसलिए वे आगे भी निकल सकती हैं।')}
              legend={[{ label: t('Came in', 'आईं'), color: series[3] }, { label: t('Fixed', 'ठीक हुईं'), color: series[0] }]}
              table={{ head: [t('When', 'कब'), t('Came in', 'आईं'), t('Fixed', 'ठीक हुईं')], rows: days.map((x) => [x.full, x.raised, x.fixed]) }}
            >
              <Lines labels={days.map((x) => x.label)} fullLabels={days.map((x) => x.full)} lines={[{ name: t('came in so far', 'अब तक आईं'), values: days.map((x) => x.allRaised), color: series[3] }, { name: t('fixed so far', 'अब तक ठीक हुईं'), values: days.map((x) => x.allFixed), color: series[0] }]} height={220} />
            </ChartCard>
            <RatingCard d={d} />
          </div>
          <Section title={t('By kind of complaint', 'किस तरह की शिकायतें')}>
            <Table rows={d.byCategory} columns={kinds} rowKey={(c) => c.category} initialSort={{ key: 'raised', dir: -1 }} onRow={(c) => go(`${base}/complaints?view=list&category=${c.category}&from=${d.from}&to=${d.to}`)} />
          </Section>
          <div className="grid items-start gap-6 min-[1100px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            {d.byCrew.length > 0 && (
              <Section title={t('Who did the work', 'किसने काम किया')}>
                <Table rows={d.byCrew} columns={crew} rowKey={(c) => c.userId} initialSort={{ key: 'name', dir: 1 }} />
                <p className="mt-2.5 px-1 t-small text-ink-2">{fairNote(t)}</p>
              </Section>
            )}
            {slow.length > 0 && (
              <ChartCard title={t('How long a repair takes', 'एक काम में कितना समय लगता है')} sub={t('Half were done within this time. Waiting for a part or for someone to be home is not counted.', 'आधे काम इतने समय में हुए। पुर्ज़े या घर पर किसी के होने का इंतज़ार नहीं गिना।')}>
                <Bars data={slow.map((c) => ({ key: c.category, label: pick(categoryOf(c.category)), value: c.medianMs!, text: length(roughly(c.medianMs!)) }))} />
              </ChartCard>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export const fairNote = (t: (en: string, hi: string) => string): string =>
  t('In order of name, not of merit. A lift takes longer than a bulb, so read these with the kind of work in mind. Shares under five jobs and ratings under five votes are left out, because luck decides those.', 'नाम के क्रम में, अच्छे-बुरे के क्रम में नहीं। लिफ्ट में बल्ब से ज़्यादा समय लगता है, इसलिए काम देखकर समझें। पांच से कम काम या पांच से कम रेटिंग पर हिस्सा नहीं दिखाया, क्योंकि वह किस्मत की बात होती है।')

function KindName({ id }: { id: string }) {
  const { pick } = useWords()
  return (
    <span className="flex items-center gap-2.5 font-[600]">
      <CategoryIcon id={id} size={20} weight="duotone" className="shrink-0 text-ink-3" aria-hidden />
      {pick(categoryOf(id))}
    </span>
  )
}
function Person({ name, title }: { name: string; title: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <Avatar name={name} size={32} />
      <span className="min-w-0"><span className="block font-[600] leading-tight">{name}</span><span className="block t-small text-ink-2">{title}</span></span>
    </span>
  )
}
/** On a phone the column heads are gone, so a bare number needs its word. Zeros say nothing there. */
function Phoned({ label, value, bad }: { label: string; value: number; bad?: boolean }) {
  return (
    <span className={cx(bad && value > 0 && 'font-[650] text-stop-text', !value && 'text-ink-3 max-[899px]:hidden')}>
      {count(value)} <span className="min-[900px]:hidden">{label}</span>
    </span>
  )
}
function OnTime({ pct, n }: { pct: number | null; n: number }) {
  const { t } = useWords()
  if (!n || pct === null) return <span className="text-ink-3">{t('none fixed', 'कोई ठीक नहीं')}</span>
  return (
    <span className="inline-flex items-center gap-2.5">
      <Meter value={pct} label={t('On time', 'समय पर')} tone={pct < 70 ? 'bay' : 'enamel'} className="!h-1.5 w-16 max-[899px]:hidden" />
      <span className="min-w-10">{pct}%</span>
      <span className="-ml-1.5 min-[900px]:hidden">{t('on time', 'समय पर')}</span>
    </span>
  )
}
/** A share of three jobs is luck. It is shown as what it is: too few to say. */
function Fair({ pct, n, label }: { pct: number | null; n: number; label: string }) {
  const { t } = useWords()
  if (n < ENOUGH || pct === null) return <span className="text-ink-3 max-[899px]:hidden">{t('too few', 'बहुत कम')}</span>
  return <>{pct}% <span className="min-[900px]:hidden">{label}</span></>
}
function Stars({ c }: { c: Crew }) {
  const { t } = useWords()
  if (c.rating === null) return <span className="text-ink-3">{c.ratings ? t(`${c.ratings} so far`, `अभी ${c.ratings}`) : t('none yet', 'अभी नहीं')}</span>
  return <span className="font-[650]">{c.rating.toFixed(1)} <span className="font-[500] text-ink-2">{t(`from ${c.ratings}`, `${c.ratings} से`)}</span></span>
}

export function RatingCard({ d }: { d: DeskReport }) {
  const { t } = useWords()
  const word = (n: number) => t(n === 1 ? '1 star' : `${n} stars`, `${n} स्टार`)
  return (
    <ChartCard
      title={d.rating !== null ? t(`${d.rating.toFixed(1)} out of 5 from residents`, `निवासियों ने 5 में से ${d.rating.toFixed(1)} दिए`) : d.ratings ? t('Too few ratings for an average', 'औसत के लिए रेटिंग कम हैं') : t('Nobody has rated a repair yet', 'अभी किसी ने रेटिंग नहीं दी')}
      sub={t(`${count(d.ratings)} of ${count(d.fixed)} repairs were rated`, `${count(d.fixed)} में से ${count(d.ratings)} कामों को रेटिंग मिली`)}
    >
      <Bars data={[5, 4, 3, 2, 1].map((n) => ({ key: String(n), label: word(n), value: d.starsGiven[n - 1] ?? 0 }))} />
    </ChartCard>
  )
}
