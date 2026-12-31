import { ClockCounterClockwise } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router'
import { fmtDate, fmtTime } from '@shared/time'
import type { Light } from '@/art/light'
import { useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi, type Out } from '@/lib/api'
import { useNow, useStored, useWide } from '@/lib/hooks'
import { Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Section } from '@/ui/Surface'
import { CallCard } from './CallCard'
import { DeskSearch, type Hit } from './DeskSearch'
import { cellFor, Facade, mix } from './Facade'
import { useWidth } from './Flats'
import { Waiting } from './Waiting'

interface Seen {
  unitId: string
  unit: string
}

/** The phone rings. Type what you hear, press Enter, and the flat is in front of you before they have finished the sentence. */
export function DeskHome() {
  const wide = useWide()
  const society = useSociety()
  const now = useNow(30_000)
  // Both at once: the flat, and which of its people is on the line.
  const [params, setParams] = useSearchParams()
  const flat = params.get('flat')
  const who = params.get('who')
  const show = useCallback((unitId: string | null, personId?: string) => setParams(unitId ? { flat: unitId, ...(personId ? { who: personId } : {}) } : {}, { replace: true }), [setParams])
  const [seen, setSeen] = useStored<Seen[]>(`desk-calls-${society.id}`, [])
  const search = useRef<HTMLInputElement>(null)

  const pick = (h: Hit) => {
    setSeen([{ unitId: h.unitId, unit: h.unit }, ...seen.filter((s) => s.unitId !== h.unitId)].slice(0, 8))
    show(h.unitId, h.personId)
  }
  const close = useCallback(() => {
    show(null)
    search.current?.focus()
  }, [show])

  // A new call must not need the mouse: typing anywhere goes to the search box.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || el.matches('input, textarea, select')) return
      if (e.key === 'Escape' && flat) close()
      else if (e.key === '/') { e.preventDefault(); search.current?.focus() } else if (/^[\p{L}\p{N}]$/u.test(e.key)) search.current?.focus()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [flat, close])

  return (
    <Page wide title="Front desk" sub={`${fmtDate(now, { weekday: true })}, ${fmtTime(now)}`} actions={<TopActions />}>
      <div className="grid items-start gap-6 min-[1100px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <DeskSearch ref={search} onPick={pick} autoFocus={wide && !flat} />
          {flat ? <CallCard key={flat} unitId={flat} who={who} onClose={close} /> : <Idle seen={seen} onPick={(s) => show(s.unitId)} />}
        </div>
        <Waiting />
      </div>
    </Page>
  )
}

/** Between calls: the flats just spoken to, and the ones most likely to ring, because something there is still open. */
function Idle({ seen, onPick }: { seen: Seen[]; onPick: (s: { unitId: string }) => void }) {
  const api = useApi()
  const [box, width] = useWidth('desk')
  const q = useQuery(api.society.facade.queryOptions({ lens: 'complaints' }))
  const flats = useQuery(api.people.flats.queryOptions())
  const who = (unitId: string) => flats.data?.find((f) => f.id === unitId)?.primary?.name ?? 'Vacant'
  type Window = Out['society']['facade']['towers'][number]['flats'][number]
  const towers = useMemo(() => q.data?.towers ?? [], [q.data])
  const paint = useCallback((f: Window, light: Light) => ['', '#ffd66b', '#ffb52e', '#e8552b', '#d3221a'][f.level] || mix(light.wall, light.glass, light.dark ? 0.34 : 0.3), [])
  const say = useCallback((f: Window) => f.reason, [])
  const open = towers.reduce((n, t) => n + t.flats.filter((f) => f.level > 0).length, 0)
  const late = towers.reduce((n, t) => n + t.flats.filter((f) => f.level > 2).length, 0)
  return (
    <div ref={box} className="space-y-6">
      {seen.length > 0 && (
        <Section title={<span className="flex items-center gap-2 text-ink-2"><ClockCounterClockwise size={20} weight="bold" aria-hidden />Last calls</span>}>
          <ul className="flex flex-wrap gap-2">
            {seen.map((s) => <li key={s.unitId}><button type="button" onClick={() => onPick(s)} className="flex min-h-12 items-center gap-2.5 rounded-control bg-card py-1.5 pl-2 pr-3.5 font-[580] shadow-[inset_0_0_0_1px_var(--line)] transition-transform duration-100 active:scale-[0.98]"><Plate label={s.unit} size="s" />{flats.data && who(s.unitId)}</button></li>)}
          </ul>
        </Section>
      )}
      <Section title={open ? 'Who may ring today' : 'All quiet'}>
        {width > 0 && towers.length ? (
          <figure>
            <Facade towers={towers} paint={paint} say={say} onPick={(f) => onPick({ unitId: f.id })} cell={Math.max(11, cellFor(towers, width, 380, 28))} className="rounded-card" />
            <figcaption className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 px-1 t-small text-ink-2">
              {open ? (
                <>
                  <span className="flex items-center gap-2"><span className="h-3.5 w-4 rounded-[3px] bg-[#ffc04a]" aria-hidden />{open - late} with something open</span>
                  <span className="flex items-center gap-2"><span className="h-3.5 w-4 rounded-[3px] bg-[#e8552b]" aria-hidden />{late} past the promised time</span>
                  <span>Pick a window to open the flat.</span>
                </>
              ) : 'No flat has an open complaint. Pick a window to open the flat.'}
            </figcaption>
          </figure>
        ) : (
          <Skeleton className="h-80 rounded-card" />
        )}
      </Section>
    </div>
  )
}
