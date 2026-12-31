import { MagnifyingGlass } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { fmtPhone } from '@shared/format'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useSettled } from '@/lib/hooks'
import { Spinner } from '@/ui/Button'
import { Input } from '@/ui/Form'
import { Plate } from '@/ui/Plate'

export interface FoundFlat {
  unitId: string
  unit: string
  who: string
}
interface Hit extends FoundFlat {
  key: string
  sub: string
}

/** `b904` or a name or a phone number. The first match is already chosen, so for most people it is type, Enter. */
export function FlatFinder({ onPick, autoFocus }: { onPick: (flat: FoundFlat) => void; autoFocus?: boolean }) {
  const api = useApi()
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const query = useSettled(text.trim(), 140)
  const list = useRef<HTMLDivElement>(null)
  const q = useQuery(api.people.search.queryOptions({ query }, { enabled: query.length >= 2, placeholderData: (before) => before }))
  const flats: Hit[] = (q.data?.flats ?? []).map((f) => ({ key: f.unitId, unitId: f.unitId, unit: f.unit, who: f.main ?? '', sub: f.main ? (f.occupancy === 'tenant' ? 'Rented' : 'Owner') : 'Nobody lives there' }))
  const people: Hit[] = (q.data?.people ?? []).filter((p) => !p.child).map((p) => ({ key: p.id, unitId: p.unitId, unit: p.unit, who: p.name, sub: [{ owner: 'Owner', tenant: 'Tenant', family: 'Family' }[p.relation], p.phone && fmtPhone(p.phone)].filter(Boolean).join(', ') }))
  const hits = query.length >= 2 ? [...flats, ...people].slice(0, 9) : []
  useEffect(() => setAt(0), [query])
  useEffect(() => list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }), [at])
  const pick = (h: Hit | undefined) => h && onPick({ unitId: h.unitId, unit: h.unit, who: h.who })
  return (
    <div>
      <Input
        icon={MagnifyingGlass}
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => setText(e.target.value)}
        placeholder="Flat, name or phone"
        aria-label="Find a flat by its number, a name or a phone number"
        role="combobox"
        aria-expanded={hits.length > 0}
        aria-controls="flat-hits"
        aria-activedescendant={hits[at] && `hit-${at}`}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        className="!h-16 text-xl font-[640]"
        end={q.isFetching ? <Spinner size={20} className="mr-3 text-ink-3" /> : undefined}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setAt((i) => Math.min(hits.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1))))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            // Typed faster than the search: wait for it to answer for what is really in the box.
            if (query === text.trim() && !q.isPlaceholderData) pick(hits[at])
          } else if (e.key === 'Escape') setText('')
        }}
      />
      {hits.length > 0 && (
        <div ref={list} id="flat-hits" role="listbox" aria-label="Matches" className="card ruled mt-2.5 overflow-clip">
          {hits.map((h, i) => (
            <button key={h.key} id={`hit-${i}`} type="button" role="option" aria-selected={i === at} tabIndex={-1} onMouseEnter={() => setAt(i)} onClick={() => pick(h)} className={cx('flex min-h-[3.75rem] w-full items-center gap-3.5 px-4 py-2.5 text-left', i === at && 'bg-enamel-soft')}>
              <Plate label={h.unit} />
              <span className="min-w-0"><span className="block truncate font-[620]">{h.who || 'Empty'}</span><span className="block truncate t-small text-ink-2">{h.sub}</span></span>
            </button>
          ))}
        </div>
      )}
      {query.length >= 2 && !q.isFetching && q.data && !hits.length && <p className="mt-4 px-1 text-ink-2">No flat or person matches "{query}". Try the flat number on its own, such as 904.</p>}
      {q.isError && <p className="mt-4 px-1 text-stop-text" role="alert">We could not search just now. Type it again in a moment.</p>}
    </div>
  )
}
