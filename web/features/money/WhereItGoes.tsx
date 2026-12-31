import { ArrowDown, ArrowUp, CaretLeft, CaretRight, ChartPieSlice } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { count, roundRupee, rupees, rupeesShort } from '@shared/money'
import { daysBetween, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { IconButton } from '@/ui/Button'
import { Bars, series, Split } from '@/ui/charts'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { categoryHi, useDates } from './words'

type Spending = Out['expenses']['whereItGoes']
type Part = Spending['categories'][number]
const NAMED = 5
const OLDEST = 7

/** Where every hundred rupees went this quarter, against the one before. For everybody who pays in. */
export function WhereItGoes() {
  const { t } = useWords()
  const { text } = useDates()
  const base = useBase()
  const api = useApi()
  const [at, setAt] = useParam('back')
  const back = Math.min(OLDEST, Math.max(0, Number(at) || 0))
  const q = useQuery(api.expenses.whereItGoes.queryOptions({ back }))
  const move = (n: number) => setAt(n ? String(n) : null)
  return (
    <Page title={t('Where the money goes', 'पैसा कहां जाता है')} back={`${base}/bills`} wide className="!max-w-6xl">
      <div className="flex items-center gap-1">
        <IconButton icon={CaretLeft} label={t('Three months earlier', 'तीन महीने पहले')} tone="slab" size={40} disabled={back >= OLDEST} onClick={() => move(back + 1)} />
        <p className="min-w-0 px-2 font-[640]" aria-live="polite">
          {q.data ? text(q.data.quarter.label) : ' '}
          {q.data && stillOpen(q.data) && <span className="font-[480] text-ink-3">{t(', so far', ', अब तक')}</span>}
        </p>
        <IconButton icon={CaretRight} label={t('Three months later', 'तीन महीने बाद')} tone="slab" size={40} disabled={back === 0} onClick={() => move(back - 1)} />
      </div>
      <Await
        query={q}
        skeleton={<div className="space-y-6"><Skeleton className="h-16 max-w-xl" /><Skeleton className="h-24 rounded-2xl" /><SkeletonRows rows={6} /></div>}
        isEmpty={(d) => !d.categories.length}
        empty={<Empty icon={ChartPieSlice} title={t('No spending entered yet', 'अभी कोई खर्च दर्ज नहीं')}>{t('It shows here as soon as the office records and approves it. Look at an earlier quarter with the arrows.', 'ऑफ़िस के दर्ज और मंज़ूर करते ही यहां दिखेगा। पुराने महीने तीर से देखें।')}</Empty>}
      >
        {(d) => <Picture d={d} />}
      </Await>
    </Page>
  )
}

/** `₹2.10` for each square foot. The amounts are a few rupees, so the paise matter. */
const perFoot = (paise: number) => rupees(Math.abs(Math.round(paise)), { always2: true })

/** The quarter is running, or ended so lately that its last bills are still being entered. */
const stillOpen = (d: Spending) => d.quarter.running || daysBetween(d.quarter.to, istDay()) < 10

/** The one thing worth remembering, in one sentence. */
function useHeadline(d: Spending): string {
  const { t } = useWords()
  const { text } = useDates()
  const name = (c: Part) => t(c.label, categoryHi[c.category])
  const before = text(d.last.label).replace(/ \d{4}$/, '')
  if (!d.lastSpentPaise) return t(`${name(d.categories[0]!)} took the most: ${rupees(Math.round(d.categories[0]!.sharePct) * 100)} of every ₹100.`, `सबसे ज़्यादा ${name(d.categories[0]!)} पर गया: हर ₹100 में ${rupees(Math.round(d.categories[0]!.sharePct) * 100)}।`)
  // While the last bills are still coming in, a fall may only mean that December's salaries are not in yet. A rise is always real.
  const pool = stillOpen(d) ? d.categories.filter((c) => c.perSqftPaise > c.lastPerSqftPaise) : d.categories
  const most = [...pool].sort((a, b) => Math.abs(b.perSqftPaise - b.lastPerSqftPaise) - Math.abs(a.perSqftPaise - a.lastPerSqftPaise))[0]
  const change = most ? most.perSqftPaise - most.lastPerSqftPaise : 0
  // A few paise either way is noise, not news.
  if (!most || Math.abs(change) < Math.max(2, d.perSqftPaise * 0.01)) return t(`Almost nothing changed since ${before}.`, `पिछली तिमाही के मुकाबले लगभग कुछ नहीं बदला।`)
  return change > 0
    ? t(`${name(most)} went up the most: ${perFoot(change)} a square foot more than in ${before}.`, `सबसे ज़्यादा बढ़ा: ${name(most)}। हर वर्ग फुट पर पिछली तिमाही से ${perFoot(change)} ज़्यादा।`)
    : t(`${name(most)} came down the most: ${perFoot(change)} a square foot less than in ${before}.`, `सबसे ज़्यादा घटा: ${name(most)}। हर वर्ग फुट पर पिछली तिमाही से ${perFoot(change)} कम।`)
}

function Picture({ d }: { d: Spending }) {
  const { t } = useWords()
  const { text } = useDates()
  const me = useMe()
  const headline = useHeadline(d)
  const name = (c: Part) => t(c.label, categoryHi[c.category])
  const spent = d.categories.filter((c) => c.amountPaise > 0)
  // Five colours can be told apart. The small ones share a grey, and keep their own line below.
  const named = spent.slice(0, spent.length > NAMED + 1 ? NAMED : NAMED + 1)
  const rest = spent.slice(named.length)
  const colour = (c: Part) => series[named.indexOf(c)] ?? 'var(--ink-3)'
  const parts = [...named.map((c) => ({ label: name(c), value: c.amountPaise, color: colour(c), share: c.sharePct })), ...(rest.length ? [{ label: t('Everything else', 'बाकी सब'), value: rest.reduce((n, c) => n + c.amountPaise, 0), color: 'var(--ink-3)', share: rest.reduce((n, c) => n + c.sharePct, 0) }] : [])]
  const homes = me.homes.filter((h) => h.status === 'active' && h.areaSqft > 0)
  const over = d.collectedPaise - d.spentPaise
  return (
    <div className="min-[900px]:grid min-[900px]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] min-[900px]:gap-x-14">
      <div className="min-w-0">
        <h2 className="max-w-[24ch] text-[1.75rem] font-[760] leading-[1.12] [font-stretch:108%] min-[900px]:text-[2.25rem]">{headline}</h2>

        <figure className="mt-7">
          <figcaption className="mb-2.5 flex items-baseline justify-between gap-3">
            <span className="font-[640]">{t('Of every ₹100 the society spent', 'सोसाइटी के हर ₹100 में से')}</span>
          </figcaption>
          <div className="relative [&_[role=img]]:h-[5.5rem] [&_[role=img]]:rounded-2xl [&_ul]:hidden">
            <Split tall parts={parts} format={(v) => rupees(roundRupee(v))} />
            <div className="pointer-events-none absolute inset-0 flex gap-0.5" aria-hidden>
              {parts.map((p) => (
                <span key={p.label} className="flex min-w-1 flex-col items-center justify-center overflow-hidden px-1 text-white" style={{ flexGrow: p.value, flexBasis: 0 }}>
                  {p.share >= 8.5 && <span className="text-[1.375rem] font-[760] leading-none [font-stretch:94%] t-num">₹{Math.round(p.share)}</span>}
                  {p.share >= 8.5 && <span className="mt-1.5 hidden max-w-full truncate t-small min-[1100px]:block">{p.label}</span>}
                </span>
              ))}
            </div>
          </div>
        </figure>

        <div className="mt-6">
          <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_5.25rem] items-end gap-x-2 border-b-2 border-ink/80 pb-2 t-small text-ink-3">
            <span>{t('For each square foot', 'हर वर्ग फुट पर')}</span>
            <span className="text-right">{t('This quarter', 'इस तिमाही')}</span>
            <span className="text-right">{t('Change', 'बदलाव')}</span>
          </div>
          <ul>
            {d.categories.map((c) => <PartRow key={c.category} name={name(c)} c={c} colour={c.amountPaise ? colour(c) : 'var(--slab-2)'} />)}
          </ul>
          <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_5.25rem] items-baseline gap-x-2 border-t-2 border-ink/80 py-3 font-[700]">
            <span>{t('In all', 'कुल')}</span>
            <span className="text-right t-num">{perFoot(d.perSqftPaise)}</span>
            <span className="text-right t-label text-ink-2 t-num">{d.changePct === null ? '' : `${d.changePct > 0 ? '+' : ''}${d.changePct}%`}</span>
          </div>
        </div>
      </div>

      <div className="mt-9 space-y-8 min-[900px]:mt-1">
        {homes.map((h) => (
          <section key={h.unitId}>
            <p className="flex items-center gap-2.5 font-[640]"><Plate label={h.label} size="s" />{t('Your share of it', 'इसमें आपका हिस्सा')}</p>
            <p className="mt-2 text-[2.5rem] t-figure t-num">{rupees(roundRupee(d.perSqftPaise * h.areaSqft))}</p>
            <p className="mt-2 t-label text-ink-2">{t(`${count(h.areaSqft)} sq ft at ${perFoot(d.perSqftPaise)}, for ${text(d.quarter.label)}`, `${count(h.areaSqft)} वर्ग फुट, ${perFoot(d.perSqftPaise)} की दर से, ${text(d.quarter.label)}`)}</p>
          </section>
        ))}
        <section>
          <h3 className="t-heading">
            {over >= 0
              ? t(`${rupeesShort(over)} more came in than went out`, `खर्च से ${rupeesShort(over)} ज़्यादा जमा हुए`)
              : t(`${rupeesShort(-over)} more went out than came in`, `जमा से ${rupeesShort(-over)} ज़्यादा खर्च हुए`)}
          </h3>
          <div className="mt-4">
            <Bars
              data={[
                { key: 'in', label: t('Collected from flats', 'फ्लैटों से मिला'), value: d.collectedPaise, text: rupees(roundRupee(d.collectedPaise)), tone: 'go' },
                { key: 'out', label: t('Spent', 'खर्च हुआ'), value: d.spentPaise, text: rupees(roundRupee(d.spentPaise)) },
              ]}
            />
          </div>
          <p className="mt-4 t-small text-ink-3">
            {t(
              `${count(d.flats)} flats, ${count(d.areaSqft)} sq ft in all. ${d.quarter.running ? `Compared with the same days of ${d.last.label}.` : `Compared with ${d.last.label}.`}${stillOpen(d) ? ' The last bills are still being entered, so this can grow.' : ''}`,
              `${count(d.flats)} फ्लैट, कुल ${count(d.areaSqft)} वर्ग फुट। ${d.quarter.running ? `${text(d.last.label)} के उतने ही दिनों से तुलना।` : `${text(d.last.label)} से तुलना।`}${stillOpen(d) ? ' आखिरी बिल अभी दर्ज हो रहे हैं, इसलिए यह बढ़ सकता है।' : ''}`,
            )}
          </p>
        </section>
      </div>
    </div>
  )
}

function PartRow({ name, c, colour }: { name: string; c: Part; colour: string }) {
  const { t } = useWords()
  const change = Math.round(c.perSqftPaise - c.lastPerSqftPaise)
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_5.5rem_5.25rem] items-center gap-x-2 border-b border-line py-2.5">
      <span className="flex min-w-0 items-center gap-3">
        <span className="size-3.5 shrink-0 rounded-[4px]" style={{ background: colour }} aria-hidden />
        <span className="min-w-0 font-[600] leading-snug [overflow-wrap:anywhere]">{name}</span>
      </span>
      <span className="text-right font-[620] t-num">{perFoot(c.perSqftPaise)}</span>
      <span className={cx('flex items-center justify-end gap-1 t-label t-num', change === 0 ? 'text-ink-3' : 'text-ink')}>
        {change === 0 ? (
          t('Same', 'वही')
        ) : (
          <>
            {change > 0 ? <ArrowUp size={13} weight="bold" aria-label={t('up', 'बढ़ा')} /> : <ArrowDown size={13} weight="bold" aria-label={t('down', 'घटा')} />}
            {perFoot(change)}
          </>
        )}
      </span>
    </li>
  )
}
