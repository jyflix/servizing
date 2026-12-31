import { CaretLeft, CaretRight, DownloadSimple } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState, type ReactNode } from 'react'
import { percent } from '@shared/money'
import { READING_KINDS } from '@shared/upkeep'
import { useMe, useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { download } from '@/lib/download'
import { useWide } from '@/lib/hooks'
import { useParam } from '@/lib/nav'
import { IconButton } from '@/ui/Button'
import { Await, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Segmented } from '@/ui/Segmented'
import { BandChart } from './BandChart'
import { EnterReadings, inUse, meterIcon, useMeter, type Book } from './EnterReadings'
import { HeadAction } from './HeadAction'
import { AS_BARS, byDay, figure, perHour, usualOf, worthAsking } from './readings'
import { useUpkeepWords, withUnit, type Reading } from './words'

/** The book of the plant room: today's figures first, then thirty days of each against what is usual here. */
export function LogBook() {
  const api = useApi()
  const { t } = useUpkeepWords()
  const { code } = useSociety()
  const q = useQuery(api.assets.readings.queryOptions())
  const save = (book: Book) => {
    const kinds = inUse(book)
    const rows = book.days.map((d) => [d, ...kinds.map((k) => k.points.find((p) => p.day === d)?.value ?? '')].join(','))
    download(`${code}-plant-log-${book.days.at(-1)}.csv`, [['Day', ...kinds.map((k) => `${READING_KINDS[k.kind].en} (${k.unit})`)].join(','), ...rows].join('\n'))
  }
  return (
    <Page wide title={t('Plant log', 'प्लांट लॉग')} actions={<>{q.data?.kinds.some((k) => k.points.length) && <HeadAction quiet icon={DownloadSimple} label={t('Save the month', 'महीना सेव करें')} onClick={() => save(q.data)} />}<TopActions /></>}>
      <Await query={q} skeleton={<div className="space-y-6"><Skeleton className="h-10 w-96 max-w-full" /><Skeleton className="h-32 rounded-card" /><div className="grid gap-4 min-[900px]:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-52 rounded-card" />)}</div></div>}>
        {(book) => <Open book={book} />}
      </Await>
    </Page>
  )
}

function Open({ book }: { book: Book }) {
  const { t, date } = useUpkeepWords()
  const me = useMe()
  const wide = useWide()
  const { days } = book
  const today = days.at(-1)!
  const [at, setAt] = useState<number | null>(null)
  const [day, setDay] = useState(today)
  const [view, setView] = useParam('as')
  const writes = me.can('asset.manage') || me.can('upkeep.work')
  const kinds = inUse(book)
  const empty = !book.kinds.some((k) => k.points.length)
  const i = days.indexOf(day)
  const step = (by: number) => setDay(days[Math.min(days.length - 1, Math.max(0, i + by))]!)
  return (
    <>
      <Headline book={book} />
      {writes && (
        <section>
          <div className="mb-2 flex items-center gap-1">
            <h2 className="min-w-0 flex-1 px-1 t-heading" aria-live="polite">{day === today ? t('Today', 'आज') : date(day)}{day === today && <span className="ml-2 font-[500] text-ink-3">{date(day)}</span>}</h2>
            <IconButton icon={CaretLeft} label={t('The day before', 'पिछला दिन')} disabled={i <= 0} onClick={() => step(-1)} />
            <IconButton icon={CaretRight} label={t('The day after', 'अगला दिन')} disabled={i >= days.length - 1} onClick={() => step(1)} />
          </div>
          <EnterReadings book={book} day={day} tall={!wide} />
        </section>
      )}
      {!empty && (
        <>
          <div className="flex items-center justify-between gap-3">
            <h2 className="shrink-0 px-1 t-heading">{t('Thirty days', 'तीस दिन')}</h2>
            <Segmented className="min-w-0 max-w-52 flex-1" label={t('Show as', 'कैसे दिखाएं')} value={view === 'book' ? 'book' : 'charts'} onChange={(v) => setView(v === 'book' ? v : null)} options={[{ value: 'charts', label: t('Charts', 'चार्ट') }, { value: 'book', label: t('Figures', 'आंकड़े') }]} />
          </div>
          {view === 'book' ? <Figures book={book} kinds={kinds} onDay={writes ? (d) => { setDay(d); window.scrollTo({ top: 0, behavior: 'smooth' }) } : undefined} /> : <Charts book={book} kinds={kinds} at={at} onAt={setAt} />}
        </>
      )}
    </>
  )
}

/** What stands out today, or that nothing does. */
function Headline({ book }: { book: Book }) {
  const { t, date } = useUpkeepWords()
  const meter = useMeter()
  const kinds = inUse(book)
  const missing = kinds.filter((k) => !k.loggedToday)
  const odd = kinds.filter((k) => k.loggedToday && k.latest && worthAsking(k.kind, k.latest.value, usualOf(k)) !== 'usual')
  const blank = !book.kinds.some((k) => k.points.length)
  const [only] = odd
  const say = blank
    ? t('The book is empty', 'लॉग अभी खाली है')
    : missing.length === kinds.length ? t('Nothing is written down for today', 'आज कुछ नहीं लिखा गया')
    : missing.length ? t(`${missing.length} ${missing.length === 1 ? 'figure is' : 'figures are'} missing today`, `आज के ${missing.length} आंकड़े बाकी हैं`)
    : odd.length === 1 ? `${meter.name(only!.kind)}: ${meter.off(only!.kind, worthAsking(only!.kind, only!.latest!.value, usualOf(only!)))}`
    : odd.length ? t(`${odd.length} figures are unusual today`, `आज ${odd.length} आंकड़े आम से अलग हैं`)
    : t('A usual day', 'आम दिन जैसा')
  // Litres that the hours do not explain are asked about for two weeks, whatever else the day was like.
  const line = (kind: Reading['kind']) => byDay(book.kinds.find((k) => k.kind === kind) ?? { points: [] }, book.days)
  const leak = perHour(line('diesel_l'), line('dg_hours')).odd.findLast((i) => i >= book.days.length - 14)
  const more = blank ? t('Write down today’s meters. After a week or so it shows what is usual here.', 'आज के मीटर लिखें। करीब एक हफ़्ते बाद आम स्तर दिखने लगेगा।')
    : missing.length ? missing.length < 4 ? missing.map((k) => meter.name(k.kind)).join(', ') : ''
    : odd.length ? odd.map((k) => `${meter.name(k.kind)} ${figure(k.latest!.value)} ${meter.unit(k.kind)}`).join(', ')
    : t('Every meter is within what is usual here', 'हर मीटर आम स्तर के अंदर है')
  return (
    <div>
      <h2 className="t-display text-[clamp(1.75rem,1.2rem+2vw,2.5rem)]">{say}</h2>
      {more && <p className="mt-2 text-lg text-ink-2">{more}</p>}
      {leak !== undefined && <p className="mt-1.5 text-lg font-[620] text-stop-text">{t(`More diesel went on ${date(book.days[leak]!)} than the generator’s hours explain`, `${date(book.days[leak]!)} को जनरेटर जितना चला, उससे ज़्यादा डीज़ल गया`)}</p>}
    </div>
  )
}

/** All meters over the same days, read together: a finger on one of them shows that day on every one. */
function Charts({ book, kinds, at, onAt }: { book: Book; kinds: Reading[]; at: number | null; onAt: (i: number | null) => void }) {
  const wide = useWide()
  const { t } = useUpkeepWords()
  const lines = useMemo(() => new Map(book.kinds.map((k) => [k.kind, byDay(k, book.days)])), [book])
  const fuel = useMemo(() => perHour(lines.get('diesel_l') ?? [], lines.get('dg_hours') ?? []), [lines])
  const shown = kinds.filter((k) => k.points.length)
  return (
    <div className={cx('grid gap-4', wide && (shown.length > 3 ? 'grid-cols-2 min-[1250px]:grid-cols-4' : 'grid-cols-2 min-[1250px]:grid-cols-3'))} onPointerLeave={() => onAt(null)}>
      {shown.map((k) => <OneMeter key={k.kind} reading={k} values={lines.get(k.kind)!} days={book.days} at={at} onAt={onAt} note={k.kind === 'diesel_l' ? <Fuel fuel={fuel} at={at} days={book.days} /> : k.kind === 'solar_kwh' ? <Sun solar={k} grid={book.kinds.find((x) => x.kind === 'grid_kwh')} /> : READING_KINDS[k.kind].normal ? <Right reading={k} /> : null} />)}
      {shown.some((k) => usualOf(k)) && (
        <p className="flex items-start gap-3 self-center px-2 text-ink-2 t-label">
          <span className="mt-0.5 h-5 w-8 shrink-0 rounded-[4px] bg-go-soft shadow-[inset_0_0_0_1px_var(--line)]" aria-hidden />
          <span>
            {t('Green is what is usual here, worked out from these thirty days.', 'हरा हिस्सा यहां का आम स्तर है, इन्हीं तीस दिनों से निकाला गया।')}{' '}
            {shown.some((k) => READING_KINDS[k.kind].normal) && `${t('For the tanks and the chlorine it is what it should be anywhere.', 'टंकी और क्लोरीन में हरा वह है जो हर जगह होना चाहिए।')} `}
            {t('Point at a day to read it on every meter.', 'किसी दिन पर उंगली रखें, हर मीटर पर वही दिन दिखेगा।')}
          </span>
        </p>
      )}
    </div>
  )
}

function OneMeter({ reading: r, values, days, at, onAt, note }: { reading: Reading; values: (number | null)[]; days: string[]; at: number | null; onAt: (i: number | null) => void; note: ReactNode }) {
  const { t, date } = useUpkeepWords()
  const meter = useMeter()
  const band = usualOf(r)
  const i = at ?? values.findLastIndex((v) => v !== null)
  const v = values[i] ?? null
  const side = v === null ? 'usual' : worthAsking(r.kind, v, band)
  const off = side !== 'usual'
  const I = meterIcon[r.kind]
  const total = r.points.reduce((n, p) => n + p.value, 0)
  const said = r.points.find((p) => p.day === days[i])?.note
  return (
    <section className="card flex min-w-0 flex-col p-4 pb-3">
      <header className="flex items-start justify-between gap-3">
        <h3 className="flex min-w-0 items-center gap-2 font-[660] leading-tight"><I size={21} weight="duotone" className="shrink-0 text-ink-3" aria-hidden />{meter.name(r.kind)}</h3>
        <p className="shrink-0 text-right leading-tight">
          <span className={cx('text-xl t-figure', off && 'text-bay-text')}>{v === null ? t('none', 'नहीं') : figure(v)}</span>
          <span className="ml-1 text-ink-2 t-small">{meter.unit(r.kind)}</span>
          <span className={cx('mt-1 block t-small', off ? 'font-[640] text-bay-text' : 'text-ink-3')}>{i === days.length - 1 ? t('today', 'आज') : date(days[i]!)}{off && `, ${side === 'high' ? t('high', 'ज़्यादा') : t('low', 'कम')}`}</span>
        </p>
      </header>
      <div className="mt-2.5">
        <BandChart values={values} band={band} bars={AS_BARS.has(r.kind)} at={at} onAt={onAt} height={116} format={figure} odd="bay" highIsFine={r.kind === 'solar_kwh'} label={`${meter.name(r.kind)}${band ? `, ${t('usually', 'आम तौर पर')} ${figure(band.from!)} ${t('to', 'से')} ${figure(band.to!)}` : ''}`} say={(k) => `${date(days[k]!)}: ${values[k] === null || values[k] === undefined ? t('nothing written', 'कुछ नहीं लिखा') : `${figure(values[k])} ${meter.unit(r.kind)}`}`} ends={[date(days[0]!), t('Today', 'आज')]} />
      </div>
      <p className="mt-1.5 border-t border-line pt-2 text-ink-2 t-small">{said ? <span className="text-ink">{said}</span> : note ?? t(`${figure(total)} ${meter.unit(r.kind)} in thirty days`, `तीस दिन में ${figure(total)} ${meter.unit(r.kind)}`)}</p>
    </section>
  )
}

/** The one line in this book that catches a theft: litres against hours. */
function Fuel({ fuel: f, at, days }: { fuel: ReturnType<typeof perHour>; at: number | null; days: string[] }) {
  const { t, date } = useUpkeepWords()
  if (f.usual === null) return null
  const i = at ?? f.odd.at(-1)
  if (i !== undefined && f.odd.includes(i)) {
    const on = f.on[i]
    return <span className="font-[640] text-stop-text">{on ? t(`${Math.round(on)} litres an hour on ${date(days[i]!)}, usually ${f.usual}`, `${date(days[i]!)} को घंटे के ${Math.round(on)} लीटर, आम तौर पर ${f.usual}`) : t(`Diesel went out on ${date(days[i]!)}, but the generator did not run`, `${date(days[i]!)} को डीज़ल निकला, पर जनरेटर नहीं चला`)}</span>
  }
  return <>{t(`${f.usual} litres for every hour the generator ran`, `जनरेटर के हर घंटे पर ${f.usual} लीटर`)}</>
}
/** Days of water in a tank do not add up to anything. What counts is whether it was as it should be. */
function Right({ reading: r }: { reading: Reading }) {
  const { t } = useUpkeepWords()
  const meter = useMeter()
  const { from, to } = READING_KINDS[r.kind].normal!
  const off = r.points.filter((p) => worthAsking(r.kind, p.value, { from, to }) !== 'usual').length
  const range = `${figure(from)} ${t('to', 'से')} ${withUnit(to, meter.unit(r.kind))}`
  return <>{off ? t(`It should be ${range}. It was not on ${off} ${off === 1 ? 'day' : 'days'}.`, `होना चाहिए ${range}। ${off} दिन ऐसा नहीं था।`) : t(`${range} on every day, as it should be`, `हर दिन ${range} के बीच, ठीक है`)}</>
}
function Sun({ solar, grid }: { solar: Reading; grid?: Reading }) {
  const { t } = useUpkeepWords()
  if (!grid?.points.length) return null
  const share = percent(solar.total, solar.total + grid.total)
  return <>{t(`The sun gave ${share} of the power in thirty days`, `तीस दिन में ${share} बिजली सूरज से मिली`)}</>
}

/** The same thirty days as the ruled page of the book, for whoever wants the figures. */
function Figures({ book, kinds, onDay }: { book: Book; kinds: Reading[]; onDay?: (day: string) => void }) {
  const { t, date } = useUpkeepWords()
  const meter = useMeter()
  const bands = kinds.map((k) => usualOf(k))
  const lines = kinds.map((k) => byDay(k, book.days))
  return (
    <div className="card overflow-x-auto">
      <table className="w-full border-collapse text-[0.9375rem]">
        <thead>
          <tr>
            <th className="sticky left-0 z-[1] whitespace-nowrap bg-card px-4 py-3 text-left font-[600] text-ink-3 t-small">{t('Day', 'दिन')}</th>
            {kinds.map((k) => <th key={k.kind} className="px-4 py-3 text-right align-bottom font-[600] text-ink-3 t-small">{meter.name(k.kind)}<span className="block font-[450]">{meter.unit(k.kind)}</span></th>)}
          </tr>
        </thead>
        <tbody>
          {book.days.toReversed().map((d) => {
            const i = book.days.indexOf(d)
            return (
              <tr key={d} className="border-t border-line hover:bg-slab/40">
                <th scope="row" className="sticky left-0 z-[1] whitespace-nowrap bg-card px-4 py-0 text-left font-[600]">{onDay ? <button type="button" onClick={() => onDay(d)} className="min-h-11 underline decoration-slab-2 underline-offset-4 hover:decoration-enamel-text">{date(d)}</button> : <span className="inline-block py-2.5">{date(d)}</span>}</th>
                {kinds.map((k, n) => {
                  const v = lines[n]![i] ?? null
                  const off = v !== null && worthAsking(k.kind, v, bands[n]!) !== 'usual'
                  return <td key={k.kind} className={cx('px-4 text-right t-num', off && 'bg-bay-soft font-[720] text-bay-text')}>{v === null ? <span className="text-ink-3" aria-label={t('nothing written', 'कुछ नहीं लिखा')}>–</span> : figure(v)}</td>
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

