import { CaretDown, CaretRight, ClockCounterClockwise, X, type Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { fmtDate, fmtDayName, fmtTime } from '@shared/time'
import { TopActions } from '@/app/Shell'
import { useApi, useApiClient, usePages } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useSettled, useWide } from '@/lib/hooks'
import { goto } from '@/lib/nav'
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
  const [text, setText] = useState('')
  const words = useSettled(text.trim())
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
              <section key={d.day} aria-label={fmtDayName(d.day)} className="min-[900px]:grid min-[900px]:grid-cols-[8.5rem_minmax(0,1fr)] min-[900px]:gap-6">
                <h2 className="mb-2 px-1 t-heading min-[900px]:sticky min-[900px]:top-[calc(5rem+var(--strip,0px))] min-[900px]:mb-0 min-[900px]:self-start min-[900px]:px-0 min-[900px]:pt-3">
                  {fmtDayName(d.day)}
                  {/^(Today|Yesterday)$/.test(fmtDayName(d.day)) && <span className="ml-2 font-[500] text-ink-3 min-[900px]:ml-0 min-[900px]:block t-label">{fmtDate(d.day, { weekday: true })}</span>}
                </h2>
                <ol className="card ruled overflow-clip">{d.lines.map((l) => <Line key={l.key} line={l} tree={l.entry.societyId ? trees.get(l.entry.societyId) : undefined} onSociety={societyId ? undefined : (id) => only({ society: id })} onWho={who ? undefined : (name) => only({ who: name })} />)}</ol>
              </section>
            ))}
            {more && <Button tone="slab" full busy={loadingMore} onClick={loadMore}>Show older</Button>}
          </div>
        )}
      </Await>
    </Page>
  )
}
const Sort = ({ icon: I }: { icon: Icon }) => <I size={20} weight="duotone" aria-hidden className="mt-0.5 shrink-0 text-ink-3" />

function Line({ line: l, tree, onSociety, onWho }: { line: Told; tree?: string; onSociety?: (id: string) => void; onWho?: (name: string) => void }) {
  const [open, setOpen] = useState(false)
  const e = l.entry
  const to = l.behind.length === 1 ? pageOf(e) : null
  const named = l.text.startsWith(e.who)
  const rest = named ? l.text.slice(e.who.length) : l.text
  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-3">
        <Sort icon={iconOf(e.action)} />
        <div className="min-w-0 flex-1 min-[900px]:flex min-[900px]:items-start min-[900px]:gap-6">
          <p className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">
            {named && (onWho && e.role !== 'Automatic' ? <button type="button" title={`${e.role}. Show only ${e.who}`} onClick={() => onWho(e.who)} className="font-[680] underline-offset-4 hover:underline">{e.who}</button> : <span className="font-[680]">{e.who}</span>)}
            {to ? <Link to={to} viewTransition onClick={() => goto('push')} className="underline-offset-4 hover:underline">{rest}<CaretRight size={12} weight="bold" className="ml-1 inline text-ink-3" aria-hidden /></Link> : rest}
            {l.behind.length > 1 && (
              <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="ml-2 inline-flex items-center gap-1 rounded-md t-label font-[640] text-enamel-text hover:underline">
                {open ? 'Hide' : 'Show them'}
                <CaretDown size={12} weight="bold" aria-hidden className={cx('transition-transform duration-150', open && 'rotate-180')} />
              </button>
            )}
          </p>
          <p className="mt-1 flex shrink-0 items-center gap-3 t-small text-ink-2 min-[900px]:mt-0.5 min-[900px]:w-[16.5rem] min-[900px]:justify-between">
            {e.societyId && e.society ? (
              onSociety ? <button type="button" title={`Show only ${e.society}`} onClick={() => onSociety(e.societyId!)} className="flex min-w-0 items-center gap-1.5 underline-offset-4 hover:underline">{tree && <TreeDot tree={tree} className="!size-2" />}<span className="truncate">{e.society}</span></button> : <span className="truncate">{e.society}</span>
            ) : <span>Head office</span>}
            <span className="shrink-0 t-num">{l.behind.length > 1 ? `${fmtTime(l.behind[l.behind.length - 1]!.at)} to ${fmtTime(e.at)}` : fmtTime(e.at)}</span>
          </p>
        </div>
      </div>
      {open && (
        <ol className="mt-2 space-y-1.5 border-l-2 border-slab-2 pl-4 ml-[0.55rem]">
          {l.behind.map((b) => <li key={b.id} className="flex gap-3 t-label"><span className="w-[4.5rem] shrink-0 text-ink-3 t-num">{fmtTime(b.at)}</span><span className="min-w-0 text-ink-2 [overflow-wrap:anywhere]">{b.summary}</span></li>)}
        </ol>
      )}
    </li>
  )
}
