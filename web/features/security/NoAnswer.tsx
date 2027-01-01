import { CaretRight, ShieldCheck } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { DAY } from '@shared/time'
import { kindFace, reasonOf, unaskedBy, visitorName } from '@/features/gate/words'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useStored, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Await, Skeleton } from '@/ui/Feedback'
import { Plate } from '@/ui/Plate'
import type { Visit } from './GateLog'
import { first } from './words'

const DAYS = 7
/** Cases this phone has opened. A reading mark for one person, like a message that is no longer bold: nobody else sees it. */
const SEEN = 'gate-seen'
const KEEP = 300

/**
 * Set apart from the log: whoever the guard let through without a word from the flat, with the reason given, and visits a flat says were
 * never theirs. Through, because a child goes the other way.
 */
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
                  ? t('Nobody was let through without an answer in the last 7 days', 'पिछले 7 दिनों में बिना जवाब के किसी को नहीं जाने दिया')
                  : list.length === 1
                    ? t('One person was let through without an answer in the last 7 days. You have looked at it.', 'पिछले 7 दिनों में एक को बिना जवाब के जाने दिया। आप देख चुके हैं।')
                    : t(`${list.length} were let through without an answer in the last 7 days. You have looked at them all.`, `पिछले 7 दिनों में ${list.length} को बिना जवाब के जाने दिया। आप सब देख चुके हैं।`)}
              </p>
              {list.length > 0 && <button type="button" onClick={onAll} className="-my-1.5 min-h-10 rounded-xl px-2 font-[640] text-enamel-text hover:bg-slab">{t('See them again', 'फिर से देखें')}</button>}
            </div>
          )
        const guards = new Map<string, number>()
        for (const v of list) {
          const by = unaskedBy(v)
          if (by) guards.set(first(by), (guards.get(first(by)) ?? 0) + 1)
        }
        const who = [...guards].sort((a, b) => b[1] - a[1]).map(([name, n]) => t(`${n} by ${name}`, `${name} ने ${n}`)).join(', ')
        return (
          <section className="@container overflow-clip rounded-card bg-bay-soft">
            <header className="flex flex-wrap items-baseline gap-x-3 px-4 pb-2.5 pt-4 md:px-5">
              <h2 className="t-heading">{t('Let through without an answer', 'बिना जवाब के जाने दिए')}<span className="ml-2 font-[500] text-ink-2 t-num">{list.length}</span></h2>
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
  const { t, pick, day, time } = useWords()
  const face = kindFace[v.kind]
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
          <span className="flex min-w-0 items-start gap-2 @min-[34rem]:row-span-2 @min-[50rem]:row-span-1">
            <face.icon size={19} weight="duotone" className="mt-[0.15em] shrink-0 text-ink-2" aria-hidden />
            <span className="min-w-0 [overflow-wrap:anywhere]"><span className="font-[660]">{visitorName(v)}</span> <span className="whitespace-nowrap t-small text-ink-2">{pick(face)}</span></span>
          </span>
          <span className={cx('min-w-0 [overflow-wrap:anywhere]', v.flaggedAt ? 'font-[640] text-stop-text' : 'text-ink')}>{v.flaggedAt ? `${t('The flat says this was not theirs', 'फ्लैट ने कहा उनके नहीं थे')}${v.flagNote ? `: ${v.flagNote}` : ''}` : reasonOf(v, t)}</span>
          <span className="t-small text-ink-2 @min-[34rem]:col-start-2 @min-[50rem]:col-start-auto @min-[50rem]:text-right">{v.guard && `${first(v.guard)}, `}{day(v.createdAt)}, {time(v.createdAt)}</span>
        </span>
        <CaretRight size={16} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
      </button>
    </li>
  )
}
