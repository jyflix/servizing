import { Buildings as BuildingsIcon, Plus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import type { TreeId } from '@shared/catalog'
import { count, plural } from '@shared/money'
import { dayPart } from '@shared/time'
import { TopActions } from '@/app/Shell'
import { lights } from '@/art/light'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useStored, useWide } from '@/lib/hooks'
import { spring } from '@/motion/tokens'
import { ButtonLink } from '@/ui/Button'
import { Await, Skeleton } from '@/ui/Feedback'
import { AskAhead } from './ahead'
import { Compare } from './Compare'
import { Decisions } from './Decisions'
import { Forward } from './Forward'
import { views, type MeasureId, type Portfolio as Data } from './measures'
import { SkyChips } from './SkyChips'
import type { From } from './Stage'
import { Street, useTall, type Plot } from './Street'

/** The society that was forward last, so that coming back from inside it finds it still standing there. */
let last: string | null = null
/** The street rises once, the first time it is looked at. After that it is a place, and people come back to it many times a day. */
let risen = false

/** Every society the builder runs, on one road, and which of them needs somebody today. */
export function Portfolio() {
  const api = useApi()
  const q = useQuery(api.org.portfolio.queryOptions())
  return (
    <Await query={q} skeleton={<Waiting />} isEmpty={(p) => !p.societies.length} empty={<NobodyYet />}>
      {(p) => <Overlook p={p} />}
    </Await>
  )
}

/** What the morning looks like, in one line. */
function headline(p: Data): string {
  const who = (level: string) => [...new Set(p.attention.filter((a) => a.level === level).map((a) => a.society))]
  const urgent = who('urgent')
  if (urgent.length === 1) return `${urgent[0]} needs you today`
  if (urgent.length === 2) return `${urgent[0]} and ${urgent[1]} need you today`
  if (urgent.length) return `${urgent.length} societies need you today`
  const soon = p.attention.filter((a) => a.level === 'soon').length
  if (soon) return `Nothing urgent, ${plural(soon, 'thing')} for this week`
  return p.societies.length === 1 ? 'All quiet today' : 'All quiet across every society'
}

function Overlook({ p }: { p: Data }) {
  const wide = useWide()
  const light = lights[dayPart(useNow(60_000))]
  const [params] = useSearchParams()
  const street = useRef<HTMLDivElement>(null)
  const [words, tall] = useTall<HTMLElement>()
  const [viewId, setViewId] = useStored<MeasureId>('hq-view', 'complaints')
  const view = views.find((v) => v.id === viewId) ?? views[0]!
  const [picked, setPicked] = useState<string | null>(params.get('society') ?? last)
  const [from, setFrom] = useState<From>(null)
  const [over, setOver] = useState<string | null>(null)
  const [away, setAway] = useState<string | null>(null)
  const landed = useCallback(() => setAway(null), [])
  const [still] = useState(risen)
  useEffect(() => {
    risen = true
  }, [])

  // On a desk somebody is always forward, and to begin with it is whoever needs it most.
  const chosen = p.societies.find((s) => s.id === picked) ?? (wide ? (p.societies.find((s) => s.id === p.attention[0]?.societyId) ?? p.societies[0]) : undefined)
  const plots = useMemo((): Plot[] => p.societies.map((s) => ({ id: s.id, name: s.name, city: s.city, tree: s.tree as TreeId, towers: s.towers, lights: view.lights(s), figure: view.figure(s), tone: view.tone(s) })), [p.societies, view])
  const total = view.total(p.totals)

  const latest = useRef({ wide, picked, chosen: chosen?.id })
  useEffect(() => {
    latest.current = { wide, picked, chosen: chosen?.id }
  })
  // The same function for good, so that pointing at the street does not redraw the table and the lists around it.
  const bring = useCallback((id: string) => {
    const now = latest.current
    if (!now.wide && id === now.picked) {
      setPicked((last = null))
      return
    }
    // It stands forward already, so there is no trip to make.
    if (id === now.chosen) return setPicked((last = id))
    const at = street.current?.querySelector(`[data-building="${CSS.escape(id)}"]`)?.getBoundingClientRect()
    setFrom(at ? { left: at.left, top: at.top, width: at.width } : null)
    setPicked((last = id))
    // The building itself makes the trip, so for that long its plot stands empty.
    setAway(at ? id : null)
    // Chosen from the table at the foot of the page: go up to where it is arriving.
    if (at && at.bottom < 80) window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  return (
    <div className="mx-auto w-full max-w-[110rem]">
      <div ref={street} className="relative">
        <Street plots={plots} picked={chosen ? [chosen.id] : []} onPick={bring} over={over} onOver={setOver} away={away} focus={p.attention[0]?.societyId} still={still} label={`Societies by ${view.label.toLowerCase()}`} headroom={Math.max(wide ? 144 : 164, tall + 10)}>
          <header ref={words} className={cx('pointer-events-none absolute inset-x-0 top-0 [&>*]:pointer-events-auto', light.dark ? 'text-white' : 'text-[#14201a]')}>
            <div className="flex items-start gap-3 px-4 pt-[calc(1rem+var(--safe-top))] md:px-6 md:pt-5">
              <div className="min-w-0 flex-1">
                <p className="t-label opacity-85">{plural(p.totals.societies, 'society', 'societies')}, {count(p.totals.flats)} flats</p>
                <h1 className="mt-0.5 text-[clamp(1.5rem,1.05rem+1.4vw,2.125rem)] font-[800] leading-[1.04] [font-stretch:115%]">{headline(p)}</h1>
              </div>
              <div className={cx('flex shrink-0 items-center gap-1.5', !wide && (light.dark ? '[&>button:first-child]:text-white' : '[&>button:first-child]:text-[#14201a]'))}>
                {wide && <ButtonLink to="/hq/new" tone="line" size="s" icon={Plus}>New society</ButtonLink>}
                <TopActions />
              </div>
            </div>
            <SkyChips className="mt-3" dark={light.dark} label="What the windows show" value={view.id} onChange={setViewId} options={views.map((v) => ({ value: v.id, label: v.label }))} />
          </header>
        </Street>
      </div>

      <div className="space-y-4 px-4 pb-10 pt-3 md:px-6 min-[900px]:space-y-6 min-[900px]:pt-4">
        <p className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-1" aria-live="polite">
          <span><b className="text-lg font-[760] t-num">{total.figure}</b> <span className="text-ink-2">{total.words}</span></span>
          <span className="t-small text-ink-2">{view.key(p)}</span>
        </p>
        <div className={cx(wide ? 'grid grid-cols-[minmax(0,1fr)] items-start gap-6 min-[1100px]:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]' : 'space-y-6')}>
          {chosen && <Forward society={chosen} portfolio={p} view={view} onView={setViewId} from={from} still={still} onLanded={landed} />}
          {/* Once the building stands in its place, not while it is on its way. */}
          {chosen && <AskAhead societyId={chosen.id} after={700} />}
          <motion.div layout={wide ? false : 'position'} transition={spring.calm} className="min-w-0">
            <Decisions portfolio={p} onOver={setOver} />
          </motion.div>
        </div>
        {p.societies.length > 1 && <Compare portfolio={p} view={view.id} picked={chosen?.id ?? null} onPick={bring} onOver={setOver} />}
        {!wide && <ButtonLink to="/hq/new" tone="slab" full icon={Plus}>Set up a new society</ButtonLink>}
      </div>
    </div>
  )
}

function Waiting() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-[23rem] !rounded-none" />
      <div className="grid gap-6 px-4 md:px-6 min-[900px]:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Skeleton className="h-[26rem] !rounded-card" />
        <Skeleton className="h-80 !rounded-card" />
      </div>
    </div>
  )
}

/** The road is there. The first society is not. */
function NobodyYet() {
  return (
    <div className="mx-auto w-full max-w-[110rem]">
      <div className="relative">
        <Street plots={[]} picked={[]} onPick={() => {}} label="An empty road" headroom={210} />
        <div className="absolute inset-x-0 top-0 grid h-[72%] place-items-center px-4 text-center">
          <div className="card max-w-md p-6 shadow-lift">
            <BuildingsIcon size={36} weight="duotone" className="mx-auto text-enamel-text" aria-hidden />
            <h1 className="mt-3 t-title">Your first society goes here</h1>
            <p className="mt-2 text-ink-2">Name it, draw its towers and invite its admin. It takes about five minutes.</p>
            <ButtonLink to="/hq/new" size="l" icon={Plus} className="mt-5">Set up a society</ButtonLink>
          </div>
        </div>
      </div>
    </div>
  )
}
