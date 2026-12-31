import { CheckCircle, DownloadSimple, Eye } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { plural } from '@shared/money'
import { fmtAgo, fmtDate, fmtTime } from '@shared/time'
import { useApi, type Out } from '@/lib/api'
import { download } from '@/lib/download'
import { useWide } from '@/lib/hooks'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Lamp } from '@/ui/Lamp'
import { Plate } from '@/ui/Plate'
import { Segmented } from '@/ui/Segmented'
import { Row, Rows, Section } from '@/ui/Surface'
import { LitTowers, type Light, type LitTower } from './LitTowers'

type Stats = Out['community']['noticeStats']
type Person = Stats['people'][number]
type Tab = 'left' | 'done' | 'coming'
/** One flat, or one member of staff: whoever the office would ring. */
interface Group {
  key: string
  flat: boolean
  towerId: string | null
  people: Person[]
  light: Light
}

export function NoticeReaders({ noticeId }: { noticeId: string }) {
  const api = useApi()
  const stats = useQuery(api.community.noticeStats.queryOptions({ noticeId }))
  const flats = useQuery(api.gate.flats.queryOptions(undefined, { staleTime: 5 * 60_000 }))
  const shape = <div className="space-y-5"><Skeleton className="h-10 w-3/5" /><Skeleton className="h-[25rem] !rounded-card" /><Skeleton className="h-40 !rounded-card" /></div>
  // The towers and the list come together. One after the other, the list would jump down under the pointer.
  return <Await query={stats} skeleton={shape}>{(s) => (flats.isPending && s.notice.audience !== 'staff' ? shape : <Readers stats={s} flats={(s.notice.audience !== 'staff' && flats.data) || []} />)}</Await>
}

const readOf = (p: Person, ack: boolean) => (ack ? p.ackAt : p.readAt)

function Readers({ stats: s, flats }: { stats: Stats; flats: Out['gate']['flats'] }) {
  const n = s.notice
  const [tower, setTower] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('left')
  const [shown, setShown] = useState(40)
  const wide = useWide()
  const ack = n.needsAck

  const { groups, towers } = useMemo(() => {
    const by = new Map<string, Group>()
    const home = new Map(flats.flatMap((t) => t.flats.map((f) => [f.label, t.id] as const)))
    for (const p of s.people) {
      const towerId = home.get(p.place) ?? null
      const flat = towerId !== null
      const key = flat ? p.place : p.userId
      const g = by.get(key) ?? { key, flat, towerId, people: [], light: 'dark' as Light }
      g.people.push(p)
      if (readOf(p, ack)) g.light = 'lit'
      else if (p.readAt && g.light === 'dark') g.light = 'half'
      by.set(key, g)
    }
    const list = [...by.values()]
    const drawn = flats
      .filter((t) => !n.towerId || t.id === n.towerId)
      .map((t): LitTower => {
        const spot = new Map(t.flats.map((f) => [`${f.floor}-${f.place}`, by.get(f.label)?.light ?? ('none' as Light)]))
        const mine = list.filter((g) => g.towerId === t.id)
        return { id: t.id, name: t.name, floors: t.floors, perFloor: t.perFloor, light: (f, p) => spot.get(`${f}-${p}`) ?? 'none', words: `${mine.filter((g) => g.light === 'lit').length} of ${mine.length}` }
      })
    return { groups: list, towers: drawn }
  }, [s, flats, ack, n])

  const here = groups.filter((g) => !tower || g.towerId === tower)
  const lists: Record<Tab, Group[]> = { left: here.filter((g) => g.light !== 'lit'), done: here.filter((g) => g.light === 'lit'), coming: here.filter((g) => g.people.some((p) => p.answer)) }
  const list = lists[tab]
  const home = towers.length > 0
  const save = () =>
    download(
      `${n.title.slice(0, 50)}.csv`,
      [['Flat or job', 'Name', 'Mobile', 'Read', 'Confirmed', 'Coming', 'How many'], ...s.people.map((p) => [p.place, p.name, p.phone, p.readAt ? `${fmtDate(p.readAt)} ${fmtTime(p.readAt)}` : 'No', ack ? (p.ackAt ? `${fmtDate(p.ackAt)} ${fmtTime(p.ackAt)}` : 'No') : 'Not asked', p.answer ?? '', p.people || ''])]
        .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
        .join('\n'),
    )

  if (!s.reach) return <Empty icon={Eye} title="Nobody matches this notice">No one fits who it was sent to yet. Anyone who moves in later and fits will see it.</Empty>
  return (
    <div className="space-y-5">
      <p className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <Figure n={s.read} of={s.reach} words="have read it" lead />
        {ack && <Figure n={s.acknowledged} of={s.reach} words="have confirmed" />}
        {n.asksRsvp && <Figure n={s.coming} words={`coming${s.notComing ? `, ${s.notComing} not` : ''}`} />}
      </p>
      {home && (
        <LitTowers
          towers={towers}
          picked={tower}
          onPick={(id) => { setTower(id); setShown(40) }}
          legend={ack ? [{ light: 'lit', label: 'Confirmed' }, { light: 'half', label: 'Read, not confirmed' }, { light: 'dark', label: 'Not read' }] : [{ light: 'lit', label: 'Someone there has read it' }, { light: 'dark', label: 'Not read' }]}
        />
      )}
      <Section
        title={tower ? `Tower ${towers.find((x) => x.id === tower)?.name}` : home ? 'Flat by flat' : 'One by one'}
        action={<Button size="s" tone="ghost" icon={DownloadSimple} onClick={save}>Save the list</Button>}
      >
        <Segmented<Tab>
          label="Which ones"
          value={tab}
          onChange={(v) => { setTab(v); setShown(40) }}
          options={[{ value: 'left', label: !wide ? 'Not yet' : ack ? 'Still to confirm' : 'Still to read', count: lists.left.length }, { value: 'done', label: ack ? 'Confirmed' : 'Read', count: lists.done.length }, ...(n.asksRsvp ? [{ value: 'coming' as const, label: 'Answered', count: lists.coming.length }] : [])]}
          className="mb-3"
        />
        {list.length ? (
          <Rows>
            {list.slice(0, shown).map((g) => <GroupRow key={g.key} group={g} ack={ack} tab={tab} />)}
            {list.length > shown && <li><button type="button" onClick={() => setShown(shown + 60)} className="w-full py-4 text-center font-[640] text-enamel-text hover:bg-slab/50">Show {Math.min(60, list.length - shown)} more of {list.length}</button></li>}
          </Rows>
        ) : (
          <div className="card"><Empty compact icon={CheckCircle} title={tab === 'left' ? (ack ? 'Everyone has confirmed' : 'Everyone has read it') : tab === 'done' ? 'Nobody yet' : 'No answers yet'} /></div>
        )}
        {s.more && <p className="mt-3 text-ink-3 t-small">The first 500 people are listed. The counts above cover everyone.</p>}
      </Section>
    </div>
  )
}

const Figure = ({ n, of, words, lead }: { n: number; of?: number; words: string; lead?: boolean }) => (
  <span>
    <span className={lead ? 'text-[2.5rem] t-figure t-num' : 'text-[1.625rem] t-figure t-num'}>{n}</span>{' '}
    <span className="ml-0.5 text-ink-2">{of !== undefined && `of ${of} `}{words}</span>
  </span>
)

function GroupRow({ group: g, ack, tab }: { group: Group; ack: boolean; tab: Tab }) {
  const names = g.people.map((p) => p.name)
  const latest = g.people.map((p) => readOf(p, ack) ?? p.readAt).filter((d) => d !== null).sort((a, b) => a.getTime() - b.getTime())[0]
  const coming = g.people.reduce((k, p) => k + p.people, 0)
  // Whoever in the flat has not done it is the one to ring.
  const ring = g.people.find((p) => !readOf(p, ack)) ?? g.people[0]!
  return (
    <Row
      lead={g.flat ? <span className="w-[2.9rem] text-center"><Plate label={g.key} size="s" /></span> : <Avatar name={names[0]!} size={34} />}
      title={names.length > 2 ? `${names[0]}, ${names[1]} and ${plural(names.length - 2, 'other')}` : names.join(', ')}
      sub={
        tab === 'coming' ? (coming ? `Coming, ${plural(coming, 'person', 'people')}` : 'Not coming')
          : g.light === 'lit' ? `${ack ? 'Confirmed' : 'Read'} ${fmtAgo(latest!)}`
            : g.light === 'half' ? <span className="flex items-center gap-1.5"><Lamp tone="enamel" />Read {fmtAgo(latest!)}, not confirmed</span>
              : g.flat ? 'Not opened yet' : `${g.people[0]!.place}. Not opened yet`
      }
      end={tab === 'left' ? <CallButton phone={ring.phone} name={ring.name} /> : undefined}
    />
  )
}
