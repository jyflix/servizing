import { Scales, SealCheck } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { rupees } from '@shared/money'
import { daysBetween, istDay } from '@shared/time'
import { useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { monthlyFor } from './rates'
import { useDates, whole } from './words'

/** How long a new rate stays news: until people have seen it on a bill. */
const NEWS = 40
const perFoot = (p: number) => rupees(p, { always2: true })

/**
 * A new upkeep rate, for the people who will pay it: what it was, what it becomes, why, who agreed, and what that is for this flat.
 * The message about it leads here, and so does the first bill that is higher than the last.
 */
export function RateNews({ unit, areaSqft }: { unit: string; areaSqft: number }) {
  const api = useApi()
  const { t } = useWords()
  const { month } = useDates()
  const r = useQuery(api.billing.rates.queryOptions()).data
  const today = istDay()
  const c = r?.history.find((x) => daysBetween(x.effectiveOn, today) <= NEWS)
  if (!r || !c) return null
  const ahead = c.effectiveOn > today
  const more = monthlyFor(r, areaSqft, c.afterPaisePerSqft) - monthlyFor(r, areaSqft, c.beforePaisePerSqft)
  const from = month(c.effectiveOn.slice(0, 7))
  return (
    <section className="rounded-card bg-slab/70 p-4">
      <h2 className="flex items-start gap-3 font-[680] leading-snug">
        <Scales size={24} weight="duotone" className="shrink-0 text-enamel-text" aria-hidden />
        {ahead ? t(`From ${from}, upkeep is ${perFoot(c.afterPaisePerSqft)} a sq ft`, `${from} से रखरखाव ${perFoot(c.afterPaisePerSqft)} प्रति वर्ग फुट होगा`) : t(`Since ${from}, upkeep is ${perFoot(c.afterPaisePerSqft)} a sq ft`, `${from} से रखरखाव ${perFoot(c.afterPaisePerSqft)} प्रति वर्ग फुट है`)}
      </h2>
      <div className="mt-2 space-y-2 pl-9 text-ink-2">
        <p className="[overflow-wrap:anywhere]">
          {ahead ? t(`It is ${perFoot(c.beforePaisePerSqft)} now.`, `अभी ${perFoot(c.beforePaisePerSqft)} है।`) : t(`It was ${perFoot(c.beforePaisePerSqft)}.`, `पहले ${perFoot(c.beforePaisePerSqft)} था।`)} {c.reason}
        </p>
        {areaSqft > 0 && more !== 0 && <p>{more > 0 ? t(`For ${whole(unit)} that is ${rupees(more)} more a month.`, `${whole(unit)} के लिए हर महीने ${rupees(more)} ज़्यादा।`) : t(`For ${whole(unit)} that is ${rupees(-more)} less a month.`, `${whole(unit)} के लिए हर महीने ${rupees(-more)} कम।`)}</p>}
        {c.consentNote && (
          <p className="flex items-start gap-2 t-label">
            <SealCheck size={18} weight="fill" className="shrink-0 text-go-text" aria-hidden />
            <span className="[overflow-wrap:anywhere]">{t('The committee agreed:', 'कमेटी की सहमति:')} {c.consentNote}</span>
          </p>
        )}
      </div>
    </section>
  )
}
