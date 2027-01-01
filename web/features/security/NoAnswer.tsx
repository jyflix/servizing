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
import { first, type Say } from './words'

const DAYS = 7
/** Cases this phone has opened. A reading mark for one person, like a message that is no longer bold: nobody else sees it. */
const SEEN = 'gate-seen'
const KEEP = 300

/**
 * Set apart from the log: whoever the guard let through without a word from the flat, with the reason given, and visits a flat says were
 * never theirs. Through, because a child goes the other way. They are two things, and only the first is the guard's doing: a visit that
 * the flat reports may be one that it had refused, or let in by a rule of its own.
 */
export function NoAnswer({ picked, onOpen, onAll }: { picked: string | null; onOpen: (id: string) => void; /** Shows the ones that are counted here in the log below. */ onAll: (only: 'overrides' | 'flagged' | 'unclear') => void }) {
  const api = useApi()
  const { t } = useWords()
  const few = useWide() ? 4 : 2
  const now = useNow(60_000)
  const [seen, setSeen] = useStored<string[]>(SEEN, [])
  const unclear = useQuery(api.gate.log.queryOptions({ only: 'unclear' }))
  const lately = (v: Visit) => now - v.createdAt.getTime() < DAYS * DAY
  const look = (id: string) => {
    if (!seen.includes(id)) setSeen([id, ...seen].slice(0, KEEP))
  }
  return (
    <Await query={unclear} skeleton={<Skeleton className="h-44 rounded-card" />}>
      {(log) => {
        const all = log.items.filter(lately)
        // What a flat has reported stands first.
        const list = [...all.filter((v) => v.flaggedAt), ...all.filter((v) => !v.flaggedAt)]
        const unasked = list.filter((v) => v.overrideReason)
        const notTheirs = list.filter((v) => v.flaggedAt)
        /** More than one page of them in a week: then these are the last ones of more. */
        const n = `${list.length}${log.more && all.length === log.items.length ? '+' : ''}`
        const which = !notTheirs.length ? 'overrides' : !unasked.length ? 'flagged' : 'unclear'
        const fresh = list.filter((v) => !seen.includes(v.id) || v.id === picked)
        if (!fresh.length)
          return (
            <div className={cx('flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 rounded-card px-4 py-3 font-[600] md:px-5', list.length ? 'bg-slab/60 text-ink-2' : 'bg-go-soft text-go-text')}>
              <ShieldCheck size={22} weight="fill" className="shrink-0" aria-hidden />
              <p className="min-w-0 flex-1">
                {!list.length ? t('Nobody was let through without an answer in the last 7 days', 'पिछले 7 दिनों में बिना जवाब के किसी को नहीं जाने दिया') : seenWords(which, n, unasked.length, notTheirs.length, t)}
              </p>
              {list.length > 0 && <button type="button" onClick={() => onAll(which)} className="-my-1.5 min-h-10 rounded-xl px-2 font-[640] text-enamel-text hover:bg-slab">{t('See them again', 'फिर से देखें')}</button>}
            </div>
          )
        const guards = new Map<string, number>()
        for (const v of unasked) {
          const by = unaskedBy(v)
          if (by) guards.set(first(by), (guards.get(first(by)) ?? 0) + 1)
        }
        const who = [...guards].sort((a, b) => b[1] - a[1]).map(([name, k]) => t(`${k} by ${name}`, `${name} ने ${k}`)).join(', ')
        const title = { overrides: t('Let through without an answer', 'बिना जवाब के जाने दिए'), flagged: t('Not theirs, says the flat', 'फ्लैट ने कहा उनके नहीं थे'), unclear: t('Worth a look', 'इन्हें देख लें') }[which]
        const parts = which === 'unclear' ? t(`: ${unasked.length} let through without an answer${who && ` (${who})`}, ${notTheirs.length} not theirs, says the flat`, `: ${unasked.length} बिना जवाब के जाने दिए${who && ` (${who})`}, ${notTheirs.length} फ्लैट ने कहा उनके नहीं थे`) : who && `: ${who}`
        return (
          <section className="@container overflow-clip rounded-card bg-bay-soft">
            <header className="flex flex-wrap items-baseline gap-x-3 px-4 pb-2.5 pt-4 md:px-5">
              <h2 className="t-heading">{title}<span className="ml-2 font-[500] text-ink-2 t-num">{n}</span></h2>
              <p className="t-label text-ink-2">{t('In the last 7 days', 'पिछले 7 दिनों में')}{parts}</p>
            </header>
            <ul>{fresh.slice(0, few).map((v) => <Case key={v.id} visit={v} on={picked === v.id} onOpen={() => onOpen(v.id)} onSeen={() => look(v.id)} />)}</ul>
            {list.length > Math.min(few, fresh.length) && (
              <button type="button" onClick={() => onAll(which)} className="min-h-12 w-full border-t border-bay/40 px-5 text-left font-[640] text-enamel-text hover:bg-bay/10">
                {t(`See all ${n}`, `सभी ${n} देखें`)}
              </button>
            )}
          </section>
        )
      }}
    </Await>
  )
}

/** All of them have been looked at: what there was, without saying of a guard what he has not done. */
function seenWords(which: 'overrides' | 'flagged' | 'unclear', n: string, unasked: number, notTheirs: number, t: Say): string {
  const one = n === '1'
  const looked = one ? t('You have looked at it.', 'आप देख चुके हैं।') : t('You have looked at them all.', 'आप सब देख चुके हैं।')
  if (which === 'overrides') return `${one ? t('One person was let through without an answer in the last 7 days.', 'पिछले 7 दिनों में एक को बिना जवाब के जाने दिया।') : t(`${n} were let through without an answer in the last 7 days.`, `पिछले 7 दिनों में ${n} को बिना जवाब के जाने दिया।`)} ${looked}`
  if (which === 'flagged') return `${one ? t('A flat said in the last 7 days that a visit was not theirs.', 'पिछले 7 दिनों में एक फ्लैट ने कहा कि मेहमान उनका नहीं था।') : t(`Flats said in the last 7 days that ${n} visits were not theirs.`, `पिछले 7 दिनों में फ्लैटों ने ${n} बार कहा कि मेहमान उनके नहीं थे।`)} ${looked}`
  return `${t(`In the last 7 days ${unasked} were let through without an answer, and flats said of ${notTheirs} that they were not theirs.`, `पिछले 7 दिनों में ${unasked} बिना जवाब के अंदर गए, और ${notTheirs} के बारे में फ्लैट ने कहा कि उनके नहीं थे।`)} ${looked}`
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
