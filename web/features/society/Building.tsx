import { CaretRight } from '@phosphor-icons/react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { TreeId } from '@shared/catalog'
import { dayPart, istMinutes } from '@shared/time'
import { lights, seedOf } from '@/art/light'
import { useAsLeft } from '@/app/asLeft'
import { useBase } from '@/app/base'
import { useSociety } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useNow, useWide } from '@/lib/hooks'
import { arrowKeys } from '@/lib/keys'
import { goto, useGo } from '@/lib/nav'
import { Await, Skeleton } from '@/ui/Feedback'
import { Backdrop, Facade } from './Facade'
import { finding, flatPage, type FacadeData, type FlatData, type Lens, type TowerData } from './lens'
import { FlatList, LensSwitch, Pane, Scale } from './Scale'
import { layOut, type Room, type Spot } from './street'

const roomFor = (width: number, above: number, towers: readonly TowerData[], phone: boolean): Room => {
  const floors = Math.max(...towers.map((t) => t.floors))
  return phone
    ? { width, above, below: 56, side: 46, gap: 0, tall: Math.min(370, Math.max(228, floors * 18.6 + 44)), small: 10, large: 34, stretch: 2.4 }
    : { width, above, below: 46, side: 44, gap: towers.length > 8 ? 18 : 28, tall: Math.min(460, Math.max(250, width * (floors > 14 ? 0.6 : 0.5))), small: 15, large: 32, stretch: 1.9 }
}

export interface Foot {
  title: string
  sub: string
  /** From the role's own home. */
  to: string
}

/** The width of a box, and nothing until it is known. */
function useSize() {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current!
    // Printing and picture tools squeeze the page to nothing for an instant. No tower can be drawn in that.
    const measure = () => el.clientWidth > 120 && setSize({ width: el.clientWidth, height: el.offsetHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

/**
 * The society as it stands, with a switchboard at its foot. `lens` is the question being asked of every window.
 * `small` and `actions` sit in the sky above it. Without `onLens` the question is fixed, and there is no switch. `foot` is the
 * rest of the answer: what the windows cannot show, and the page that has all of it.
 */
export function Building({ lens, onLens, small, title, actions, foot }: { lens: Lens; onLens?: (l: Lens) => void; small: ReactNode; title?: string; actions?: ReactNode; foot?: Partial<Record<Lens, Foot>> }) {
  const api = useApi()
  const queryClient = useQueryClient()
  // The last picture stays up while the next one is fetched, so the buildings never blink.
  const q = useQuery(api.society.facade.queryOptions({ lens }, { placeholderData: keepPreviousData }))
  const aim = (l: Lens) => void queryClient.prefetchQuery(api.society.facade.queryOptions({ lens: l }, { staleTime: 15_000 }))
  return (
    <Await query={q} skeleton={<BuildingSkeleton />}>
      {(data) => (data.towers.length ? <Drawn data={data} waiting={data.lens !== lens} lens={lens} onLens={onLens} onAim={aim} small={small} title={title} actions={actions} foot={foot} /> : <p className="card p-6 text-ink-2">No towers have been added yet. Head office adds them when it opens a society.</p>)}
    </Await>
  )
}

function Drawn({ data, waiting, lens, onLens, onAim, small, title, actions, foot }: { data: FacadeData; waiting: boolean; lens: Lens; onLens?: (l: Lens) => void; onAim: (l: Lens) => void; small: ReactNode; title?: string; actions?: ReactNode; foot?: Partial<Record<Lens, Foot>> }) {
  const wide = useWide()
  const base = useBase()
  const go = useGo()
  const society = useSociety()
  const now = useNow(60_000)
  const light = lights[dayPart(now)]
  const [box, { width }] = useSize()
  const [words, { height: said }] = useSize()
  // The step of the scale that was picked out, still so on the way back from one of its flats. It means something for one question only.
  const [kept, keep] = useAsLeft<{ lens: Lens; level: number } | null>('building', null)
  const only = kept?.lens === lens ? kept.level : null
  const setOnly = (level: number | null) => keep(level === null ? null : { lens, level })
  // Towers do not change with the question, so they are laid out once.
  const shape = data.towers.map((t) => `${t.id}:${t.floors}:${t.perFloor}`).join()
  const towers = useMemo(() => data.towers, [shape]) // eslint-disable-line react/exhaustive-deps
  const api = useApi()
  const queryClient = useQueryClient()
  // The page behind a window is fetched while somebody is still reading its plate. Then the plate can travel straight into it.
  const near = useCallback((f: FlatData) => void (lens === 'dues' ? queryClient.prefetchQuery(api.billing.account.queryOptions({ unitId: f.id })) : queryClient.prefetchQuery(api.people.flat.queryOptions({ unitId: f.id }))), [api, queryClient, lens])
  const link = (f: FlatData) => flatPage(base, lens, f.id)
  const open = (f: FlatData) => go(link(f))
  const above = Math.max(wide ? 104 : 112, said + (wide ? 22 : 14))
  const more: Foot | undefined = lens === 'complaints' ? { title: 'Lifts, lobbies and gardens', sub: data.common?.reason ?? '', to: '/complaints' } : foot?.[lens]
  const picture = { light, tree: society.tree as TreeId, seed: society.code, data, lens, waiting, only, onOpen: open, onNear: near, link }

  return (
    <section aria-label="The building" className={cx('relative', wide && 'card overflow-hidden')}>
      <div ref={box} data-picture className="relative overflow-hidden" style={{ background: light.sky[0] }}>
        {!wide && <div className="h-[var(--safe-top)]" />}
        <div className="relative">
          {width > 0 && (wide ? <WideStreet width={width} above={above} towers={towers} now={now} picture={picture} /> : <TowerSlides width={width} above={above} towers={towers} now={now} picture={picture} />)}
          <div ref={words} data-picture-words className={cx('pointer-events-none absolute inset-x-0 top-0', wide ? 'px-6 pt-5' : 'px-5 pt-3.5', light.dark ? 'text-white' : 'text-[#14201a]')}>
            <div className="flex min-h-10 items-center justify-between gap-3">
              <p className="min-w-0 truncate t-label opacity-85">{small}</p>
              <div className={cx('pointer-events-auto flex shrink-0 items-center gap-1', light.dark ? '[&>button:first-child]:text-white [&>button:first-child:hover]:bg-white/15' : '[&>button:first-child]:text-[#14201a]')}>{actions}</div>
            </div>
            {/* Room for two lines whether it needs them or not: the building must not move when the question changes. */}
            <h1 aria-live="polite" className={cx('min-h-[2.24em] text-balance font-[780] leading-[1.12] [font-stretch:108%]', wide ? 'max-w-[26em] text-[1.625rem]' : 'text-[1.375rem]')}>{title ?? (waiting ? ' ' : finding(data))}</h1>
          </div>
        </div>
      </div>
      <div className={cx('relative bg-card', wide ? 'border-t border-line' : 'mx-4 -mt-5 rounded-card shadow-lift')}>
        <div className={cx('grid gap-1.5', wide ? 'p-3' : 'p-2')}>
          {onLens && <LensSwitch lens={lens} lenses={data.lenses} onChange={onLens} onAim={onAim} />}
          <Scale data={data} only={only} onOnly={setOnly} words={width > 480 ? 'full' : 'short'} />
        </div>
        {only !== null && !waiting && <FlatList key={`${lens}${only}`} data={data} level={only} link={link} all={`${base}/people`} />}
        {more && only === null && (
          <Link to={base + more.to} viewTransition onClick={() => goto('push')} className={cx('flex min-h-[3.25rem] items-center gap-3 border-t border-line px-4 py-2 transition-colors hover:bg-slab/50 active:bg-slab', !wide && 'rounded-b-card')}>
            {lens === 'complaints' && data.common && <Pane lens="complaints" level={data.common.level} />}
            <span className="min-w-0 flex-1 t-label">
              <b className="font-[660]">{more.title}</b> <span className="text-ink-2">{waiting ? '' : more.sub}</span>
            </span>
            <CaretRight size={16} weight="bold" className="-mr-1 shrink-0 text-ink-3" aria-hidden />
          </Link>
        )}
      </div>
    </section>
  )
}

interface Picture extends Pick<Parameters<typeof Facade>[0], 'light' | 'tree' | 'seed' | 'data' | 'lens' | 'waiting' | 'only' | 'onOpen' | 'onNear' | 'link'> {}

/** Every tower beside the others, on a desk. */
function WideStreet({ width, above, towers, now, picture }: { width: number; above: number; towers: TowerData[]; now: number; picture: Picture }) {
  const { spots, height } = useMemo(() => layOut(towers, roomFor(width, above, towers, false)), [towers, width, above])
  const names = picture.light.dark ? 'text-white' : 'text-[#14201a]'
  return (
    <div className="relative" style={{ height }}>
      <Backdrop width={width} height={height} above={above} ground={spots[0]!.ground} light={picture.light} minutes={istMinutes(now)} seed={seedOf(picture.seed)} />
      <Facade {...picture} spots={spots} width={width} height={height} floors />
      {spots.map((s) => (
        <p key={s.tower.id} className={cx('pointer-events-none absolute -translate-x-1/2 truncate text-center font-[720]', names)} style={{ left: s.left + s.width / 2, top: s.ground + 11, maxWidth: s.width + 20 }}>
          {towerName(s.tower.name)}
        </p>
      ))}
    </div>
  )
}
/** `Tower A`, but `Rose Wing` where the name already says what it is. */
export const towerName = (name: string): string => (name.length <= 3 ? `Tower ${name}` : name)

const tabFace = (on: boolean, night: boolean): string => (night ? (on ? 'bg-white text-[#14201a]' : 'bg-white/20 text-white') : on ? 'bg-[#14201a] text-white' : 'bg-white/75 text-[#14201a]')

/** The tower somebody was looking at, so that coming back from a flat finds the same one. By society, for as long as the app is open. */
const lastTower = new Map<string, number>()

/** One tower at a time, to swipe. They keep their real heights beside each other. */
function TowerSlides({ width, above, towers, now, picture }: { width: number; above: number; towers: TowerData[]; now: number; picture: Picture }) {
  const track = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(Math.min(towers.length - 1, lastTower.get(picture.seed) ?? 0))
  const turn = (i: number) => {
    setOn(i)
    lastTower.set(picture.seed, i)
  }
  const { slides, height, ground } = useMemo(() => {
    const room = roomFor(width, above, towers, true)
    // Measured on the tallest, so that an eight-floor tower looks lower than its twelve-floor neighbour.
    const all = towers.map((t) => layOut([t], { ...room, large: Math.min(room.large, room.tall / (Math.max(...towers.map((x) => x.floors)) * 0.98 + 2.1)) }).spots[0]!)
    const base = above + Math.max(...all.map((s) => s.height))
    return { slides: all.map((s): Spot[] => [{ ...s, index: 0, ground: base }]), height: base + room.below, ground: base }
  }, [towers, width, above])
  const show = (i: number, how: ScrollBehavior = 'smooth') => track.current?.scrollTo({ left: i * width, behavior: how })
  useLayoutEffect(() => {
    if (on) show(on, 'instant')
  }, [width]) // eslint-disable-line react/exhaustive-deps
  // Whoever picks out the late flats wants to see one, so go to a tower that has some.
  const { only, data } = picture
  useEffect(() => {
    if (only === null) return
    const has = towers.map((t) => data.towers.find((x) => x.id === t.id)?.flats.some((f) => f.level === only))
    if (!has[on] && has.includes(true)) show(has.indexOf(true))
  }, [only]) // eslint-disable-line react/exhaustive-deps
  const lit = (t: TowerData) => picture.data.towers.find((x) => x.id === t.id)?.flats.filter((f) => f.level > 0).length ?? 0
  return (
    <div className="relative" style={{ height }}>
      {/* Between the edge and the numbers of the floors. */}
      <Backdrop width={width} height={height} above={above} ground={ground} light={picture.light} minutes={istMinutes(now)} seed={seedOf(picture.seed)} beside={Math.min(...slides.map(([s]) => s!.left)) - 26} />
      <div ref={track} onScroll={(e) => { const i = Math.round(e.currentTarget.scrollLeft / width); if (i !== on) turn(i) }} className="scroll-x absolute inset-0 flex snap-x snap-mandatory">
        {slides.map((spots, i) => (
          <div key={spots[0]!.tower.id} className="relative shrink-0 snap-center snap-always" style={{ width, height }} aria-hidden={i !== on} inert={i !== on}>
            {/* The neighbours are ready before the finger gets there; the rest are drawn when it comes closer. */}
            {Math.abs(i - on) <= 1 && <Facade {...picture} spots={spots} width={width} height={ground} still={i !== on} floors />}
          </div>
        ))}
      </div>
      {towers.length > 1 && (
        <div role="tablist" aria-label="Tower" onKeyDown={arrowKeys} className="scroll-x absolute inset-x-0 flex justify-center gap-1.5 px-4" style={{ top: ground + 4 }}>
          {towers.map((t, i) => (
            <button key={t.id} type="button" role="tab" aria-selected={i === on} tabIndex={i === on ? 0 : -1} aria-label={`${towerName(t.name)}, ${lit(t)} windows lit`} onClick={() => { haptic('tap'); show(i) }} className="grid min-h-8 min-w-11 place-items-center py-0.5">
              <span className={cx('flex h-7 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 t-small font-[720] transition-colors duration-150', tabFace(i === on, picture.light.dark))}>
                {t.name}
                {!picture.waiting && lit(t) > 0 && <span className="font-[560] opacity-75 t-num">{lit(t)}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function BuildingSkeleton() {
  const wide = useWide()
  return (
    <div className={cx('overflow-hidden', wide && 'card')} aria-hidden>
      <div data-picture className={cx('relative flex items-end justify-center gap-7 bg-slab/70', wide ? 'h-[27rem] px-10 pb-11' : 'h-[27rem] px-12 pb-14')}>
        {(wide ? [15, 15, 12.5, 10] : [15.5]).map((h, i) => <Skeleton key={i} className="w-full max-w-56 !rounded-t-md !rounded-b-none !bg-slab-2" />).map((el, i) => <div key={i} className="flex w-full max-w-56 [&>span]:h-full" style={{ height: `${(wide ? [15, 15, 12.5, 10] : [15.5])[i]}rem` }}>{el}</div>)}
      </div>
      <div className={cx(wide ? 'space-y-3 p-3' : 'mx-4 -mt-5 space-y-3 rounded-card bg-card p-2 shadow-lift')}>
        <Skeleton className="h-12 !rounded-2xl" />
        <Skeleton className="h-12" />
      </div>
    </div>
  )
}
