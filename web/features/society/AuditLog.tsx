import { CalendarBlank, CaretDown, CaretRight, ClockCounterClockwise, MagnifyingGlass, X } from '@phosphor-icons/react'
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { count } from '@shared/money'
import { endOfDay, fmtDate, fmtDayName, fmtTime, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApiClient, usePages } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useSettled } from '@/lib/hooks'
import { goto, useParam } from '@/lib/nav'
import { Button, IconButton } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Chips, Input, SearchInput } from '@/ui/Form'
import { Page } from '@/ui/Page'
import { withPlates } from './Feed'
import { byDay, pageOf, partOf, parts, type Entry, type Line, type Part } from './history'

/** With a part picked out, older pages are fetched until there is about a screenful of it. */
const SCREENFUL = 14
const FARTHEST = 12

/** Who did what, and when. Written as sentences by the server; here they are only set in order. */
export function AuditLog() {
  const client = useApiClient()
  const [part, setPart] = useParam('part')
  const [who, setWho] = useParam('who')
  const [day, setDay] = useParam('day')
  const [asked, setAsked] = useParam('q')
  const [, setParams] = useSearchParams()
  const [typed, setTyped] = useState(asked ?? '')
  const settled = useSettled(typed.trim(), 300)
  useEffect(() => {
    if (settled !== (asked ?? '')) setAsked(settled || null)
  }, [settled]) // eslint-disable-line react/exhaustive-deps
  const [back, setBack] = useState(false)
  const upTo = useId()
  const dated = back || Boolean(day)
  const chosen = part && part in parts ? (part as Part) : null
  const search = who ?? settled
  const until = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? endOfDay(day) : undefined
  const { query, items, more, loadMore, loadingMore } = usePages('society', 'audit', { search, day }, (before) => client.society.audit.query({ search, before: before ?? until }), (e) => e.at)
  // The server's search looks for one text at a time, so the person and the words are not both sent.
  const words = who ? settled.toLowerCase() : ''
  const shown = useMemo(() => items.filter((e) => (!chosen || partOf(e.action) === chosen) && (!words || e.summary.toLowerCase().includes(words))), [items, chosen, words])
  const pages = query.data?.pages.length ?? 0
  const searching = (chosen !== null || Boolean(words)) && shown.length < SCREENFUL && more && pages < FARTHEST
  useEffect(() => {
    if (searching && !loadingMore && !query.isError) loadMore()
  }, [searching, loadingMore, pages, query.isError]) // eslint-disable-line react/exhaustive-deps
  const days = useMemo(() => byDay(shown), [shown])
  const filtered = Boolean(chosen || search || day)
  const clear = () => {
    setTyped('')
    setBack(false)
    // All of them in one change: two in a row would each start from the address as it is now, and only the last would count.
    setParams({}, { replace: true })
  }
  return (
    <Page wide title="History" sub="Kept for three years. Nobody can change it" actions={<TopActions />}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput value={typed} onChange={setTyped} placeholder="A flat, a name, or what was done" className="min-w-0 flex-1" />
          <IconButton icon={CalendarBlank} label="Look further back" tone="slab" aria-expanded={dated} onClick={() => { if (dated) setDay(null); setBack(!dated) }} className="min-[700px]:hidden" />
          <div className={cx('flex w-full items-center gap-2.5 min-[700px]:w-auto', !dated && 'max-[699px]:hidden')}>
            <label htmlFor={upTo} className="shrink-0 t-label text-ink-2">Up to</label>
            <Input id={upTo} type="date" value={day ?? ''} max={istDay()} onChange={(e) => setDay(e.target.value || null)} className="min-[700px]:w-44" />
          </div>
        </div>
        <Chips scroll className="min-[900px]:!mx-0 min-[900px]:flex-wrap min-[900px]:!px-0" label="Part of the app" value={chosen ?? 'all'} onChange={(p) => setPart(p === 'all' || p === chosen ? null : p)} options={[{ value: 'all' as Part | 'all', label: 'Everything' }, ...(Object.keys(parts) as Part[]).map((p) => ({ value: p, label: parts[p].label, icon: parts[p].icon }))]} />
        {who && (
          <button type="button" onClick={() => setWho(null)} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-enamel-soft pl-4 pr-3 font-[620] text-enamel-text active:scale-95">
            Only {who}<X size={16} weight="bold" aria-label="Show everybody" />
          </button>
        )}
      </div>
      <Await
        query={query}
        skeleton={<HistorySkeleton />}
        isEmpty={() => !shown.length && !searching}
        empty={
          filtered ? (
            <Empty icon={MagnifyingGlass} title="Nothing matches" action={<Button tone="slab" onClick={clear}>Show everything</Button>}>{more ? 'We looked through the last few hundred entries. Choose an earlier day to look further back.' : 'Try fewer words, or another part of the app.'}</Empty>
          ) : (
            <Empty icon={ClockCounterClockwise} title="Nothing yet">Every decision about money, people and settings is written down here as it is made.</Empty>
          )
        }
      >
        {() => (
          <div className="space-y-6">
            {days.map((d) => (
              <section key={d.day} className="grid items-start gap-x-6 gap-y-2 min-[900px]:grid-cols-[9.5rem_minmax(0,1fr)]">
                <h2 className="sticky top-[calc(4rem+var(--strip,0px))] z-10 -mx-4 bg-paper/95 px-5 py-1.5 t-heading min-[900px]:top-[calc(5rem+var(--strip,0px))] min-[900px]:mx-0 min-[900px]:bg-transparent min-[900px]:px-1 min-[900px]:pt-3">
                  {fmtDayName(d.day)}
                  {/^(Today|Yesterday)$/.test(fmtDayName(d.day)) && <span className="ml-2 font-[500] text-ink-3 min-[900px]:ml-0 min-[900px]:block min-[900px]:t-small">{fmtDate(d.day, { weekday: true })}</span>}
                </h2>
                <ul className="card ruled overflow-clip">
                  {d.lines.map((l) => <HistoryLine key={l.id} line={l} onWho={setWho} />)}
                </ul>
              </section>
            ))}
            {searching ? (
              <p className="py-3 text-center text-ink-2" role="status">Looking further back</p>
            ) : (
              more && <Button tone="slab" full busy={loadingMore} onClick={loadMore}>Show older</Button>
            )}
          </div>
        )}
      </Await>
    </Page>
  )
}

/** The name in front of the sentence, which is the way to everything that person did. */
function Sentence({ entry, text, onWho }: { entry: Entry; text: string; onWho: (who: string) => void }) {
  if (!text.startsWith(entry.who)) return <>{withPlates(text)}</>
  return (
    <>
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onWho(entry.who) }} title={`Everything ${entry.who} did`} className="relative z-[1] rounded font-[660] underline-offset-[3px] hover:text-enamel-text hover:underline">{entry.who}</button>
      {withPlates(text.slice(entry.who.length))}
    </>
  )
}

function HistoryLine({ line, onWho }: { line: Line; onWho: (who: string) => void }) {
  const base = useBase()
  const me = useMe()
  const [open, setOpen] = useState(false)
  const { entry: e, folded, text } = line
  const to = folded.length ? null : pageOf(e, me.can)
  const I = parts[partOf(e.action)].icon
  const last = folded[folded.length - 1]
  const inner: ReactNode = (
    <>
      <span className="w-[4.25rem] shrink-0 pt-px t-label text-ink-3 t-num">{fmtTime(e.at)}</span>
      <I size={19} weight="duotone" className="mt-0.5 shrink-0 text-ink-3 max-[699px]:hidden" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-4 leading-snug [overflow-wrap:anywhere]"><Sentence entry={e} text={text} onWho={onWho} /></span>
        <span className="mt-0.5 block t-small text-ink-3">{e.role}{last && `, from ${fmtTime(last.at)}`}</span>
      </span>
    </>
  )
  const row = 'flex w-full gap-3 px-4 py-3 text-left'
  const tap = 'transition-colors duration-100 hover:bg-slab/50 active:bg-slab'
  if (folded.length)
    return (
      <li>
        {/* The arrow's button reaches over the whole row. The name lies above it, because it leads somewhere else. */}
        <div className={cx(row, tap, 'relative')}>
          {inner}
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Fold these up' : `Show all ${count(folded.length)}`} className="grid size-9 shrink-0 place-items-center self-center rounded-full text-ink-3 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-[-3px] focus-visible:after:outline-enamel-text">
            <CaretDown size={16} weight="bold" className={cx('transition-transform duration-150', open && 'rotate-180')} aria-hidden />
          </button>
        </div>
        {open && (
          <ul className="border-t border-line bg-slab/35 py-1.5">
            {folded.map((x) => {
              const page = pageOf(x, me.can)
              const said = <><span className="w-[4.25rem] shrink-0 text-ink-3 t-num">{fmtTime(x.at)}</span><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{withPlates(x.summary.slice(x.who.length).trim())}</span></>
              return <li key={x.id}>{page ? <Link to={base + page} viewTransition onClick={() => goto('push')} className="flex gap-3 px-4 py-1.5 t-label hover:bg-slab/70">{said}</Link> : <span className="flex gap-3 px-4 py-1.5 t-label">{said}</span>}</li>
            })}
          </ul>
        )}
      </li>
    )
  return (
    <li>
      {to ? (
        <Link to={base + to} viewTransition onClick={() => goto('push')} className={cx(row, tap)}>
          {inner}
          <CaretRight size={16} weight="bold" className="-mr-1 shrink-0 self-center text-ink-3" aria-hidden />
        </Link>
      ) : (
        <div className={row}>{inner}</div>
      )}
    </li>
  )
}

const HistorySkeleton = () => (
  <div className="space-y-6">
    {[5, 4].map((n, i) => (
      <div key={i} className="grid gap-x-6 gap-y-2 min-[900px]:grid-cols-[9.5rem_minmax(0,1fr)]">
        <Skeleton className="h-6 w-28" />
        <div className="card ruled">{Array.from({ length: n }, (_, k) => <div key={k} className="flex gap-3 px-4 py-3.5"><Skeleton className="h-4 w-14" /><span className="flex-1 space-y-2"><Skeleton className="h-4 w-4/5" /><Skeleton className="h-3 w-24" /></span></div>)}</div>
      </div>
    ))}
  </div>
)
