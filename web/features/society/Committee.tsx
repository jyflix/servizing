import { CheckCircle } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Navigate, Route, Routes } from 'react-router'
import { rupees } from '@shared/money'
import { useBase } from '@/app/base'
import { useSociety } from '@/app/me'
import { useApi, type Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { Await, SkeletonRows } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Row, Section } from '@/ui/Surface'
import { Complaints } from './committee/Complaints'
import { ExpenseSheet } from './committee/ExpenseSheet'
import { licenceFinding, machineFinding, Machines } from './committee/Machines'
import { Money, useMoneyFinding } from './committee/Money'
import { ExpenseLines, Spending } from './committee/Spending'

/** For residents who sit on the managing committee: they look, and they say yes or no to spending. Nothing else can be changed here. */
export function Committee() {
  const base = useBase()
  return (
    <Routes>
      <Route index element={<Home />} />
      <Route path="spending" element={<Spending />} />
      <Route path="money" element={<Money />} />
      <Route path="complaints" element={<Complaints />} />
      <Route path="machines" element={<Machines />} />
      <Route path="*" element={<Navigate to={`${base}/committee`} replace />} />
    </Routes>
  )
}

function Home() {
  const api = useApi()
  const base = useBase()
  const society = useSociety()
  const { t } = useWords()
  const [id, setId] = useParam('id')
  const waiting = useQuery(api.expenses.list.queryOptions({ status: 'pending' }))
  const asked = waiting.data?.items.find((e) => e.id === id)
  // Decided by somebody else in the meantime, or opened from an older message: it is among all the others then.
  const decided = useQuery(api.expenses.list.queryOptions({}, { enabled: Boolean(id) && Boolean(waiting.data) && !asked }))
  return (
    <Page wide title={t('Committee', 'कमेटी')} sub={society.name} back={`${base}/society`} className="!max-w-6xl">
      <div className="grid items-start gap-7 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <Await query={waiting} skeleton={<SkeletonRows rows={3} />}>
            {(d) =>
              d.items.length ? (
                <Section title={t('Waiting for your yes or no', 'आपकी मंज़ूरी बाकी है')} action={<span className="t-label text-ink-2 t-num">{rupees(d.totals.pending.amountPaise)}</span>}>
                  <ExpenseLines list={d.items} onOpen={setId} />
                  <p className="mt-2.5 px-1 t-small text-ink-2">{t('One yes is enough, from any of you or from the society admin.', 'एक की मंज़ूरी काफ़ी है, आप में से किसी की या सोसाइटी एडमिन की।')}</p>
                </Section>
              ) : (
                <div className="card flex items-center gap-4 p-5">
                  <CheckCircle size={38} weight="duotone" className="shrink-0 text-go-text" aria-hidden />
                  <div>
                    <p className="t-heading">{t('Nothing is waiting for you', 'आपके लिए कुछ बाकी नहीं')}</p>
                    <p className="t-label text-ink-2">{t('When the office asks to spend, it shows here for a yes or no.', 'ऑफ़िस खर्च की मंज़ूरी मांगेगा तो यहां दिखेगा।')}</p>
                  </div>
                </div>
              )
            }
          </Await>
        </div>
        <Section title={t('How the society is doing', 'सोसाइटी का हाल')}>
          <Letter />
        </Section>
      </div>
      <ExpenseSheet id={id} expense={asked ?? decided.data?.items.find((e) => e.id === id) ?? null} onClose={() => setId(null)} />
    </Page>
  )
}

/** Four sentences, each the whole answer to somebody in a hurry and the way to the page behind it. */
function Letter() {
  const api = useApi()
  const base = useBase()
  const w = useWords()
  const { t } = w
  const o = useQuery(api.society.overview.queryOptions())
  const money = useQuery(api.expenses.summary.queryOptions({}))
  const machines = useQuery(api.assets.list.queryOptions({}))
  const licences = useQuery(api.assets.licences.queryOptions())
  const cash = useMoneyFinding(money.data)
  const line = (title: string | undefined, about: string, sub: string | undefined, to: string) => (
    <Row to={`${base}/committee/${to}`} title={<><span className="mb-0.5 block t-small font-[560] text-ink-3">{about}</span><span className="text-[1.0625rem]">{title ?? ' '}</span></>} sub={sub} className="!py-3.5" />
  )
  return (
    <ul className="card ruled overflow-clip">
      {line(cash?.say, t('Money', 'पैसा'), cash?.why, 'money')}
      {line(o.data && complaintsSay(o.data, t), t('Complaints', 'शिकायतें'), o.data && complaintsWhy(o.data, t), 'complaints')}
      {line(machines.data && machineFinding(machines.data.items, w), t('Machines', 'मशीनें'), licences.data && licenceFinding(licences.data.items, w), 'machines')}
      {line(t('Every bill the society paid', 'सोसाइटी का हर बिल'), t('Spending', 'खर्च'), t('Who asked, who approved, and the bill itself', 'किसने मांगा, किसने मंज़ूर किया, और बिल'), 'spending')}
    </ul>
  )
}
type Overview = Out['society']['overview']
type T = (en: string, hi: string) => string
const complaintsSay = ({ complaints: c }: Overview, t: T): string =>
  c.onTimePct === null
    ? t(`${c.open} ${c.open === 1 ? 'complaint is' : 'complaints are'} open`, `${c.open} शिकायतें खुली हैं`)
    : t(`${c.onTimePct}% of repairs were on time in the last 30 days`, `पिछले 30 दिनों में ${c.onTimePct}% काम समय पर हुए`)
const complaintsWhy = ({ complaints: c }: Overview, t: T): string => {
  const was = c.before.onTimePct === null ? '' : t(`It was ${c.before.onTimePct}% the month before. `, `उससे पहले ${c.before.onTimePct}% थे। `)
  return was + (c.late ? t(`${c.late} of ${c.open} open ones ${c.late === 1 ? 'is' : 'are'} late now.`, `${c.open} खुली शिकायतों में ${c.late} में देर हो चुकी है।`) : t(`${c.open} ${c.open === 1 ? 'is' : 'are'} open, none late.`, `${c.open} खुली हैं, किसी में देर नहीं।`))
}
