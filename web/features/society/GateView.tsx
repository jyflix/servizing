import { useMemo } from 'react'
import { count } from '@shared/money'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useWords } from '@/lib/i18n'
import { Bars, ChartCard, Columns, series, Split } from '@/ui/charts'
import { Row, Rows } from '@/ui/Surface'
import { gateFinding, hour, type GateReport } from './findings'
import { Figures, FindingText, type Figure } from './Figures'
import { buckets, type Period } from './period'

export const kindHi: Record<GateReport['byKind'][number]['kind'], string> = { guest: 'मेहमान', delivery: 'डिलीवरी', cab: 'कैब', service: 'सर्विस', helper: 'घरेलू सहायक' }

export function useGateFigures(d: GateReport, before: GateReport | undefined): Figure[] {
  const { t } = useWords()
  const pct = (x: GateReport) => (x.answers.answeredPct === null ? t('none', 'कोई नहीं') : `${x.answers.answeredPct}%`)
  return [
    { value: count(d.entries), label: t('came in', 'अंदर आए'), was: before && count(before.entries) },
    { value: pct(d), label: t(`of ${count(d.answers.asked)} calls answered by the flat`, `${count(d.answers.asked)} घंटियों का जवाब फ्लैट ने दिया`), was: before && pct(before) },
    { value: count(d.answers.overrides), label: t('let in without an answer', 'बिना जवाब के आने दिए'), was: before && count(before.answers.overrides), bad: d.answers.overrides > 0 && d.answers.overrides >= d.answers.asked * 0.05 },
    { value: count(d.answers.turnedAway), label: t('turned away', 'वापस भेजे गए'), was: before && count(before.answers.turnedAway) },
  ]
}

/** What happened each time a guard rang a flat. */
export function useAnswerParts(d: GateReport) {
  const { t } = useWords()
  const a = d.answers
  return [
    { label: t('Answered in the app', 'ऐप में जवाब दिया'), value: a.inApp, color: series[0] },
    { label: t('Answered by phone', 'फ़ोन पर जवाब दिया'), value: a.byPhone, color: series[2] },
    { label: t('Nobody answered', 'किसी ने जवाब नहीं दिया'), value: Math.max(0, a.asked - a.inApp - a.byPhone), color: series[3] },
  ]
}

export function useGateHours(d: GateReport) {
  const { t } = useWords()
  const kinds = d.byKind.filter((k) => k.n > 0)
  return {
    names: kinds.map((k) => t(k.label, kindHi[k.kind])),
    // The colour belongs to the kind, so a quiet month does not repaint the others.
    colours: kinds.map((k) => series[d.byKind.indexOf(k) % series.length]!),
    data: d.byHour.map((h) => ({ label: hour(h.hour), full: t(`${hour(h.hour)} to ${hour(h.hour + 1)}`, `${hour(h.hour)} से ${hour(h.hour + 1)}`), values: kinds.map((k) => h[k.kind]) })),
    kinds,
  }
}

export function GateView({ d, before, period }: { d: GateReport; before: GateReport | undefined; period: Period }) {
  const w = useWords()
  const { t, lang } = w
  const base = useBase()
  const me = useMe()
  const figures = useGateFigures(d, before)
  const hours = useGateHours(d)
  const parts = useAnswerParts(d)
  const days = useMemo(() => {
    const by = new Map(d.byDay.map((x) => [x.day, x.n]))
    return buckets(d.from, d.to, lang).map((b) => ({ ...b, n: b.days.reduce((sum, day) => sum + (by.get(day) ?? 0), 0) }))
  }, [d, lang])
  if (!d.entries && !d.answers.asked) return <FindingText {...gateFinding(d, before, period, w)} />
  return (
    <div className="space-y-7">
      <FindingText {...gateFinding(d, before, period, w)} />
      <Figures items={figures} period={period} />
      {d.answers.overrides > 0 && me.can('gate.log') && (
        <Rows>
          <Row title={t(`Read why ${d.answers.overrides === 1 ? 'one person was' : `${count(d.answers.overrides)} people were`} let in without an answer`, `पढ़ें कि ${count(d.answers.overrides)} लोगों को बिना जवाब के क्यों आने दिया`)} sub={t("The guard's reason is written beside each one in the gate log", 'गेट रजिस्टर में हर एक के साथ गार्ड का कारण लिखा है')} to={`${base}/gate-log?only=overrides`} />
        </Rows>
      )}
      <ChartCard
        title={d.busiestHour === null ? t('Through the day', 'दिन भर में') : t(`Busiest from ${hour(d.busiestHour)} to ${hour(d.busiestHour + 1)}`, `सबसे ज़्यादा भीड़ ${hour(d.busiestHour)} से ${hour(d.busiestHour + 1)}`)}
        sub={t('Everyone who came in, by the hour, over all the days together', 'सभी दिनों को मिलाकर, किस घंटे में कितने लोग आए')}
        legend={hours.names.map((label, i) => ({ label, color: hours.colours[i]! }))}
        table={{ head: [t('Hour', 'समय'), ...hours.names, t('All', 'कुल')], rows: d.byHour.map((h, i) => [hours.data[i]!.full, ...hours.data[i]!.values, h.total]) }}
      >
        <Columns data={hours.data} names={hours.names} colors={hours.colours} height={240} />
      </ChartCard>
      <div className="grid items-start gap-6 min-[900px]:grid-cols-2">
        <ChartCard title={t('Who came', 'कौन आया')} sub={d.childrenOut ? t(`Children who went out alone are not counted here: ${count(d.childrenOut)}`, `अकेले बाहर गए बच्चे यहां नहीं गिने: ${count(d.childrenOut)}`) : undefined}>
          <Split tall parts={hours.kinds.map((k, i) => ({ label: hours.names[i]!, value: k.n, color: hours.colours[i]! }))} format={count} />
        </ChartCard>
        {d.answers.asked > 0 && (
          <ChartCard title={t('When the guard rang a flat', 'जब गार्ड ने घंटी बजाई')} sub={t(`${count(d.answers.asked)} calls. Passes and standing rules never ring: ${count(d.answers.onPass)} came on a pass.`, `${count(d.answers.asked)} घंटियां। पास और स्थायी नियम पर घंटी नहीं बजती: ${count(d.answers.onPass)} पास से आए।`)}>
            <Split tall parts={parts} format={count} />
          </ChartCard>
        )}
        <ChartCard title={t('Day by day', 'दिन के हिसाब से')} sub={days[0] && days[0].days.length > 1 ? t('Each column is a week', 'हर खंभा एक हफ़्ता है') : undefined} className={d.byGate.length > 1 ? '' : 'min-[900px]:col-span-2'} table={{ head: [t('When', 'कब'), t('Came in', 'आए')], rows: days.map((x) => [x.full, x.n]) }}>
          <Columns data={days.map((x) => ({ label: x.label, full: x.full, values: [x.n] }))} names={[t('came in', 'आए')]} />
        </ChartCard>
        {d.byGate.length > 1 && (
          <ChartCard title={t('By gate', 'किस गेट से')}>
            <Bars data={d.byGate.map((g) => ({ key: g.gate, label: g.gate, value: g.n, text: count(g.n) }))} />
          </ChartCard>
        )}
      </div>
    </div>
  )
}
