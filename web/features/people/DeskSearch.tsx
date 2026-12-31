import { House, MagnifyingGlass, User, X } from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useId, useMemo, useState, type Ref } from 'react'
import { fmtPhone, fmtVehicle } from '@shared/format'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useSettled } from '@/lib/hooks'
import { Spinner } from '@/ui/Button'
import { Plate } from '@/ui/Plate'
import { vehicleIcon } from './plates'
import { occupancyWords, relationWords } from './words'

export interface Hit {
  unitId: string
  unit: string
  personId?: string
}
interface Line extends Hit {
  key: string
  group: 'Flats' | 'People' | 'Vehicles'
  icon: typeof House
  title: string
  sub: string
}
const PER_GROUP = 6
/** Whoever is most likely to be on the line comes first. Children do not ring the desk. */
const CALLS = { owner: 0, tenant: 0, family: 1 } as const

/** One box for everything a caller might say first: a flat, a name, a number, a number plate. */
export function DeskSearch({ onPick, autoFocus, ref }: { onPick: (h: Hit) => void; autoFocus?: boolean; ref: Ref<HTMLInputElement> }) {
  const api = useApi()
  const id = useId()
  const [text, setText] = useState('')
  const [on, setOn] = useState(0)
  const query = useSettled(text.trim(), 120)
  const live = query.length >= 2
  const q = useQuery(api.people.search.queryOptions({ query }, { enabled: live, placeholderData: keepPreviousData, staleTime: 10_000 }))
  const typing = text.trim() !== query || (live && q.isFetching)
  const lines = useMemo(() => {
    if (!live || !q.data) return []
    const flats: Line[] = q.data.flats.slice(0, PER_GROUP).map((f) => ({ key: `f${f.unitId}`, group: 'Flats', icon: House, unitId: f.unitId, unit: f.unit, title: f.main ?? occupancyWords[f.occupancy], sub: f.main ? occupancyWords[f.occupancy] : `Tower ${f.tower}` }))
    const people: Line[] = q.data.people.toSorted((a, b) => Number(a.child) - Number(b.child) || CALLS[a.relation] - CALLS[b.relation]).slice(0, PER_GROUP).map((p) => ({ key: `p${p.id}`, group: 'People', icon: User, unitId: p.unitId, unit: p.unit, personId: p.id, title: p.name, sub: [p.child ? 'Child' : relationWords[p.relation].en, !p.livesHere && 'lives elsewhere', p.phone && fmtPhone(p.phone)].filter(Boolean).join(', ') }))
    const cars: Line[] = q.data.vehicles.slice(0, PER_GROUP).map((v) => ({ key: `v${v.id}`, group: 'Vehicles', icon: vehicleIcon[v.kind], unitId: v.unitId, unit: v.unit, title: fmtVehicle(v.number), sub: [v.colour, v.model, v.slot && `parking ${v.slot}`].filter(Boolean).join(' ') }))
    // What was typed says what it most likely is: "b 9" a flat, a long number a phone, a word a name.
    const flat = /^[a-z]{0,3}[\s-]?\d{1,4}$/i.test(query)
    return flat ? [...flats, ...cars, ...people] : [...people, ...cars, ...flats]
  }, [q.data, live, query])
  const at = Math.min(on, Math.max(0, lines.length - 1))
  const pick = (l: Line | undefined) => {
    if (!l) return
    setText('')
    setOn(0)
    onPick(l)
  }
  const list = `${id}-list`
  return (
    <div className="relative" role="search">
      <div className="relative">
        <MagnifyingGlass size={28} weight="bold" className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-ink-3 max-[619px]:left-4 max-[619px]:size-6" aria-hidden />
        <input
          ref={ref}
          value={text}
          autoFocus={autoFocus}
          type="search"
          role="combobox"
          aria-expanded={lines.length > 0}
          aria-controls={list}
          aria-activedescendant={lines.length ? `${id}-${at}` : undefined}
          aria-autocomplete="list"
          aria-label="Find a flat, a name, a phone or a vehicle"
          placeholder="Flat, name, phone or vehicle"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => { setText(e.target.value); setOn(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              if (!lines.length) return
              e.preventDefault()
              setOn((at + (e.key === 'ArrowDown' ? 1 : lines.length - 1)) % lines.length)
            } else if (e.key === 'Enter') {
              e.preventDefault()
              pick(lines[at])
            } else if (e.key === 'Escape' && text) {
              e.stopPropagation()
              setText('')
            }
          }}
          className={cx(text ? 'pr-16' : 'pr-16 max-[619px]:pr-4', 'h-[4.5rem] w-full rounded-[1.375rem] bg-card pl-16 text-[1.375rem] font-[600] max-[619px]:h-16 max-[619px]:pl-[3.25rem] max-[619px]:text-[1.125rem] text-ink shadow-[inset_0_0_0_1.5px_var(--slab-2),var(--shadow-lift)] outline-none placeholder:font-[480] placeholder:text-ink-3 focus:shadow-[inset_0_0_0_3px_var(--enamel-text),var(--shadow-lift)] [&::-webkit-search-cancel-button]:hidden')}
        />
        <span className="absolute right-4 top-1/2 grid -translate-y-1/2 place-items-center text-ink-3">
          {typing && live ? <Spinner size={24} /> : text ? <button type="button" aria-label="Clear" onClick={() => setText('')} className="grid size-11 place-items-center rounded-full hover:bg-slab"><X size={20} weight="bold" /></button> : <kbd className="hidden rounded-lg bg-slab px-2.5 py-1 font-sans font-[640] min-[900px]:block" title="Press / to search from anywhere">/</kbd>}
        </span>
      </div>
      {text.trim().length > 0 && (
        <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-card bg-raised shadow-lift">
          {lines.length > 0 ? (
            <div id={list} role="listbox" aria-label="Found" className="max-h-[min(30rem,60dvh)] overflow-y-auto p-2">
              {lines.map((l, i) => (
                <div key={l.key} role="presentation">
                  {lines[i - 1]?.group !== l.group && <p className="px-3 pb-1 pt-2 t-small text-ink-3">{l.group}</p>}
                  <button
                    id={`${id}-${i}`}
                    ref={i === at ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={i === at}
                    onPointerMove={() => i !== at && setOn(i)}
                    onClick={() => pick(l)}
                    className={cx('flex min-h-[3.25rem] w-full items-center gap-3.5 rounded-xl px-3 py-1.5 text-left', i === at && 'bg-enamel-soft')}
                  >
                    <span className="flex w-[5.25rem] shrink-0"><Plate label={l.unit} /></span>
                    <l.icon size={20} weight="duotone" className="shrink-0 text-ink-3" aria-hidden />
                    <span className="min-w-0 flex-1"><span className="block truncate font-[640]"><Marked text={l.title} part={query} /></span><span className="block truncate t-small text-ink-2">{l.sub}</span></span>
                    {i === at && <kbd className="hidden rounded-md bg-card px-2 py-0.5 font-sans t-small font-[640] text-ink-2 min-[900px]:block">Enter</kbd>}
                  </button>
                </div>
              ))}
              {q.data?.more && <p className="px-3 py-2 t-small text-ink-3">There are more. Type another letter or two.</p>}
            </div>
          ) : (
            <p className="px-5 py-4 text-ink-2" role="status">{!live ? 'Type one more letter.' : typing ? 'Looking' : `Nothing found for “${query}”. Try part of the name, or the last four digits.`}</p>
          )}
        </div>
      )}
    </div>
  )
}

function Marked({ text, part }: { text: string; part: string }) {
  const i = text.toLowerCase().indexOf(part.toLowerCase())
  if (i < 0) return text
  return <>{text.slice(0, i)}<mark className="bg-transparent text-enamel-text">{text.slice(i, i + part.length)}</mark>{text.slice(i + part.length)}</>
}
