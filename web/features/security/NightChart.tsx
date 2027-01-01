import { useState } from 'react'
import { dateHi, fmtWeekday, HOUR, istMinutes, MINUTE } from '@shared/time'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Lamp } from '@/ui/Lamp'
import type { Round } from './PatrolReview'
import { dawnOf, hoursShown, watchOf, type Night } from './nights'

/**
 * Every night is a row and every round a mark along its hours, so a night with a hole in it looks like one. A full mark is a
 * round with every point; one that was cut short is only filled as far as it got.
 */
export function NightChart({ nights, now, picked, onPick }: { nights: Night<Round>[]; now: number; picked: string | null; onPick: (id: string) => void }) {
  const wide = useWide()
  const { t, day, length } = useWords()
  const [over, setOver] = useState<string | null>(null)
  const [from, to] = hoursShown(nights)
  const at = (night: string, time: number) => (((time - dawnOf(night)) / MINUTE - from) / (to - from)) * 100
  const step = to - from <= 11 * 60 && wide ? 60 : to - from > 14 * 60 && !wide ? 240 : 180
  const hours: number[] = []
  for (let m = Math.ceil((from + 360) / step) * step - 360; m <= to; m += step) hours.push(m)
  // Beside the list of what was found there is less room than the window has, and then only every second hour is named.
  const tight = hours.length > 6 ? '@max-[19rem]:hidden' : '@max-[12rem]:hidden'
  const columns = wide ? '7.5rem minmax(0,1fr) 3.75rem 6rem' : '3.6rem minmax(0,1fr) 1.25rem'
  const evening = istMinutes(now) >= 1080 || istMinutes(now) < 360
  const word = (n: Night<Round>, i: number) => {
    if (i === 0) return evening ? t('Tonight', 'आज रात') : t('Today', 'आज')
    if (wide) return i === 1 ? t('Last night', 'कल रात') : day(n.day)
    const name = fmtWeekday(n.day, false)
    return `${t(name, dateHi(name))} ${Number(n.day.slice(8))}`
  }

  return (
    <div className="relative">
      <div role="table" aria-label={t('Rounds by night', 'रात के हिसाब से गश्त')}>
      <div className="grid items-end gap-x-3 pb-1.5" style={{ gridTemplateColumns: columns }} aria-hidden>
        <span />
        <span className="@container relative h-4">
          {hours.map((m, i) => {
            const clock = (m / 60 + 6) % 24
            const x = ((m - from) / (to - from)) * 100
            return (
              <span key={m} className={cx('absolute bottom-0 whitespace-nowrap t-small leading-none text-ink-3 t-num', i % 2 > 0 && tight)} style={{ left: `${x}%`, transform: `translateX(${x < 4 ? 0 : x > 96 ? -100 : -50}%)` }}>
                {clock % 12 || 12} {clock < 12 ? 'am' : 'pm'}
              </span>
            )
          })}
        </span>
        {wide && <span className="text-right t-small leading-none text-ink-3">{t('At night', 'रात में')}</span>}
        {wide && <span className="text-right t-small leading-none text-ink-3">{t('Longest gap', 'सबसे लंबा खाली')}</span>}
      </div>
      {nights.map((n, i) => {
        const watch = watchOf(n.day)
        const dark = [at(n.day, watch.from), at(n.day, watch.to)] as const
        const gap = n.long && n.gap ? ([at(n.day, n.gap.from), at(n.day, n.gap.to)] as const) : null
        const clockLine = i === 0 && now > dawnOf(n.day) + from * MINUTE ? at(n.day, now) : null
        // The headline counts what was walked between ten and six, so this does too. A night that has not begun has nothing to count.
        const walked = now < watch.from ? '' : n.late.length
        return (
          <div key={n.day} role="row" className="grid items-center gap-x-3 border-t border-line" style={{ gridTemplateColumns: columns }}>
            <span role="rowheader" className={cx('truncate t-label', i < 2 ? 'font-[700]' : 'text-ink-2')}>{word(n, i)}</span>
            <span role="cell" className="relative h-11">
              <span className="absolute inset-y-0 bg-slab/80" style={{ left: `${dark[0]}%`, width: `${dark[1] - dark[0]}%` }} aria-hidden />
              {hours.map((m) => <span key={m} className="absolute inset-y-0 w-px bg-line" style={{ left: `${((m - from) / (to - from)) * 100}%` }} aria-hidden />)}
              {gap && (
                <span className="absolute top-1/2 flex -translate-y-1/2 items-center gap-1.5 px-1.5 text-stop-text" style={{ left: `${gap[0]}%`, width: `${gap[1] - gap[0]}%` }}>
                  <span className="h-0 min-w-0 flex-1 border-t-2 border-dashed border-current" aria-hidden />
                  <span className={cx('whitespace-nowrap t-small font-[700] t-num', gap[1] - gap[0] < (wide ? 12 : 24) && 'sr-only')}>{length(n.gap!.to - n.gap!.from)}</span>
                  <span className="h-0 min-w-0 flex-1 border-t-2 border-dashed border-current" aria-hidden />
                </span>
              )}
              {clockLine !== null && clockLine <= 100 && <span className="absolute inset-y-0.5 w-0.5 rounded-full bg-enamel-text" style={{ left: `${clockLine}%` }} aria-hidden />}
              {n.rounds.map((r) => {
                const start = at(n.day, r.startedAt.getTime())
                const end = at(n.day, r.endedAt?.getTime() ?? now)
                return <Mark key={r.id} round={r} left={start} width={end - start} on={picked === r.id} tip={over === r.id} onOver={(v) => setOver(v ? r.id : null)} onPick={() => onPick(r.id)} />
              })}
            </span>
            {wide ? (
              <>
                <span role="cell" className={cx('text-right t-label font-[700] t-num', walked === 0 && i > 0 && 'text-stop-text')}>{walked}</span>
                <span role="cell" className={cx('text-right t-label t-num', n.long ? 'font-[700] text-stop-text' : 'text-ink-2')}>{n.gap && n.gap.to - n.gap.from > HOUR ? length(n.gap.to - n.gap.from) : ''}</span>
              </>
            ) : (
              <span role="cell" className={cx('text-right t-label font-[700] t-num', n.long && 'text-stop-text')} aria-label={walked === '' ? undefined : t(`${walked} at night`, `रात में ${walked}`)}>{walked}</span>
            )}
          </div>
        )
      })}
      </div>
      <Legend />
    </div>
  )
}

function Mark({ round: r, left, width, on, tip, onOver, onPick }: { round: Round; left: number; width: number; on: boolean; tip: boolean; onOver: (v: boolean) => void; onPick: () => void }) {
  const { t, time, length } = useWords()
  const live = r.status === 'active'
  const share = r.total ? r.done / r.total : 0
  const said = `${time(r.startedAt)}, ${live ? t('walking now', 'अभी चल रही है') : length((r.endedAt?.getTime() ?? 0) - r.startedAt.getTime())}, ${r.guard}, ${t(`${r.done} of ${r.total} points`, `${r.total} में से ${r.done} पॉइंट`)}${r.problems ? `, ${t('something was wrong', 'कुछ गड़बड़ थी')}` : ''}`
  return (
    <button
      type="button"
      aria-label={said}
      onClick={onPick}
      onMouseEnter={() => onOver(true)}
      onMouseLeave={() => onOver(false)}
      onFocus={() => onOver(true)}
      onBlur={() => onOver(false)}
      // The finger gets the whole height of the row and a little to each side; the mark itself stays as long as the round was.
      className="group absolute inset-y-0 z-[1] min-w-[1.375rem] -translate-x-1.5 px-1.5 outline-none"
      style={{ left: `${left}%`, width: `calc(${width}% + 0.75rem)` }}
    >
      <span className={cx('relative my-auto block h-6 min-w-2.5 overflow-hidden rounded-[5px] transition-[filter] duration-100 group-hover:brightness-110 group-focus-visible:ring-2 group-focus-visible:ring-enamel-text group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-card', on && 'ring-2 ring-ink ring-offset-2 ring-offset-card', live ? 'bg-enamel' : r.status === 'done' ? 'bg-go' : 'bg-bay-soft shadow-[inset_0_0_0_2px_var(--bay)]')}>
        {r.status === 'incomplete' && <span className="absolute inset-x-0 bottom-0 bg-bay" style={{ height: `${share * 100}%` }} />}
      </span>
      {r.problems > 0 && <span className="absolute right-0 top-1.5 size-2.5 rounded-full bg-stop ring-2 ring-card" aria-hidden />}
      {live && <Lamp tone="enamel" live size={8} className="!absolute right-0 top-1.5" />}
      {tip && (
        <span className="scheme-dark pointer-events-none absolute bottom-full left-1/2 z-10 mb-0.5 hidden w-max max-w-56 -translate-x-1/2 rounded-xl bg-raised px-3 py-2 text-left shadow-lift min-[900px]:block" aria-hidden>
          <span className="block t-label font-[700] text-ink t-num">{time(r.startedAt)}{!live && `, ${length((r.endedAt?.getTime() ?? 0) - r.startedAt.getTime())}`}</span>
          <span className="block t-small text-ink-2">{r.guard}</span>
          <span className="block t-small text-ink-2">{t(`${r.done} of ${r.total} points`, `${r.total} में से ${r.done} पॉइंट`)}</span>
        </span>
      )}
    </button>
  )
}

function Legend() {
  const { t } = useWords()
  const item = (mark: React.ReactNode, words: string) => (
    <li className="flex items-center gap-2">
      {mark}
      {words}
    </li>
  )
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-3 t-small text-ink-2">
      {item(<span className="h-4 w-5 rounded-[4px] bg-go" aria-hidden />, t('Every point', 'सभी पॉइंट'))}
      {item(<span className="relative h-4 w-5 overflow-hidden rounded-[4px] bg-bay-soft shadow-[inset_0_0_0_2px_var(--bay)]" aria-hidden><span className="absolute inset-x-0 bottom-0 h-3/5 bg-bay" /></span>, t('Some missed', 'कुछ छूटे'))}
      {item(<span className="size-2.5 rounded-full bg-stop" aria-hidden />, t('Something was wrong', 'कुछ गड़बड़ थी'))}
      {item(<span className="w-6 border-t-2 border-dashed border-stop-text" aria-hidden />, t('A long gap', 'लंबा खाली समय'))}
      {item(<span className="h-4 w-5 bg-slab" aria-hidden />, t('10 pm to 6 am', 'रात 10 से सुबह 6'))}
    </ul>
  )
}
