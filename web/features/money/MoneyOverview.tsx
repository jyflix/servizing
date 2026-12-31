import { CurrencyInr } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { plural, rupees, rupeesShort } from '@shared/money'
import { fmtMonth } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi, type Out } from '@/lib/api'
import { useGo } from '@/lib/nav'
import { Bars, ChartCard, Lines } from '@/ui/charts'
import { Await, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { HeadAction } from './HeadAction'
import { MoneyPicture } from './MoneyPicture'
import { ToDo } from './ToDo'

/** The society's money on one page: how this month stands, and what is waiting for somebody to do. */
export function MoneyOverview() {
  const api = useApi()
  const base = useBase()
  const me = useMe()
  const q = useQuery(api.billing.overview.queryOptions())
  return (
    <Page title="Money" wide actions={<>{me.can('payment.record') && <HeadAction to={`${base}/take-payment`} icon={CurrencyInr} label="Take a payment" />}<TopActions /></>}>
      <Await query={q} skeleton={<Loading />}>
        {(o) => (
          <div className="grid items-start gap-x-12 gap-y-9 pt-1 min-[1000px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <MoneyPicture o={o} />
            <ToDo overview={o} />
            {o.trend.some((m) => m.billedPaise > 0) && <Year o={o} />}
            {o.outstandingPaise > 0 && <Ages o={o} />}
          </div>
        )}
      </Await>
    </Page>
  )
}

type Overview = Out['billing']['overview']

function Year({ o }: { o: Overview }) {
  // Before the first bill there is nothing to compare, and a year of zeros would squash the months that matter.
  const first = o.trend.findIndex((m) => m.billedPaise > 0)
  const months = o.trend.slice(Math.max(0, first))
  const [billed, came] = [months.reduce((n, m) => n + m.billedPaise, 0), months.reduce((n, m) => n + m.collectedPaise, 0)]
  return (
    <ChartCard
      title="Billed and collected, month by month"
      sub={billed ? `${rupeesShort(came)} of ${rupeesShort(billed)} has come in since ${fmtMonth(months[0]!.month)}` : undefined}
      legend={[{ label: 'Billed', color: 'var(--chart-1)' }, { label: 'Collected', color: 'var(--chart-2)' }]}
      table={{ head: ['Month', 'Billed', 'Collected'], rows: months.map((m) => [m.label, rupees(m.billedPaise), rupees(m.collectedPaise)]).toReversed() }}
    >
      <Lines
        height={230}
        running
        labels={months.map((m) => m.label.split(' ')[0]!)}
        fullLabels={months.map((m) => (m.month === o.month ? `${fmtMonth(m.month)}, so far` : fmtMonth(m.month)))}
        lines={[{ name: 'Billed', values: months.map((m) => m.billedPaise) }, { name: 'Collected', values: months.map((m) => m.collectedPaise) }]}
        format={rupeesShort}
      />
    </ChartCard>
  )
}

const tones = ['plain', 'bay', 'bay', 'stop', 'stop'] as const
function Ages({ o }: { o: Overview }) {
  const go = useGo()
  const base = useBase()
  return (
    <ChartCard title="How old the dues are" sub={`${rupees(o.outstandingPaise)} from ${plural(o.flatsOwing, 'flat')}, each bill by its own date`}>
      <Bars data={o.ageing.map((a) => ({ key: a.label, label: a.label, value: a.amountPaise, text: a.amountPaise ? rupees(a.amountPaise) : 'None', tone: tones[a.bucket], onClick: a.amountPaise ? () => go(`${base}/dues?age=${a.bucket}`) : undefined }))} />
    </ChartCard>
  )
}

const Loading = () => (
  <div className="grid gap-x-12 gap-y-9 pt-1 min-[1000px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
    <div className="space-y-5"><Skeleton className="h-20 max-w-lg" /><Skeleton className="h-16" /><Skeleton className="h-14" /></div>
    <Skeleton className="h-72 rounded-card" />
    <Skeleton className="h-80 rounded-card" />
    <Skeleton className="h-80 rounded-card" />
  </div>
)
