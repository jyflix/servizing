import { Archive, Megaphone, NotePencil, PushPin } from '@phosphor-icons/react'
import { daysBetween, fmtDate, fmtDayName, fmtTime, istDay, istMinutes } from '@shared/time'
import { TopActions } from '@/app/Shell'
import { useApiClient, usePages, type Out } from '@/lib/api'
import { useWide } from '@/lib/hooks'
import { useGo, useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Segmented } from '@/ui/Segmented'
import { Table, type Column } from '@/ui/Table'
import { noticeFace, sentTo, useHere } from './words'

type Item = Out['community']['notices']['items'][number]
const english = (en: string) => en

/** `After Sun, 17 Jan` when a notice comes down at midnight, or the hour when it was given one. */
function comesDown(at: Date | null): string {
  if (!at) return 'Stays up'
  const last = new Date(at.getTime() - 1)
  const year = Math.abs(daysBetween(istDay(), istDay(last))) > 300
  return istMinutes(at) === 0 ? `After ${fmtDate(last, { weekday: true, year })}` : `${fmtDate(at, { weekday: true, year })}, ${fmtTime(at)}`
}

const Title = ({ n }: { n: Item }) => {
  const face = noticeFace[n.kind]
  return (
    <span className="flex items-start gap-3 min-[900px]:min-w-52">
      <face.icon size={22} weight="duotone" className={`mt-0.5 shrink-0 ${n.kind === 'urgent' ? 'text-stop-text' : 'text-ink-3'}`} aria-label={face.en} />
      <span className="min-w-0">
        <span className="block font-[640] leading-snug [overflow-wrap:anywhere]">{n.title}{n.pinned && <PushPin size={14} weight="fill" className="ml-1.5 inline text-ink-3" aria-label="Kept at the top" />}</span>
        <span className="mt-0.5 line-clamp-1 max-w-[34rem] font-[450] text-ink-3 t-small [overflow-wrap:anywhere]">{n.body.replace(/\s+/g, ' ')}</span>
      </span>
    </span>
  )
}
/** A count, or nothing at all where the question was never asked. */
const Count = ({ n, asked, strong }: { n: number | undefined; asked: boolean; strong?: boolean }) => (asked ? <span className={strong ? 'font-[680]' : undefined}>{n ?? 0}</span> : <span className="sr-only">not asked</span>)

const columns = (past: boolean): Column<Item>[] => [
  { key: 'title', head: 'Notice', phone: 'title', cell: (n) => <Title n={n} /> },
  { key: 'to', head: 'For', room: 46, cell: (n) => <span className="whitespace-nowrap">{sentTo(n, english)}</span> },
  { key: 'up', head: 'Put up', room: 60, sort: (n) => n.createdAt.getTime(), cell: (n) => <span className="whitespace-nowrap">{fmtDayName(n.createdAt)}<span className="block text-ink-3 t-small max-[899px]:hidden">{n.fromHeadOffice ? 'Head office' : n.by}</span></span> },
  { key: 'read', head: 'Read by', align: 'right', sort: (n) => n.counts?.read ?? 0, cell: (n) => <><span className="min-[900px]:hidden">Read by </span><Count n={n.counts?.read} asked strong /></> },
  { key: 'ack', head: 'Confirmed', align: 'right', phone: 'hide', sort: (n) => (n.needsAck ? (n.counts?.acknowledged ?? 0) : -1), cell: (n) => <Count n={n.counts?.acknowledged} asked={n.needsAck} /> },
  { key: 'coming', head: 'Coming', align: 'right', phone: 'hide', sort: (n) => (n.asksRsvp ? (n.counts?.coming ?? 0) : -1), cell: (n) => <Count n={n.counts?.coming} asked={n.asksRsvp} /> },
  { key: 'down', head: past ? 'Came down' : 'Comes down', phone: 'hide', cell: (n) => <span className="whitespace-nowrap text-ink-2">{comesDown(n.expiresAt)}</span> },
]
const up = columns(false)
const over = columns(true)

/** The office's side of the board: what is up, who it went to, and whether people have read it. */
export function NoticeDesk() {
  const client = useApiClient()
  const go = useGo()
  const here = useHere()
  const wide = useWide()
  const [view, setView] = useParam('view')
  const past = view === 'past'
  const asked = past ? ('archive' as const) : ('all' as const)
  const { query, items, more, loadMore, loadingMore } = usePages('community', 'notices', { view: asked }, (before) => client.community.notices.query({ view: asked, before }), (n) => n.createdAt)
  const write = <Button icon={NotePencil} full={!wide} size={wide ? 'm' : 'l'} onClick={() => go(`${here}/notices?new=1`)}>Write a notice</Button>
  // An empty board has the button in its middle, and one is enough.
  const bare = query.isSuccess && !items.length && !past
  return (
    <Page wide title="Notices" actions={wide ? !bare && write : <TopActions />}>
      {!wide && items.length > 0 && write}
      <Segmented label="Which notices" className="max-w-sm" value={past ? 'past' : 'up'} onChange={(v) => setView(v === 'past' ? 'past' : null)} options={[{ value: 'up', label: 'On the board' }, { value: 'past', label: 'Past' }]} />
      <Await
        query={query}
        isEmpty={() => !items.length}
        empty={past ? <Empty icon={Archive} title="No past notices">Notices come here when their last day is over. You can use one again as a new notice.</Empty> : <Empty icon={Megaphone} title="The board is empty" action={write}>Everyone the notice is for gets an alert, and you can see who has read it.</Empty>}
      >
        {() => (
          <div className="space-y-4">
            <Table rows={items} columns={past ? over : up} rowKey={(n) => n.id} onRow={(n) => go(`${here}/notices/${n.id}`)} />
            {more && <Button tone="slab" full busy={loadingMore} onClick={loadMore}>Show older</Button>}
          </div>
        )}
      </Await>
    </Page>
  )
}
