import { useQuery } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { useParams } from 'react-router'
import type { Light } from '@/art/light'
import { count } from '@shared/money'
import { fmtDate } from '@shared/time'
import { useBase } from '@/app/base'
import { TopActions } from '@/app/Shell'
import { useApi, type Out } from '@/lib/api'
import { useWide } from '@/lib/hooks'
import { useGo, useMorph } from '@/lib/nav'
import { Await, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { buildingsOf, Facade, facadeHeight, lamplight } from './Facade'
import { FlatActions } from './FlatActions'
import { FlatHistory } from './FlatHistory'
import { FlatPeople } from './FlatPeople'
import { Comings, Details, Dues, HouseHelp, OpenComplaints, Permits, Vehicles } from './FlatSide'
import type { FlatLine } from './Flats'
import { floorWords, occupancyWords } from './words'

export type Flat = Out['people']['flat']
const english = (en: string) => en

/** One flat in full. People first, because that is what callers ask about, and money and history beside them. */
export function FlatPage() {
  const { id = '' } = useParams()
  const api = useApi()
  const base = useBase()
  const q = useQuery(api.people.flat.queryOptions({ unitId: id }))
  const list = useQuery(api.people.flats.queryOptions())
  const line = list.data?.find((f) => f.id === id)
  return (
    <Page back={`${base}/people`} title={<span className="sr-only">{q.data?.label ?? line?.label ?? 'Flat'}</span>} actions={<TopActions />} wide className="-mt-2">
      <Head id={id} flat={q.data} line={line} all={list.data} />
      <Await query={q} skeleton={<div className="grid gap-6 min-[1000px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"><SkeletonRows rows={5} /><Skeleton className="h-72 rounded-card" /></div>}>
        {(flat) => (
          <div className="grid items-start gap-6 min-[1000px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-7">
              <FlatPeople flat={flat} />
              <OpenComplaints flat={flat} />
              <div className="max-[999px]:hidden"><FlatHistory flat={flat} /></div>
            </div>
            <div className="min-w-0 space-y-7">
              <Dues flat={flat} />
              <Vehicles flat={flat} />
              <HouseHelp flat={flat} />
              <Comings flat={flat} />
              <Permits flat={flat} />
              <Details flat={flat} />
            </div>
            <div className="min-w-0 min-[1000px]:hidden"><FlatHistory flat={flat} /></div>
          </div>
        )}
      </Await>
    </Page>
  )
}

/** The plate off the door, where the flat is in its tower, and the things people ask the desk to do. */
function Head({ id, flat, line, all }: { id: string; flat?: Flat; line?: FlatLine; all?: FlatLine[] }) {
  const base = useBase()
  const go = useGo()
  const wide = useWide()
  const morph = useMorph(`${base}/people/${id}`)
  const f = flat ?? line
  const tower = useMemo(() => (all && line ? buildingsOf(all.filter((x) => x.towerId === line.towerId)) : null), [all, line])
  const paint = useCallback((x: FlatLine, light: Light) => (x.occupancy === 'vacant' ? false : lamplight(light)), [])
  const say = useCallback((x: FlatLine) => (x.primary?.livesHere ? x.primary.name : occupancyWords[x.occupancy]), [])
  if (!f) return <Skeleton className="h-44 rounded-card" />
  const floors = tower?.[0]?.floors ?? 10
  const cell = Math.min(17, 206 / (floors + 2.5))
  const main = flat?.people.find((p) => p.primary)
  const since = flat?.people.filter((p) => p.livesHere && p.movedInOn).map((p) => p.movedInOn!).sort()[0]
  return (
    <header className="card grid overflow-hidden min-[900px]:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0 p-5 min-[900px]:p-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <Plate label={f.label} size={wide ? 'xl' : 'l'} style={morph} />
          <div className="min-w-0">
            <p className="t-title [overflow-wrap:anywhere]">{main?.livesHere ? main.name : line?.primary?.livesHere ? line.primary.name : occupancyWords[f.occupancy]}</p>
            <p className="mt-1.5 t-label text-ink-2">{[`Tower ${f.tower}, ${floorWords(f.floor, english)}`, f.layout, `${count(f.areaSqft)} sq ft`].join(' · ')}</p>
            <p className="mt-0.5 t-label text-ink-2">{[occupancyWords[f.occupancy], since && `here since ${fmtDate(since, { year: true })}`].filter(Boolean).join(', ')}</p>
          </div>
        </div>
        {flat && <FlatActions flat={flat} className="mt-5" />}
      </div>
      {tower && wide && (
        <div className="relative w-[21rem] border-l border-line" style={{ height: Math.max(240, facadeHeight(tower, cell)) }}>
          <Facade towers={tower} paint={paint} say={say} cell={cell} ring={id} onPick={(x) => go(`${base}/people/${x.id}`, 'tab', { replace: true })} className="absolute inset-x-0 bottom-0 h-full [&>div]:absolute [&>div]:bottom-0" />
        </div>
      )}
    </header>
  )
}
