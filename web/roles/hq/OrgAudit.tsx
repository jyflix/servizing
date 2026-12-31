import { CaretDown, CaretRight, ClockCounterClockwise, X, type Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { fmtDate, fmtDayName, fmtTime } from '@shared/time'
import { TopActions } from '@/app/Shell'
import { withPlates } from '@/features/society/Feed'
import { useApi, useApiClient, usePages } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { goto, useSearchBox } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { SearchInput, Select } from '@/ui/Form'
import { Page } from '@/ui/Page'
import { TreeDot } from './Compare'
import { iconOf, pageOf, tell, type Told } from './history'

/** What was done in every society, by whom, day by day. A name or a society can be tapped to see only that. */
export function OrgAudit() {
  const api = useApi()
  const client = useApiClient()
  const wide = useWide()
  const [params, setParams] = useSearchParams()
  const societyId = params.get('society') ?? undefined
  const who = params.get('who')
  const { text, setText, query: words } = useSearchBox()
  const societies = useQuery(api.org.admins.queryOptions())
  const trees = useMemo(() => new Map(societies.data?.map((s) => [s.societyId, s.tree])), [societies.data])
  const only = (part: { society?: string | null; who?: string | null }) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now)
        for (const [k, v] of Object.entries(part)) if (v) next.set(k, v)
        else next.delete(k)
        return next
      },
      { replace: true },
    )
  const input = { search: who ?? words, societyId }
  const { query, items, more, loadMore, loadingMore } = usePages('org', 'audit', input, (before) => client.org.audit.query({ ...input, before }), (e) => e.at)
  // Somebody looking for one person or one word wants every line of it.
  const days = useMemo(() => tell(who ? items.filter((e) => e.who === who) : items, !who && !words), [items, who, words])
  const looking = Boolean(who || words || societyId)
  return (
    <Page wide title="History" sub="Everything a manager might ask about later" actions={wide ? undefined : <TopActions />}>
      <div className="flex flex-wrap items-center gap-3">
        <Select aria-label="Society" value={societyId ?? ''} onChange={(e) => only({ society: e.target.value || null })} className="!w-auto max-w-full flex-1 basis-40 min-[900px]:flex-none">
          <option value="">All societies</option>
          {societies.data?.map((s) => <option key={s.societyId} value={s.societyId}>{s.society}</option>)}
        </Select>
        {who ? (
          <button type="button" onClick={() => only({ who: null })} className="inline-flex h-[3.125rem] min-w-0 items-center gap-2 rounded-control bg-ink pl-4 pr-3 font-[620] text-paper"><span className="truncate">Only {who}</span><X size={16} weight="bold" aria-label="Show everybody" /></button>
        ) : (
          <SearchInput value={text} onChange={setText} placeholder="A name, a flat or a word" className="min-w-0 flex-1 basis-52 min-[900px]:max-w-80" />
        )}
      </div>
      <Await
        query={query}
        skeleton={<SkeletonRows rows={8} />}
        isEmpty={() => !items.length}
        empty={
          <div className="card">
            <Empty icon={ClockCounterClockwise} title={looking ? 'Nothing like that' : 'Nothing has happened yet'} action={looking && <Button tone="slab" onClick={() => { setText(''); only({ society: null, who: null }) }}>Show everything</Button>}>
              {looking ? 'Try another name or another society.' : 'Every decision made in any society is written down here, in a sentence, with who made it.'}
            </Empty>
          </div>
        }
      >
        {() => (
          <div className="space-y-6 min-[900px]:space-y-9">
            {days.map((d) => (
              <section key={d.day} aria-label={fmtDayName(d.day)} className="min-[900px]:grid min-[900px]:grid-cols-[9.5rem_minmax(0,1fr)] min-[900px]:gap-6">
                <h2 className="mb-2 px-1 t-heading min-[900px]:sticky min-[900px]:top-[calc(5rem+var(--strip,0px))] min-[900px]:mb-0 min-[900px]:self-start min-[900px]:px-0 min-[900px]:pt-3">
                  {fmtDayName(d.day)}
                  {/^(Today|Yesterday)$/.test(fmtDayName(d.day)) && <span className="ml-2 font-[500] text-ink-3 min-[900px]:ml-0 min-[900px]:block t-label">{fmtDate(d.day, { weekday: true })}</span>}
                </h2>
                <ol className="card @container ruled overflow-clip">{d.lines.map((l) => <Line key={l.key} line={l} tree={l.entry.societyId ? trees.get(l.entry.societyId) : undefined} onSociety={societyId ? undefined : (id) => only({ society: id })} onWho={who ? undefined : (name) => only({ who: name })} />)}</ol>
              </section>
            ))}
            {more && <Button tone="slab" full busy={loadingMore} onClick={loadMore}>Show older</Button>}
          </div>
        )}
      </Await>
    </Page>
  )
}
const Sort = ({ icon: I }: { icon: Icon }) => <I size={19} weight="duotone" className="mt-0.5 shrink-0 text-ink-3 max-[699px]:hidden" aria-hidden />

/** Drawn like a line of the society's own history, with the society it happened in at the end. */
function Line({ line: l, tree, onSociety, onWho }: { line: Told; tree?: string; onSociety?: (id: string) => void; onWho?: (name: string) => void }) {
  const [open, setOpen] = useState(false)
  const e = l.entry
  const many = l.behind.length > 1
  const to = many ? null : pageOf(e)
  const [from, till] = [fmtTime(l.behind[l.behind.length - 1]!.at), fmtTime(e.at)]
  const named = l.text.startsWith(e.who)
  const rest = withPlates(named ? l.text.slice(e.who.length) : l.text)
  return (
    <li>
      {/* The link or the arrow reaches over the whole row. The names lie above it, because they lead somewhere else. */}
      <div className={cx('relative flex gap-3 px-4 py-3', (to || many) && 'transition-colors duration-100 hover:bg-slab/50 active:bg-slab')}>
        <span className="w-[4.25rem] shrink-0 pt-px t-label text-ink-3 t-num">{till}</span>
        <Sort icon={iconOf(e)} />
        <div className="min-w-0 flex-1 @min-[46rem]:flex @min-[46rem]:items-start @min-[46rem]:gap-6">
          <div className="min-w-0 flex-1">
            <p className="leading-snug [overflow-wrap:anywhere]">
              {named && (onWho && e.role !== 'Automatic' ? <button type="button" title={`Show only ${e.who}`} onClick={() => onWho(e.who)} className="relative z-[1] rounded font-[660] underline-offset-[3px] hover:text-enamel-text hover:underline">{e.who}</button> : <span className="font-[660]">{e.who}</span>)}
              {to ? <Link to={to} viewTransition onClick={() => goto('push')} className="after:absolute after:inset-0">{rest}</Link> : rest}
            </p>
            <p className="mt-0.5 t-small text-ink-3">{e.role}{many && from !== till && `, from ${from}`}</p>
          </div>
          {/* With one society chosen, every line would only repeat its name. */}
          {onSociety && (
            <p className="mt-1 flex min-w-0 shrink-0 t-small text-ink-2 @min-[46rem]:mt-0.5 @min-[46rem]:w-44">
              {e.societyId && e.society ? <button type="button" title={`Show only ${e.society}`} onClick={() => onSociety(e.societyId!)} className="relative z-[1] flex min-w-0 items-center gap-1.5 underline-offset-4 hover:underline">{tree && <TreeDot tree={tree} className="!size-2" />}<span className="truncate">{e.society}</span></button> : 'Head office'}
            </p>
          )}
        </div>
        {to && <CaretRight size={16} weight="bold" className="-mr-1 shrink-0 self-center text-ink-3" aria-hidden />}
        {many && (
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Fold these up' : `Show all ${l.behind.length}`} className="-mr-2.5 grid size-9 shrink-0 place-items-center self-center rounded-full text-ink-3 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-[-3px] focus-visible:after:outline-enamel-text">
            <CaretDown size={16} weight="bold" className={cx('transition-transform duration-150', open && 'rotate-180')} aria-hidden />
          </button>
        )}
        {!to && !many && <span className="-mr-1 w-4 shrink-0" />}
      </div>
      {open && (
        <ol className="border-t border-line bg-slab/35 py-1.5">
          {l.behind.map((b) => {
            const page = pageOf(b)
            const said = <><span className="w-[4.25rem] shrink-0 text-ink-3 t-num">{fmtTime(b.at)}</span><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{withPlates(b.summary.startsWith(b.who) ? b.summary.slice(b.who.length).trim() : b.summary)}</span></>
            return <li key={b.id}>{page ? <Link to={page} viewTransition onClick={() => goto('push')} className="flex gap-3 px-4 py-1.5 t-label hover:bg-slab/70">{said}</Link> : <span className="flex gap-3 px-4 py-1.5 t-label">{said}</span>}</li>
          })}
        </ol>
      )}
    </li>
  )
}
