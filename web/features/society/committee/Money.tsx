import { useQuery } from '@tanstack/react-query'
import { count, rupees, rupeesShort as short, type Paise } from '@shared/money'
import { useBase } from '@/app/base'
import { spoken } from '@/features/money/words'
import { useApi, type Out } from '@/lib/api'
import { useWords, type Lang } from '@/lib/i18n'
import { Bars, ChartCard, Lines, series } from '@/ui/charts'
import { Await, SkeletonRows } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Row, Rows } from '@/ui/Surface'
import { FindingText } from '../Figures'
import { monthWord } from '../period'
import { kindOfSpending } from './words'

type Summary = Out['expenses']['summary']
/** `₹5.4 L` on an axis, `₹5.4 lakh` or `₹5.4 लाख` in a sentence, and never across two lines. */
const oneLine = (sum: string) => sum.replace(' ', '\u00a0')
const onAxis = (paise: Paise) => oneLine(short(paise))
const inWords = (lang: Lang) => (paise: Paise) => oneLine(spoken(paise, lang))

/** What the figures come to, for somebody who does not read tables. */
export function useMoneyFinding(s: Summary | undefined): { say: string; why: string } | null {
  const { t, lang } = useWords()
  const sum = inWords(lang)
  if (!s?.months.length) return null
  const now = s.months[s.months.length - 1]!
  const known = s.months.filter((m) => m.spentPaise || m.collectedPaise)
  if (!known.length) return { say: t('No money has moved yet', 'अभी कोई लेन-देन नहीं हुआ'), why: '' }
  const left = s.collectedPaise - s.spentPaise
  const months = known.length
  return {
    say: left >= 0 ? t(`${sum(left)} more came in than went out`, `खर्च से ${sum(left)} ज़्यादा जमा हुए`) : t(`${sum(-left)} more went out than came in`, `जमा से ${sum(-left)} ज़्यादा खर्च हुए`),
    why: t(
      `Over ${months === 1 ? 'one month' : `${months} months`}, ${sum(s.collectedPaise)} was collected and ${sum(s.spentPaise)} spent. In ${monthWord(now.month, lang, false)} so far, ${sum(now.collectedPaise)} came in and ${sum(now.spentPaise)} went out.`,
      `${months} महीनों में ${sum(s.collectedPaise)} जमा हुए और ${sum(s.spentPaise)} खर्च हुए। ${monthWord(now.month, lang, false)} में अब तक ${sum(now.collectedPaise)} आए और ${sum(now.spentPaise)} गए।`,
    ),
  }
}

/** What came in, what went out, and what is still owed. No flat is named. */
export function Money() {
  const api = useApi()
  const base = useBase()
  const { t, pick, lang } = useWords()
  const q = useQuery(api.expenses.summary.queryOptions({}))
  const dues = useQuery(api.billing.overview.queryOptions())
  const finding = useMoneyFinding(q.data)
  const d = dues.data
  const old = d?.ageing.filter((a) => a.bucket >= 3).reduce((n, a) => n + a.amountPaise, 0) ?? 0
  return (
    <Page wide title={t('Money', 'पैसा')} back={`${base}/committee`} className="!max-w-6xl">
      <Await query={q} skeleton={<SkeletonRows rows={6} />}>
        {(s) => {
          const months = s.months.slice(s.months.findIndex((m) => m.spentPaise || m.collectedPaise))
          const word = (m: string) => monthWord(m, lang, false).slice(0, lang === 'hi' ? undefined : 3)
          return (
            <div className="space-y-7">
              {finding && <FindingText {...finding} />}
              <div className="grid items-start gap-6 min-[900px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <div className="space-y-6">
                  {months.length > 1 && (
                    <ChartCard
                      title={t('Month by month', 'महीने के हिसाब से')}
                      legend={[{ label: t('Collected', 'जमा'), color: series[1] }, { label: t('Spent', 'खर्च'), color: series[3] }]}
                      table={{ head: [t('Month', 'महीना'), t('Collected', 'जमा'), t('Spent', 'खर्च')], rows: months.map((m) => [monthWord(m.month, lang), rupees(m.collectedPaise), rupees(m.spentPaise)]) }}
                    >
                      <Lines
                        running
                        labels={months.map((m) => word(m.month))}
                        fullLabels={months.map((m) => monthWord(m.month, lang))}
                        lines={[{ name: t('collected', 'जमा'), values: months.map((m) => m.collectedPaise), color: series[1] }, { name: t('spent', 'खर्च'), values: months.map((m) => m.spentPaise), color: series[3] }]}
                        format={onAxis}
                      />
                    </ChartCard>
                  )}
                  {d && (
                    <Rows>
                      <Row
                        title={d.flatsOverdue ? t(`${rupees(d.overduePaise)} is overdue from ${count(d.flatsOverdue)} ${d.flatsOverdue === 1 ? 'flat' : 'flats'}`, `${count(d.flatsOverdue)} फ्लैटों के ${rupees(d.overduePaise)} बकाया हैं`) : t('No flat is overdue', 'किसी फ्लैट का बकाया नहीं है')}
                        sub={old ? t(`${rupees(old)} of it for more than sixty days. No flat is named here.`, `इनमें ${rupees(old)} साठ दिन से ज़्यादा पुराने हैं। यहां किसी फ्लैट का नाम नहीं है।`) : d.flatsOverdue ? t('None of it for more than sixty days', 'साठ दिन से पुराना कुछ नहीं') : undefined}
                      />
                      <Row title={t('Every bill the society paid', 'सोसाइटी का हर बिल')} sub={t('Who asked, who approved, and the bill itself', 'किसने मांगा, किसने मंज़ूर किया, और बिल')} to={`${base}/committee/spending`} />
                      <Row title={t('Rupees for each square foot', 'हर वर्ग फुट पर कितने रुपये')} sub={t('This quarter against the last one, as every resident sees it', 'यह तिमाही और पिछली, जैसा हर निवासी देखता है')} to={`${base}/bills/where-it-goes`} />
                    </Rows>
                  )}
                </div>
                {s.categories.length > 0 && (
                  <ChartCard title={t('Where it went', 'कहां खर्च हुआ')} sub={t('Over the same months', 'इन्हीं महीनों में')}>
                    <Bars data={s.categories.map((c) => ({ key: c.category, label: pick(kindOfSpending(c.category)), value: c.totalPaise, text: `${lang === 'hi' ? inWords(lang)(c.totalPaise) : onAxis(c.totalPaise)}, ${Math.round(c.sharePct)}%` }))} />
                  </ChartCard>
                )}
              </div>
            </div>
          )
        }}
      </Await>
    </Page>
  )
}
