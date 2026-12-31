import { ArrowDown, ArrowUp, CaretLeft, CaretRight, ChartPieSlice } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { count, roundRupee, rupees } from '@shared/money'
import { daysBetween, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi, type Out } from '@/lib/api'
import { dayNight } from '@/lib/dayNight'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { fade } from '@/motion/tokens'
import { IconButton } from '@/ui/Button'
import { Bars, series, Split } from '@/ui/charts'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { categoryHi, spoken, useDates } from './words'

type Spending = Out['expenses']['whereItGoes']
type Part = Spending['categories'][number]
const NAMED = 5
const OLDEST = 7
/** What the small ones share. Dark enough for white figures by day and by night. */
const REST = dayNight('var(--ink-3)', 'color-mix(in oklab, var(--ink-3) 72%, var(--card))')
/** Salaries and most bills are entered at the end of a month. A quarter younger than this says nothing yet. */
const YOUNG = 20

/** Where every hundred rupees went this quarter, against the one before. For everybody who pays in. */
export function WhereItGoes() {
  const { t } = useWords()
  const { text } = useDates()
  const base = useBase()
  const api = useApi()
  const [at, setAt] = useParam('back')
  // A quarter that has hardly begun makes a poor picture, so then the page opens on the one before.
  const now = useQuery(api.expenses.whereItGoes.queryOptions({ back: 0 }))
  const young = now.data?.quarter.running && (!now.data.categories.length || daysBetween(now.data.quarter.from, now.data.quarter.to) < YOUNG)
  const back = at === null ? (young ? 1 : 0) : Math.min(OLDEST, Math.max(0, Number(at) || 0))
  const other = useQuery(api.expenses.whereItGoes.queryOptions({ back }, { enabled: back > 0 }))
  const q = back ? other : now
  const move = (n: number) => setAt(n || young ? String(n) : null)
  // Nothing before the first quarter on record.
  const first = Boolean(q.data && !q.data.quarter.running && !q.data.lastSpentPaise)
  return (
    <Page title={t('Where the money goes', 'पैसा कहां जाता है')} back={`${base}/bills`} wide className="!max-w-6xl">
      <div className="flex items-center gap-1">
        <IconButton icon={CaretLeft} label={t('Three months earlier', 'तीन महीने पहले')} tone="slab" size={40} disabled={back >= OLDEST || first} onClick={() => move(back + 1)} />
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
        empty={
          back ? (
            <Empty icon={ChartPieSlice} title={t('Nothing on record for these months', 'इन महीनों का कोई हिसाब नहीं')}>{t('The society began keeping its accounts here later. Go forward with the arrow.', 'यहां हिसाब इसके बाद से रखा गया है। आगे के तीर से देखें।')}</Empty>
          ) : (
            <Empty icon={ChartPieSlice} title={t('No spending entered yet', 'अभी कोई खर्च दर्ज नहीं')}>{t('It shows here as soon as the office records and approves it.', 'ऑफिस के दर्ज और मंज़ूर करते ही यहां दिखेगा।')}</Empty>
          )
        }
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
  const colour = (c: Part) => series[named.indexOf(c)] ?? REST
  const parts = [...named.map((c) => ({ label: name(c), value: c.amountPaise, color: colour(c), share: c.sharePct })), ...(rest.length ? [{ label: t('Everything else', 'बाकी सब'), value: rest.reduce((n, c) => n + c.amountPaise, 0), color: REST, share: rest.reduce((n, c) => n + c.sharePct, 0) }] : [])]
  const homes = me.homes.filter((h) => h.status === 'active' && h.areaSqft > 0)
  const shareOf = (areaSqft: number) => roundRupee(d.perSqftPaise * areaSqft)
  const over = d.collectedPaise - d.spentPaise
  // With nothing on record before it, every sum would count as a rise.
  const compared = d.lastSpentPaise > 0
  const against = !compared ? t('There is nothing earlier on record to compare with.', 'इससे पहले का कोई हिसाब दर्ज नहीं है।') : d.quarter.running ? t(`Compared with the same days of ${d.last.label}.`, `${text(d.last.label)} के उतने ही दिनों से तुलना।`) : t(`Compared with ${d.last.label}.`, `${text(d.last.label)} से तुलना।`)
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
              {parts.map((p, i) => (
                // The figure comes once its block has arrived under it.
                <motion.span key={p.label} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...fade, delay: 0.16 + i * 0.05 }} className="flex min-w-1 flex-col items-center justify-center overflow-hidden text-white" style={{ flexGrow: p.value, flexBasis: 0 }}>
                  <IfItFits className="h-[1.1875rem] text-[1.1875rem] font-[760] leading-none [font-stretch:92%] t-num min-[480px]:h-[1.375rem] min-[480px]:text-[1.375rem]">₹{Math.round(p.share)}</IfItFits>
                  <span className="mt-1.5 hidden w-full min-[1100px]:block"><IfItFits className="h-[1.2em] t-small">{p.label}</IfItFits></span>
                </motion.span>
              ))}
            </div>
          </div>
        </figure>

        <div className="mt-6">
          <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_5.25rem] items-end gap-x-2 border-b-2 border-ink/80 pb-2 t-small text-ink-3">
            <span>{t('For each square foot', 'हर वर्ग फुट पर')}</span>
            <span className="text-right">{t('Spent', 'खर्च')}</span>
            <span className="text-right">{compared && t('Change', 'बदलाव')}</span>
          </div>
          <ul>
            {d.categories.map((c) => <PartRow key={c.category} name={name(c)} c={c} compared={compared} colour={c.amountPaise ? colour(c) : 'var(--slab-2)'} />)}
          </ul>
          <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_5.25rem] items-baseline gap-x-2 border-t-2 border-ink/80 py-3 font-[700]">
            <span>{t('In all', 'कुल')}</span>
            <span className="text-right t-num">{perFoot(d.perSqftPaise)}</span>
            <span className="text-right t-label text-ink-2 t-num">{d.changePct === null ? '' : `${d.changePct > 0 ? '+' : ''}${d.changePct}%`}</span>
          </div>
        </div>
      </div>

      <div className="mt-9 space-y-8 min-[900px]:mt-1">
        {homes.length > 0 && (
          <section>
            <p className="flex items-center gap-2.5 font-[640]">{homes.length === 1 && <Plate label={homes[0]!.label} size="s" />}{t('Your share of it', 'इसमें आपका हिस्सा')}</p>
            <p className="mt-2 text-[2.5rem] t-figure t-num">{rupees(homes.reduce((n, h) => n + shareOf(h.areaSqft), 0))}</p>
            {homes.length === 1 ? (
              <p className="mt-2 t-label text-ink-2">{t(`${count(homes[0]!.areaSqft)} sq ft at ${perFoot(d.perSqftPaise)}, for ${text(d.quarter.label)}`, `${count(homes[0]!.areaSqft)} वर्ग फुट, ${perFoot(d.perSqftPaise)} की दर से, ${text(d.quarter.label)}`)}</p>
            ) : (
              <ul className="mt-2">
                {homes.map((h) => (
                  <li key={h.unitId} className="flex items-center gap-3 border-b border-line py-2.5">
                    <Plate label={h.label} size="s" />
                    <span className="min-w-0 flex-1 t-label text-ink-2">{t(`${count(h.areaSqft)} sq ft`, `${count(h.areaSqft)} वर्ग फुट`)}</span>
                    <span className="font-[640] t-num">{rupees(shareOf(h.areaSqft))}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        <section>
          <h3 className="t-heading">
            {over >= 0
              ? t(`${spoken(over, 'en')} more came in than went out`, `खर्च से ${spoken(over, 'hi')} ज़्यादा जमा हुए`)
              : t(`${spoken(-over, 'en')} more went out than came in`, `जमा से ${spoken(-over, 'hi')} ज़्यादा खर्च हुए`)}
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
            {t(`${count(d.flats)} flats, ${count(d.areaSqft)} sq ft in all.`, `${count(d.flats)} फ्लैट, कुल ${count(d.areaSqft)} वर्ग फुट।`)} {against}
            {stillOpen(d) && t(' The last bills are still being entered, so this can grow.', ' आखिरी बिल अभी दर्ज हो रहे हैं, इसलिए यह बढ़ सकता है।')}
          </p>
        </section>
      </div>
    </div>
  )
}

/** Shows its words only where there is room for all of them: half a word in a narrow block says less than none. */
const IfItFits = ({ children, className }: { children: ReactNode; className: string }) => (
  // The empty first piece fills the only line there is. Words too wide to stand beside it fall to a second line, which is cut off.
  <span className={cx('flex w-full flex-wrap justify-center overflow-hidden', className)}>
    <span className="h-full w-0" />
    <span className="whitespace-nowrap px-0.5 leading-[inherit]">{children}</span>
  </span>
)

function PartRow({ name, c, colour, compared }: { name: string; c: Part; colour: string; compared: boolean }) {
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
        {!compared ? null : change === 0 ? (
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
