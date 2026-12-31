import { CaretLeft, CaretRight } from '@phosphor-icons/react'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { addDays, addMonths, istDay } from '@shared/time'
import { useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { IconButton } from '@/ui/Button'
import { Field, Input } from '@/ui/Form'
import { Segmented } from '@/ui/Segmented'
import { badDates, customPeriod, periodAt, periodName, step, type By, type Period } from './period'

const isDay = (s: string | null): s is string => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s)

/** The period lives in the address, so a report can be sent to somebody as a link. */
export function usePeriod() {
  const [params, setParams] = useSearchParams()
  const { lang } = useWords()
  const today = istDay(useNow(60_000))
  const asked = params.get('by')
  const by: By = asked === 'week' || asked === 'quarter' || asked === 'dates' ? asked : 'month'
  const at = params.get('at')
  const from = params.get('from') ?? addDays(today, -29)
  const to = params.get('to') ?? today
  const wrong = by === 'dates' ? (isDay(from) && isDay(to) ? badDates(from, to, today, lang) : badDates('', '', today, lang)) : null
  const period = useMemo((): Period | null => {
    if (by === 'dates') return wrong ? null : customPeriod(from, to > today ? today : to)
    // In the first days of a month there is nothing to discuss yet. People come for the one that has just ended.
    const usual = by === 'month' && Number(today.slice(8)) <= 3 ? `${addMonths(today.slice(0, 7), -1)}-01` : today
    return periodAt(by, isDay(at) && at <= today ? at : usual, today)
  }, [by, at, from, to, today, wrong])
  const set = (next: Record<string, string | null>) =>
    setParams(
      (now) => {
        const out = new URLSearchParams(now)
        for (const [k, v] of Object.entries(next)) if (v === null) out.delete(k)
          else out.set(k, v)
        return out
      },
      { replace: true },
    )
  return { by, period, wrong, from, to, today, set }
}

/** A week, a month, a quarter or any dates, with arrows to the one before. */
export function PeriodPicker({ state }: { state: ReturnType<typeof usePeriod> }) {
  const { t, lang } = useWords()
  const { by, period, wrong, from, to, today, set } = state
  return (
    <>
      <Segmented<By>
        label={t('Period', 'कितने समय का')}
        value={by}
        onChange={(v) => set({ by: v === 'month' ? null : v, at: null, from: null, to: null })}
        options={[
          { value: 'week', label: t('Week', 'हफ़्ता') },
          { value: 'month', label: t('Month', 'महीना') },
          { value: 'quarter', label: t('Quarter', 'तिमाही') },
          { value: 'dates', label: t('Dates', 'तारीखें') },
        ]}
        className="w-full min-[700px]:w-[23.5rem]"
      />
      {by === 'dates' ? (
        <div className="grid w-full grid-cols-2 gap-2.5 min-[700px]:w-[23rem]">
          <Field label={t('From', 'से')}><Input type="date" value={from} max={today} onChange={(e) => set({ from: e.target.value })} className="px-3" /></Field>
          <Field label={t('To', 'तक')} error={wrong}><Input type="date" value={to} max={today} onChange={(e) => set({ to: e.target.value })} className="px-3" /></Field>
        </div>
      ) : (
        period && (
          <div className="flex w-full items-center justify-between gap-1 min-[700px]:w-auto min-[700px]:justify-start">
            <IconButton icon={CaretLeft} label={t('The one before', 'उससे पहले का')} onClick={() => set({ at: step(period, -1) })} />
            <span className="min-w-[11.5rem] text-center t-heading" aria-live="polite">
              {periodName(period, lang)}
              {period.running && <span className="ml-2 font-[500] text-ink-3">{t('so far', 'अब तक')}</span>}
            </span>
            <IconButton icon={CaretRight} label={t('The next one', 'अगला')} disabled={period.running || step(period, 1) > today} onClick={() => set({ at: step(period, 1) })} />
          </div>
        )
      )}
    </>
  )
}
