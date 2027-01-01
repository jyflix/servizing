import { FileArrowUp, MagnifyingGlass } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { fmtPhone, fmtVehicle } from '@shared/format'
import { count } from '@shared/money'
import type { Light } from '@/art/light'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { arrowKeys } from '@/lib/keys'
import { useGo, useMorph, useParam, useSearchBox } from '@/lib/nav'
import { ButtonLink } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Chips, SearchInput } from '@/ui/Form'
import { Lamp } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Table, type Column } from '@/ui/Table'
import { buildingsOf, cellFor, Facade, faded, lamplight } from './Facade'
import { occupancyWords } from './words'

export type FlatLine = Out['people']['flats'][number]
type Lens = 'all' | 'lived' | 'vacant' | 'rented' | 'owing'

const inLens: Record<Exclude<Lens, 'owing'>, (f: FlatLine) => boolean> = { all: () => true, lived: (f) => f.occupancy !== 'vacant', vacant: (f) => f.occupancy === 'vacant', rented: (f) => f.occupancy === 'tenant' }
/** The flat opened last, from its window or its row, and how many rows there were. Coming back finds the same place, and the plate returns to where it came from. */
let opened: { id: string; window: boolean; rows: number } | null = null
/** From not yet due to long overdue. The words in the legend say the same. */
const OWES = ['', '#ffe08a', '#f7a41d', '#ea6a27', '#cf2f1c']

/** Every flat as a window in its own tower, and the same flats as a table. */
export function Flats() {
  const api = useApi()
  const me = useMe()
  const wide = useWide()
  const q = useQuery(api.people.flats.queryOptions())
  const lived = q.data?.filter(inLens.lived).length
  const importing = me.active.role === 'admin' || me.active.role === 'hq'
  const base = useBase()
  return (
    <Page title="Flats" sub={q.data ? `${count(q.data.length)} flats, ${count(lived ?? 0)} lived in` : undefined} wide actions={<>{importing && <ButtonLink to={`${base}/people/import`} tone="slab" icon={FileArrowUp}>{wide ? 'Import a sheet' : 'Import'}</ButtonLink>}<TopActions /></>}>
      <Await query={q} skeleton={<div className="space-y-6"><Skeleton className="h-12" /><Skeleton className="h-96 rounded-card" /></div>} empty={<Empty icon={MagnifyingGlass} title="No flats yet">Head office adds the towers when it opens a society.</Empty>}>
        {(flats) => <Building flats={flats} />}
      </Await>
    </Page>
  )
}

const widths = new Map<string, number>()
/** How wide this part of the page is. It starts from the width it had last time, so that a page somebody comes back to is as tall as it was at once, and the browser finds their place in it. */
export function useWidth(name: string) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(widths.get(name) ?? 0)
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => {
      widths.set(name, el.clientWidth)
      setWidth(el.clientWidth)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [name])
  return [ref, width] as const
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
/** What was typed, looked for in what is on screen, and at the server for families and cars the list does not show. */
function useFound(flats: readonly FlatLine[], text: string, typed: string) {
  const api = useApi()
  const far = useQuery(api.people.search.queryOptions({ query: typed }, { enabled: typed.length >= 2 }))
  return useMemo(() => {
    if (!text.trim()) return null
    const p = plain(text)
    const words = text.trim().toLowerCase()
    const found = new Map<string, string>()
    for (const f of flats) if ((p && plain(f.label).includes(p)) || f.primary?.name.toLowerCase().includes(words) || (p.length >= 4 && /^\d+$/.test(p) && f.primary?.phone?.includes(p))) found.set(f.id, '')
    if (typed === text.trim() && far.data) {
      for (const r of far.data.people) if (!found.has(r.unitId)) found.set(r.unitId, r.name)
      for (const v of far.data.vehicles) found.set(v.unitId, found.get(v.unitId) || fmtVehicle(v.number))
    }
    return found
  }, [flats, text, typed, far.data])
}

function Building({ flats }: { flats: FlatLine[] }) {
  const api = useApi()
  const me = useMe()
  const go = useGo()
  const base = useBase()
  const wide = useWide()
  const [box, width] = useWidth('flats')
  const [param, setParam] = useParam('show')
  const [chosen, setChosen] = useParam('tower')
  const { text, setText, query: typed } = useSearchBox()
  const [back] = useState(() => (document.documentElement.dataset.nav === 'pop' ? opened : null))
  const limit = Math.max(back?.rows ?? 0, wide ? 60 : 30)
  const [fromWindow, setFromWindow] = useState(back?.window ?? false)
  const open = (f: FlatLine, window: boolean) => {
    opened = { id: f.id, window, rows: box.current!.querySelectorAll('[data-flat]').length }
    setFromWindow(window)
    go(to(f))
  }
  const money = me.can('bill.view')
  const lens: Lens = param === 'lived' || param === 'vacant' || param === 'rented' || (param === 'owing' && money) ? param : 'all'
  const dues = useQuery(api.society.facade.queryOptions({ lens: 'dues' }, { enabled: money }))
  const found = useFound(flats, text, typed)
  const owes = useMemo(() => new Map(dues.data?.towers.flatMap((t) => t.flats.filter((f) => f.level > 0).map((f) => [f.id, f] as const)) ?? []), [dues.data])
  const fits = useCallback((f: FlatLine) => (lens === 'owing' ? owes.has(f.id) : inLens[lens](f)) && (!found || found.has(f.id)), [lens, owes, found])
  const towers = useMemo(() => buildingsOf(flats), [flats])
  const tower = towers.find((t) => t.id === chosen) ?? towers[0]!
  const shownTowers = useMemo(() => (wide ? towers : [tower]), [wide, towers, tower])
  const rows = flats.filter((f) => fits(f) && (wide || found || f.towerId === tower.id))
  const to = useCallback((f: { id: string }) => `${base}/people/${f.id}`, [base])

  const paint = useCallback((f: FlatLine, light: Light) => {
    const home = f.occupancy !== 'vacant'
    if (!fits(f)) return faded(light, home)
    if (lens === 'owing') return OWES[owes.get(f.id)?.level ?? 1]!
    return home ? lamplight(light) : false
  }, [fits, lens, owes])
  const say = useCallback((f: FlatLine) => {
    const who = f.primary?.livesHere ? f.primary.name : ''
    const state = f.occupancy === 'owner' ? (who ? '' : 'Lived in') : occupancyWords[f.occupancy]
    return [who, state, lens === 'owing' && owes.get(f.id)?.reason].filter(Boolean).join('. ')
  }, [lens, owes])

  const n = (l: Exclude<Lens, 'owing'>) => flats.filter(inLens[l]).length
  const chips: { value: Lens; label: string; count?: number }[] = [
    { value: 'all', label: 'All', count: flats.length }, { value: 'lived', label: 'Lived in', count: n('lived') }, { value: 'vacant', label: 'Vacant', count: n('vacant') }, { value: 'rented', label: 'Rented', count: n('rented') },
    ...(money ? [{ value: 'owing' as const, label: 'Owing', count: dues.data ? owes.size : undefined }] : []),
  ]
  // Tall towers stand beside the table, low ones above it: whichever gives the larger windows.
  const above = cellFor(towers, width, 430, 34)
  const besides = cellFor(towers, width * 0.47, 700, 34)
  const beside = wide && besides > above * 1.12
  const cell = wide ? Math.max(12, beside ? besides : above) : Math.max(34, cellFor(shownTowers, width - 26, 720, 50))

  const columns: Column<FlatLine>[] = [
    { key: 'flat', head: 'Flat', width: '7rem', phone: 'title', sort: (f) => f.tower.padStart(4) + String(f.floor).padStart(3, '0') + String(f.place).padStart(2, '0'), cell: (f) => <span data-flat={f.id} className="flex items-center gap-3"><RowPlate label={f.label} to={to(f)} off={fromWindow} />{!wide && <span className="min-w-0"><span className="block font-[640] [overflow-wrap:anywhere]">{f.primary?.livesHere ? f.primary.name : occupancyWords[f.occupancy]}</span>{f.primary && !f.primary.livesHere && <span className="block t-small font-[450] text-ink-2">{f.primary.name} owns it</span>}</span>}</span> },
    {
      key: 'who', head: 'Who lives here', phone: 'hide', sort: (f) => (f.primary?.livesHere ? f.primary.name : null),
      cell: (f) => {
        const other = found?.get(f.id)
        return (
          <span className="block">
            {f.primary?.livesHere ? <span className="font-[620]">{f.primary.name}</span> : <span className="text-ink-3">Nobody</span>}
            {f.primary && !f.primary.livesHere && <span className="block t-small text-ink-2">{f.primary.name} owns it</span>}
            {f.people > 1 && <span className="text-ink-2"> and {f.people - 1} more</span>}
            {other && <span className="block t-small text-enamel-text">Found: {other}</span>}
          </span>
        )
      },
    },
    { key: 'state', head: 'State', phone: wide ? undefined : 'hide', sort: (f) => f.occupancy, cell: (f) => <span className={cx('inline-flex items-center gap-2 whitespace-nowrap', f.occupancy === 'vacant' && 'text-ink-2')}><Lamp tone={f.occupancy === 'vacant' ? 'off' : f.occupancy === 'tenant' ? 'enamel' : 'go'} />{f.occupancy === 'owner' ? 'Owner' : occupancyWords[f.occupancy]}</span> },
    ...(lens === 'owing' ? [{ key: 'owes', head: 'Owes', sort: (f: FlatLine) => -(owes.get(f.id)?.level ?? 0), cell: (f: FlatLine) => <span className="inline-flex items-center gap-2"><span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: OWES[owes.get(f.id)?.level ?? 1] }} aria-hidden />{owes.get(f.id)?.reason}</span> }] : []),
    ...(beside && lens === 'owing' ? [] : [{ key: 'phone', head: 'Mobile', phone: 'end' as const, cell: (f: FlatLine) => <span className="whitespace-nowrap text-ink-2 t-num">{f.primary?.phone ? fmtPhone(f.primary.phone) : ''}</span> }]),
    ...(beside ? [] : [
      { key: 'app', head: 'App', room: 46 as const, phone: 'hide' as const, sort: (f: FlatLine) => Number(f.onApp), cell: (f: FlatLine) => <span className="text-ink-2">{f.occupancy === 'vacant' ? '' : f.onApp ? 'Uses it' : 'Not yet'}</span> },
      { key: 'size', head: 'Size', align: 'right' as const, phone: 'hide' as const, sort: (f: FlatLine) => f.areaSqft, cell: (f: FlatLine) => <span className="whitespace-nowrap text-ink-2">{f.layout}, {count(f.areaSqft)} sq ft</span> },
    ]),
  ]
  // The flat is fetched while the mouse button is still down, so that its page opens complete.
  const client = useQueryClient()
  useEffect(() => {
    const el = box.current!
    const press = (e: PointerEvent) => {
      const at = e.target as Element
      const id = at.getAttribute('data-id') ?? at.closest('tr')?.querySelector('[data-flat]')?.getAttribute('data-flat')
      if (id && e.pointerType === 'mouse') void client.prefetchQuery(api.people.flat.queryOptions({ unitId: id }))
    }
    el.addEventListener('pointerdown', press)
    return () => el.removeEventListener('pointerdown', press)
  }, [box, client, api])

  const picture = width > 0 && (
    <figure className="min-w-0">
      <Facade towers={shownTowers} paint={paint} say={say} cell={cell} numbers={!wide} to={to} start={wide && back?.window ? back.id : null} onPick={(f) => open(f, true)} className="rounded-card" />
      <Legend lens={lens} searching={Boolean(found)} dues={dues.data?.legend} />
    </figure>
  )
  return (
    <div ref={box} className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={text} onChange={setText} placeholder="Flat, name, phone or vehicle" autoFocus={wide} className="w-full min-[900px]:w-80" />
        <Chips<Lens> scroll className="min-w-0 max-w-full min-[900px]:mx-0 min-[900px]:px-0" label="Which flats" value={lens} onChange={(l) => setParam(l === 'all' ? null : l)} options={chips} />
      </div>
      {!wide && towers.length > 1 && !found && (
        <div role="tablist" aria-label="Tower" onKeyDown={arrowKeys} className="scroll-x -mx-4 -mt-[5px] flex gap-2 px-4 py-[5px]">
          {towers.map((t) => <button key={t.id} type="button" role="tab" aria-selected={t === tower} tabIndex={t === tower ? 0 : -1} onClick={() => setChosen(t.id)} className={cx('h-12 min-w-14 flex-1 rounded-2xl px-3 text-xl font-[780] [font-stretch:92%] active:scale-95', t === tower ? 'bg-ink text-paper' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}>{t.name}</button>)}
        </div>
      )}
      <div className={beside ? 'grid grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)] items-start gap-6' : 'space-y-5'}>
        {(wide || !found) && <div className={beside ? 'sticky top-[calc(5rem+var(--strip,0px))]' : ''}>{picture}</div>}
        {/* Who owes longest comes first when that is the question. */}
        <Table key={lens === 'owing' ? 'owing' : 'flats'} rows={rows} columns={columns} rowKey={(f) => f.id} onRow={(f) => open(f, false)} initialSort={{ key: lens === 'owing' ? 'owes' : 'flat', dir: 1 }} limit={limit} empty={<div className="card"><Empty compact icon={MagnifyingGlass} title={found ? 'No flat matches' : 'No flat like that'}>{found ? 'Try part of the name, or the last four digits of the phone or the number plate.' : undefined}</Empty></div>} />
      </div>
    </div>
  )
}

/** The plate that travels to the flat's own page, unless the window it was opened from does. */
export function RowPlate({ label, to, off, size }: { label: string; to: string; off?: boolean; size?: 's' | 'm' | 'l' }) {
  const morph = useMorph(to)
  return <Plate label={label} size={size} style={off ? undefined : morph} />
}

function Legend({ lens, searching, dues }: { lens: Lens; searching: boolean; dues?: Out['society']['facade']['legend'] }) {
  const key = (colour: string, words: string, edge?: boolean) => (
    <li key={words} className="flex items-center gap-2"><span className={cx('h-3.5 w-4 rounded-[3px]', edge && 'shadow-[inset_0_0_0_1px_rgb(0_0_0/0.25)]')} style={{ background: colour }} aria-hidden />{words}</li>
  )
  return (
    <figcaption className="mt-2.5 px-1">
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 t-small text-ink-2">
        {lens === 'owing' ? dues?.filter((l) => l.level > 0).map((l) => key(OWES[l.level]!, `${l.label}, ${l.flats}`)) : [key('#ffcf5e', 'Lit: someone lives here', true), key('#35507a', 'Dark: vacant'), ...(lens !== 'all' || searching ? [key('color-mix(in srgb, var(--slab-2) 80%, transparent)', 'Faded: not in this list')] : [])]}
      </ul>
    </figcaption>
  )
}
