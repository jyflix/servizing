import { SealCheck, Scales } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { count, rupees } from '@shared/money'
import { fmtDate, fmtMonth, istDay } from '@shared/time'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi } from '@/lib/api'
import { Button } from '@/ui/Button'
import { ChartCard, Lines, Meter } from '@/ui/charts'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Section } from '@/ui/Surface'
import { ChangeRate } from './ChangeRate'
import { FirstRate } from './FirstRate'
import { monthlyFor, newestRate, rateLine, riseOver, type RatesData } from './rates'

const perFoot = (p: number) => rupees(p, { always2: true })
/** The axis may fall between two paise. No rate can, so such a line goes without a number. */
const onAxis = (p: number) => (Number.isInteger(Math.round(p * 10) / 10) ? perFoot(Math.round(p)) : '')

/** What every bill is worked out from, and how it came to be that. */
export function Rates() {
  const api = useApi()
  const q = useQuery(api.billing.rates.queryOptions())
  return (
    <Page title="Rates" wide={72} actions={<TopActions />}>
      <Await query={q} skeleton={<div className="grid gap-10 min-[900px]:grid-cols-2"><Skeleton className="h-80" /><Skeleton className="h-80" /></div>}>
        {(r) => <Sheet r={r} />}
      </Await>
    </Page>
  )
}

function Sheet({ r }: { r: RatesData }) {
  const me = useMe()
  const api = useApi()
  const [open, setOpen] = useState(false)
  const flats = useQuery(api.people.flats.queryOptions(undefined, { enabled: me.can('people.view'), staleTime: 5 * 60_000 }))
  const line = rateLine(r)
  const today = istDay()
  // The history has the newest first, and what is agreed for later stands before what is in force.
  const last = r.history.find((c) => c.effectiveOn <= today)
  const ahead = r.history.filter((c) => c.effectiveOn > today).toReversed()
  const rise = riseOver(r, newestRate(r), ahead.at(-1)?.effectiveOn ?? today)
  const common = [...(flats.data ?? [])].filter((f) => f.areaSqft).reduce((m, f) => m.set(f.areaSqft, (m.get(f.areaSqft) ?? 0) + 1), new Map<number, number>())
  const area = [...common].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
  return (
    <div className="grid items-start gap-x-14 gap-y-9 min-[900px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-9">
        <section>
          <p className="font-[620]">Upkeep, for each square foot every month</p>
          <p className="mt-2 text-[clamp(4rem,19vw,6.5rem)] font-[790] leading-[0.95] tracking-[-0.03em] t-num">{perFoot(r.perSqftPaise)}</p>
          <p className="mt-3 text-ink-2">{r.first ? 'No bill has gone out yet. The first ones go out at this rate.' : last ? `Since ${fmtDate(last.effectiveOn, { year: true })}, when it was ${perFoot(last.beforePaisePerSqft)}.` : 'It has not changed since the society began.'}</p>
          {ahead.map((c) => <p key={c.id} className="mt-3 w-fit rounded-control bg-enamel-soft px-4 py-3 font-[620] text-enamel-text">Agreed: {perFoot(c.afterPaisePerSqft)} from the {fmtMonth(c.effectiveOn.slice(0, 7))} bill.</p>)}
          {me.can('bill.manage') && <Button size="l" icon={Scales} className="mt-6" onClick={() => setOpen(true)}>{r.first ? 'Set the rate' : 'Change the rate'}</Button>}
        </section>
        {r.history.length > 0 && <ChartCard title="How it has changed" sub="The rate on the first day of each month" table={{ head: ['Month', 'Rate'], rows: line.months.map((m, i) => [fmtMonth(m, false), perFoot(line.values[i]!)]).toReversed() }}>
          <Lines height={210} min0={false} labels={line.months.map((m) => fmtMonth(m, false).replace(/ 20/, ' '))} fullLabels={line.months.map((m) => fmtMonth(m))} lines={[{ name: 'a square foot', values: line.values }]} format={onAxis} />
        </ChartCard>}
        {!r.first && <Section title="Every change">
          {r.history.length ? (
            <ol className="px-1">
              {r.history.map((c) => (
                <li key={c.id} className="border-t border-line py-4 first:border-t-0 first:pt-1">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="font-[660]">{fmtDate(c.effectiveOn, { year: true })}</span><span className="t-num"><span className="text-ink-3">{perFoot(c.beforePaisePerSqft)} to </span><b className="font-[700]">{perFoot(c.afterPaisePerSqft)}</b><span className="ml-2 t-label text-ink-2">{c.risePct > 0 ? '+' : ''}{c.risePct}%</span></span></p>
                  <p className="mt-1.5 text-ink-2 [overflow-wrap:anywhere]">{c.reason}</p>
                  {c.consentNote && <p className="mt-2 flex items-start gap-2 t-label"><SealCheck size={18} weight="fill" className="shrink-0 text-go-text" aria-hidden /><span className="[overflow-wrap:anywhere]">The committee agreed: {c.consentNote}</span></p>}
                  {c.by && <p className="mt-1.5 t-small text-ink-3">Entered by {c.by}, {fmtDate(c.createdAt, { year: true })}</p>}
                </li>
              ))}
            </ol>
          ) : (
            <Empty compact icon={Scales} title="No change yet">The first one is written here, with its reason.</Empty>
          )}
        </Section>}
      </div>

      <aside className="min-w-0 space-y-9">
        {!r.first && <section className="rounded-card bg-slab/70 p-5">
          <h2 className="t-heading">How far it can go up</h2>
          <p className="mt-2 leading-snug text-ink-2">Up to <b className="font-[700] text-ink">{perFoot(Math.floor((rise.yearAgo * (100 + r.capPct)) / 100))}</b> the office can decide: that is {r.capPct}% above the {perFoot(rise.yearAgo)} charged a year ago. Above it, the committee has to agree first, and when and how they agreed is written down here for everyone.</p>
          <Meter value={Math.max(0, rise.pct)} max={r.capPct} tone={rise.pct > r.capPct ? 'bay' : 'go'} label="Rise in the last year" className="mt-4" />
          <p className="mt-2 t-small text-ink-2">{rise.pct > r.capPct ? `Up ${rise.pct}% on a year earlier, past the ${r.capPct}%. The committee agreed to it.` : rise.pct > 0 ? `Up ${rise.pct}% on a year earlier, of the ${r.capPct}% allowed` : 'Not raised in the last year'}</p>
        </section>}
        <Section title="What a bill is made of">
          <ul className="px-1">
            <Head k="Upkeep" v={`${perFoot(r.perSqftPaise)} a sq ft`} />
            {r.servicePct > 0 && <Head k="Management fee" v={`${r.servicePct}% of upkeep`} />}
            {r.capitalPaisePerSqft > 0 && <Head k="Repairs reserve" v={`${perFoot(r.capitalPaisePerSqft)} a sq ft`} />}
            {r.commonPowerPaise > 0 && <Head k="Shared electricity and diesel" v={`${rupees(r.commonPowerPaise)} a flat`} />}
            {r.waterPaise > 0 && <Head k="Water" v={`${rupees(r.waterPaise)} a flat`} />}
            <Head k="GST" v={{ always: `${r.gstPct}% on everything`, above_7500: `${r.gstPct}% above ₹7,500 a month`, none: 'Not charged' }[r.gst]} />
            <Head k="Paid late" v={`${r.lateMonthlyPct}% a month, by the day`} />
            <Head k="Sent, and paid by" v={`Day ${r.issueDay}, then ${r.dueDays} days`} />
          </ul>
          {area > 0 && <p className="mt-4 px-1 text-ink-2">A flat of {count(area)} sq ft pays <b className="font-[700] text-ink t-num">{rupees(monthlyFor(r, area, r.perSqftPaise))}</b> a month.</p>}
        </Section>
      </aside>
      <FirstRate open={open && r.first} onClose={() => setOpen(false)} rates={r} flats={flats.data ?? []} />
      <ChangeRate open={open && !r.first} onClose={() => setOpen(false)} rates={r} flats={flats.data ?? []} />
    </div>
  )
}
const Head = ({ k, v }: { k: ReactNode; v: ReactNode }) => <li className="flex items-baseline justify-between gap-4 border-b border-line py-2.5"><span className="text-ink-2">{k}</span><span className="text-right font-[640]">{v}</span></li>
