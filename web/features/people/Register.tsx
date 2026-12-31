import { Broom, MagnifyingGlass, Plus } from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { HELPER_KINDS } from '@shared/visits'
import { TopActions } from '@/app/Shell'
import { useApi, type Out } from '@/lib/api'
import { useWide } from '@/lib/hooks'
import { useParam, useSearchBox } from '@/lib/nav'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Chips, SearchInput, Select } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Table, type Column } from '@/ui/Table'
import { HelperFormSheet } from './HelperForm'
import { HelperPanel } from './HelperPanel'
import { PoliceCheck, useWhere } from './helperBits'
import { helperWords } from './words'

export type Helper = Out['helpers']['list']['items'][number]
type Lens = 'all' | 'inside' | 'unchecked' | 'blocked'

/** Everyone who works in people's homes: who they are, where they go, whether anyone has checked them, and where they are now. */
export function Register() {
  const api = useApi()
  const where = useWhere()
  const wide = useWide()
  const [id, setId] = useParam('id')
  const [check, setCheck] = useParam('check')
  const { text, setText, query: search } = useSearchBox()
  const [shown, show] = useParam('show')
  const [work, setKind] = useParam('kind')
  const kind = HELPER_KINDS.find((k) => k === work) ?? ''
  const [adding, setAdding] = useState(false)
  const everyone = useQuery(api.helpers.list.queryOptions({}))
  const q = useQuery(api.helpers.list.queryOptions({ search, ...(kind ? { kind } : {}) }, { placeholderData: keepPreviousData }))
  const open = id ?? check
  const picked = open ? (q.data?.items.find((h) => h.id === open) ?? everyone.data?.items.find((h) => h.id === open) ?? null) : null
  const all = everyone.data?.items ?? []
  const is: Record<Lens, (h: Helper) => boolean> = { all: () => true, inside: (h) => h.state === 'inside', unchecked: (h) => !h.verifiedOn && h.status === 'active', blocked: (h) => h.status === 'blocked' }
  const lens: Lens = shown && shown in is ? (shown as Lens) : 'all'
  const n = (l: Lens) => all.filter(is[l]).length

  const columns: Column<Helper>[] = [
    {
      key: 'name', head: 'Name', phone: 'title', sort: (h) => h.name,
      cell: (h) => (
        <span className="flex items-center gap-3">
          <Avatar name={h.name} photoId={h.photoId} size={40} />
          <span className="min-w-0"><span className="block font-[640] leading-snug">{h.name}</span><span className="block t-small text-ink-2">{helperWords[h.kind].en}</span></span>
        </span>
      ),
    },
    { key: 'flats', head: 'Works in', sort: (h) => h.flats.length, cell: (h) => <span className="flex flex-wrap gap-1">{h.flats.slice(0, 3).map((f) => <Plate key={f.unitId} label={f.unit} size="s" />)}{h.flats.length > 3 && <span className="self-center t-small text-ink-3">and {h.flats.length - 3} more</span>}{!h.flats.length && <span className="text-ink-3">No flat yet</span>}</span> },
    { key: 'now', head: 'Today', phone: 'end', sort: (h) => ({ inside: 0, left: 1, not_come: 2 })[h.state], cell: (h) => { if (h.status === 'blocked') return <Status tone="stop">Not allowed in</Status>; const w = where(h); return <Status tone={w.tone} live={w.live} bare className={h.state === 'inside' ? 'text-go-text' : 'text-ink-2'}>{w.text}</Status> } },
    { key: 'police', head: 'Police check', sort: (h) => h.verifiedOn ?? '', cell: (h) => <PoliceCheck on={h.verifiedOn} short className="t-label" /> },
    { key: 'rating', head: 'Rating', align: 'right', room: 46, sort: (h) => h.rating.average, phone: 'hide', cell: (h) => (h.rating.average !== null ? <span className="font-[640]">{h.rating.average.toFixed(1)}</span> : <span className="t-small text-ink-3">{h.rating.count ? `${h.rating.count} so far` : 'None'}</span>) },
    { key: 'code', head: 'Code', align: 'right', phone: 'hide', cell: (h) => <span className="font-[640]">{h.code.slice(0, 3)} {h.code.slice(3)}</span> },
  ]
  return (
    <Page title="House help" sub={everyone.data ? `${n('inside')} inside now, ${all.length}${everyone.data.more ? '+' : ''} registered` : undefined} wide actions={<><Button icon={Plus} size={wide ? 'm' : 's'} className="min-h-11" onClick={() => setAdding(true)}>{wide ? 'Register' : 'Add'}</Button><TopActions /></>}>
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={text} onChange={setText} placeholder="Name, flat, phone or card code" autoFocus={wide && !open} className="w-full min-[900px]:w-80" />
        <Chips<Lens> scroll className="min-[900px]:mx-0 min-[900px]:px-0" label="Show" value={lens} onChange={(l) => show(l === 'all' ? null : l)} options={[{ value: 'all', label: 'Everyone' }, { value: 'inside', label: 'Inside now', count: n('inside') }, { value: 'unchecked', label: 'No police check', count: n('unchecked') }, { value: 'blocked', label: 'Not allowed in', count: n('blocked') }]} />
        <Select aria-label="Kind of work" value={kind} onChange={(e) => setKind(e.target.value || null)} className="!h-11 !w-auto !min-w-44 min-[900px]:ml-auto">
          <option value="">All kinds of work</option>
          {HELPER_KINDS.map((k) => <option key={k} value={k}>{helperWords[k].en}</option>)}
        </Select>
      </div>
      <Await query={q} skeleton={<SkeletonRows rows={8} />}>
        {(d) => (
          <>
            <Table
              rows={d.items.filter(is[lens])}
              columns={columns}
              rowKey={(h) => h.id}
              selected={open}
              onRow={(h) => setId(h.id)}
              initialSort={{ key: 'name', dir: 1 }}
              empty={search || lens !== 'all' || kind ? <Empty compact icon={MagnifyingGlass} title={lens === 'blocked' && !search ? 'Nobody is stopped at the gate' : 'Nobody matches'} /> : <Empty icon={Broom} title="Nobody is registered yet" action={<Button icon={Plus} onClick={() => setAdding(true)}>Register the first</Button>}>Register the cooks, cleaners and drivers who come every day. Each gets a card with a code for the gate.</Empty>}
            />
            {d.more && <p className="px-1 t-label text-ink-2">The first 200 are shown. Search to find the others.</p>}
          </>
        )}
      </Await>
      <HelperPanel helper={picked} missing={Boolean(open) && !picked && everyone.isSuccess && q.isSuccess} onClose={() => (id ? setId(null) : setCheck(null))} />
      <HelperFormSheet open={adding} onClose={() => setAdding(false)} helper={null} />
    </Page>
  )
}
