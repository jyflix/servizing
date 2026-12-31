import { useQuery } from '@tanstack/react-query'
import type { ExpenseCategory } from '@shared/billing'
import { rupees, rupeesShort } from '@shared/money'
import { fmtMonth } from '@shared/time'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { Bars, ChartCard, Columns } from '@/ui/charts'
import { Await, Skeleton } from '@/ui/Feedback'

/** The year in two pictures: how much each month, and what on. A category filters the list beside it. */
export function SpendPanel({ category, onCategory, month }: { category: string | null; onCategory: (c: ExpenseCategory | null) => void; month: string | undefined }) {
  const api = useApi()
  const q = useQuery(api.expenses.summary.queryOptions({}))
  return (
    <Await query={q} skeleton={<div className="space-y-5"><Skeleton className="h-72 rounded-card" /><Skeleton className="h-96 rounded-card" /></div>}>
      {(s) => {
        // Months before the society was billing hold nothing, so the picture starts where the records do.
        const first = s.months.findIndex((m) => m.spentPaise || m.collectedPaise)
        // A new society: the list beside this says what to do, and an empty chart would add nothing.
        if (first < 0) return null
        const months = s.months.slice(first)
        // With a month chosen the bars answer for that month alone, or they would argue with the list.
        const at = month ? s.months.findIndex((m) => m.month === month) : -1
        const cats = s.categories.map((c) => ({ ...c, paise: at >= 0 ? c.byMonth[at]! : c.totalPaise })).filter((c) => c.paise > 0 || c.category === category).sort((a, b) => b.paise - a.paise)
        const all = cats.reduce((n, c) => n + c.paise, 0)
        return (
          <div className="space-y-5">
            <ChartCard
              title={at >= 0 ? `What it went on in ${fmtMonth(month!).split(' ')[0]}` : 'What it went on'}
              sub={cats.length ? `${rupees(all)} approved or paid. Choose one to see its bills.` : undefined}
            >
              {cats.length ? (
                <Bars data={cats.map((c) => ({ key: c.category, label: <span className={cx(category === c.category && 'font-[740] text-enamel-text')}>{c.label}</span>, value: c.paise, text: rupeesShort(c.paise), onClick: () => onCategory(category === c.category ? null : c.category) }))} />
              ) : (
                <p className="t-label text-ink-2">Nothing approved for this month yet.</p>
              )}
            </ChartCard>
            <ChartCard title="Month by month" sub="Approved and paid" table={{ head: ['Month', 'Spent', 'Collected'], rows: months.map((m) => [m.label, rupees(m.spentPaise), rupees(m.collectedPaise)]) }}>
              <Columns height={170} names={['Spent']} format={rupeesShort} data={months.map((m, i) => ({ label: m.label.split(' ')[0]!, full: fmtMonth(m.month), values: [m.spentPaise], faint: i === months.length - 1 }))} />
            </ChartCard>
          </div>
        )
      }}
    </Await>
  )
}
