import { CaretRight, ShieldCheck } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { DAY } from '@shared/time'
import { visitorName } from '@/features/gate/words'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useStored, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Await, Skeleton } from '@/ui/Feedback'
import { Plate } from '@/ui/Plate'
import type { Visit } from './GateLog'
import { first } from './words'

const DAYS = 7
/** What the guard tapped, in Hindi, for a supervisor who reads Hindi. */
const REASONS: Record<string, string> = { 'Resident spoke on the intercom': 'निवासी ने इंटरकॉम पर बताया', 'Resident is with the visitor': 'निवासी मेहमान के साथ हैं', 'Known relative or neighbour': 'जान-पहचान का है', 'Emergency service': 'इमरजेंसी सेवा', 'A grown-up of the family is with them': 'परिवार का कोई बड़ा साथ है' }
export const reasonOf = (v: Pick<Visit, 'overrideReason'>, t: (en: string, hi: string) => string): string => t(v.overrideReason, REASONS[v.overrideReason] ?? v.overrideReason)

/** Cases this phone has opened. A reading mark for one person, like a message that is no longer bold: nobody else sees it. */
const SEEN = 'gate-seen'
const KEEP = 300

/** Set apart from the log: people nobody in the flat let in, with the reason the guard gave, and visits a flat says were never theirs. */
export function NoAnswer({ picked, onOpen, onAll }: { picked: string | null; onOpen: (id: string) => void; onAll: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const few = useWide() ? 4 : 2
  const now = useNow(60_000)
  const [seen, setSeen] = useStored<string[]>(SEEN, [])
  const overrides = useQuery(api.gate.log.queryOptions({ only: 'overrides' }))
  const flagged = useQuery(api.gate.log.queryOptions({ only: 'flagged' }))
  const lately = (v: Visit) => now - v.createdAt.getTime() < DAYS * DAY
  const look = (id: string) => {
    if (!seen.includes(id)) setSeen([id, ...seen].slice(0, KEEP))
  }
  return (
    <Await query={overrides} skeleton={<Skeleton className="h-44 rounded-card" />}>
      {(o) => {
        const theirs = (flagged.data?.items ?? []).filter(lately)
        const list = [...theirs, ...o.items.filter((v) => lately(v) && !theirs.some((x) => x.id === v.id))]
        const fresh = list.filter((v) => !seen.includes(v.id) || v.id === picked)
        if (!fresh.length)
          return (
            <div className={cx('flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 rounded-card px-4 py-3 font-[600] md:px-5', list.length ? 'bg-slab/60 text-ink-2' : 'bg-go-soft text-go-text')}>
              <ShieldCheck size={22} weight="fill" className="shrink-0" aria-hidden />
              <p className="min-w-0 flex-1">
                {!list.length
                  ? t('Nobody was let in without an answer in the last 7 days', 'पिछले 7 दिनों में बिना जवाब कोई अंदर नहीं आया')
                  : list.length === 1
                    ? t('One person was let in without an answer in the last 7 days. You have looked at it.', 'पिछले 7 दिनों में एक बिना जवाब अंदर आए। आप देख चुके हैं।')
                    : t(`${list.length} were let in without an answer in the last 7 days. You have looked at them all.`, `पिछले 7 दिनों में ${list.length} बिना जवाब अंदर आए। आप सब देख चुके हैं।`)}
              </p>
              {list.length > 0 && <button type="button" onClick={onAll} className="-my-1.5 min-h-10 rounded-xl px-2 font-[640] text-enamel-text hover:bg-slab">{t('See them again', 'फिर से देखें')}</button>}
            </div>
          )
        const guards = new Map<string, number>()
        for (const v of list) if (v.decidedVia === 'override' && v.decidedBy) guards.set(first(v.decidedBy), (guards.get(first(v.decidedBy)) ?? 0) + 1)
        const who = [...guards].sort((a, b) => b[1] - a[1]).map(([name, n]) => t(`${n} by ${name}`, `${name} ने ${n}`)).join(', ')
        return (
          <section className="@container overflow-clip rounded-card bg-bay-soft">
            <header className="flex flex-wrap items-baseline gap-x-3 px-4 pb-2.5 pt-4 md:px-5">
              <h2 className="t-heading">{t('Let in without an answer', 'बिना जवाब अंदर आए')}<span className="ml-2 font-[500] text-ink-2 t-num">{list.length}</span></h2>
              <p className="t-label text-ink-2">{t('in the last 7 days', 'पिछले 7 दिनों में')}{who && `: ${who}`}</p>
            </header>
            <ul>{fresh.slice(0, few).map((v) => <Case key={v.id} visit={v} on={picked === v.id} onOpen={() => onOpen(v.id)} onSeen={() => look(v.id)} />)}</ul>
            {list.length > Math.min(few, fresh.length) && (
              <button type="button" onClick={onAll} className="min-h-12 w-full border-t border-bay/40 px-5 text-left font-[640] text-enamel-text hover:bg-bay/10">
                {t(`See all ${list.length}`, `सभी ${list.length} देखें`)}
              </button>
            )}
          </section>
        )
      }}
    </Await>
  )
}

function Case({ visit: v, on, onOpen, onSeen }: { visit: Visit; on: boolean; onOpen: () => void; onSeen: () => void }) {
  const { t, day, time } = useWords()
  // Looked at once its panel is open, and not with the tap: the address changes a moment after that, and the case would be gone in between.
  useEffect(() => {
    if (on) onSeen()
  }, [on]) // eslint-disable-line react/exhaustive-deps
  return (
    <li className="border-t border-bay/40">
      <button type="button" onClick={onOpen} className={cx('flex w-full items-center gap-3.5 px-4 py-3 text-left transition-colors duration-100 hover:bg-bay/10 md:px-5', on && 'bg-bay/20')}>
        <span className="w-[4.25rem] shrink-0"><Plate label={v.unit} size="s" /></span>
        {/* Three beside each other where there is room, else who it was on the left and the rest in two lines. */}
        <span className="grid min-w-0 flex-1 gap-x-4 @min-[34rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] @min-[34rem]:items-center @min-[50rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_13.5rem]">
          <span className="truncate font-[660] @min-[34rem]:row-span-2 @min-[50rem]:row-span-1">{visitorName(v)}</span>
          <span className={cx('min-w-0 [overflow-wrap:anywhere]', v.flaggedAt ? 'font-[640] text-stop-text' : 'text-ink')}>{v.flaggedAt ? `${t('The flat says this was not theirs', 'फ्लैट ने कहा उनके नहीं थे')}${v.flagNote ? `: ${v.flagNote}` : ''}` : reasonOf(v, t)}</span>
          <span className="t-small text-ink-2 @min-[34rem]:col-start-2 @min-[50rem]:col-start-auto @min-[50rem]:text-right">{v.guard && `${first(v.guard)}, `}{day(v.createdAt)}, {time(v.createdAt)}</span>
        </span>
        <CaretRight size={16} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
      </button>
    </li>
  )
}
