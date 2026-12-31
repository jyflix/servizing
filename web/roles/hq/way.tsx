import { ArrowLeft } from '@phosphor-icons/react'
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useLocation, useNavigate, useViewTransitionState } from 'react-router'
import { useWide } from '@/lib/hooks'
import { goto, useGo } from '@/lib/nav'
import { BuildingSkeleton } from '@/features/society/Building'
import { Skeleton, SkeletonRows } from '@/ui/Feedback'
import { cx } from '@/lib/cx'

/**
 * The way from the street into a society and back out. The picture in the panel and the building on the society's first page are
 * one thing: going in it grows into the whole building, coming out it steps back onto its panel, and the words on it change on the way.
 * The rules have to outlive both pages, so they are here and not in either of them.
 */
/** The page under every name it goes by while it changes: ours on the street, the shell's everywhere else. */
const page = (part: 'old' | 'new', on = ''): string => ['street', 'page', 'leaving', 'arriving'].map((name) => `${on}::view-transition-${part}(${name})`).join(', ')
const WAY = `
/*
 * Inside a society the strip with the way out stays at the very top. The shell already knows how to make room up there, for alarms:
 * --strip. Ours is added to theirs, and as it covers the notch as well, nothing under it has to keep clear of that again.
 */
.has-strip { --above: var(--strip, 0px); --notch: var(--safe-top); }
.has-strip > .inside { --strip: calc(var(--above) + var(--notch) + 2.75rem); --safe-top: 0px; }
.hq-strip { position: fixed; inset: var(--above) 0 auto; z-index: 35; height: calc(2.75rem + var(--notch)); padding-top: var(--notch); }
/* Panels that stand beside a list keep five rem from the top. In here they have to count the strip too. */
.inside .top-20, .inside [class*=':top-20'] { top: calc(5rem + var(--strip)); }
.inside [class*='top-[4.5rem]'] { top: calc(4.5rem + var(--strip)); }

@media (prefers-reduced-motion: no-preference) {
  .walking [data-picture] { view-transition-name: walk; }
  .walking [data-picture-words] { view-transition-name: walk-words; }
  /* Under a name of its own the street stays where it is on the screen while it fades. Sharing one with the page that comes, it would jump. */
  .page-stage:has(.walking) { view-transition-name: street; }
  .hq-strip { view-transition-name: hq-strip; }

  ::view-transition-group(walk), ::view-transition-group(walk-words) { animation-duration: 460ms; animation-timing-function: var(--ease-move); }
  ::view-transition-group(walk) { z-index: 2; }
  ::view-transition-group(walk-words) { z-index: 3; }
  ::view-transition-image-pair(walk) { overflow: clip; border-radius: 1.25rem 1.25rem 0 0; }
  ::view-transition-old(walk), ::view-transition-new(walk) { width: 100%; height: 100%; object-fit: cover; object-position: 50% 100%; }
  /* The new picture comes up over the old one, which stays whole underneath: nothing is ever half see-through. */
  ::view-transition-old(walk) { animation: walk-stay 460ms both; }
  ::view-transition-new(walk) { animation: walk-over 460ms both; }
  ::view-transition-old(walk):only-child { animation: walk-out 200ms var(--ease-out) both; }
  ::view-transition-new(walk):only-child { animation: walk-over 300ms both; }
  ::view-transition-old(walk-words), ::view-transition-new(walk-words) { width: auto; height: auto; object-fit: none; object-position: 0 0; }
  ::view-transition-old(walk-words) { animation: walk-out 130ms var(--ease-out) both; }
  ::view-transition-new(walk-words) { animation: walk-in 260ms 160ms var(--ease-out) both; }
  /* While the picture is on its way, the card it sits in is only as much as lies under it. */
  .walking.card:has(> [data-picture]), .walking .card:has(> [data-picture]) { background: none; box-shadow: none; }

  /* Around the picture the page only fades: sliding sideways and walking forward at once is two ideas. */
  ${page('old', 'html:has(.walking)')} { animation: walk-out 170ms var(--ease-out) both; }
  ${page('new', 'html:has(.walking)')} { animation: walk-in 280ms 110ms var(--ease-out) both; }
  @media (max-width: 899px) {
    /* On a phone the switchboard laps over the foot of the picture, so the picture has to travel behind the page. */
    html:has(.walking)::view-transition-group(root) { z-index: -2; }
    html:has(.walking)::view-transition-group(walk) { z-index: -1; }
    /* There the big picture has no corners. */
    html[data-crossing='in']::view-transition-image-pair(walk) { animation: walk-square 460ms var(--ease-move) both; }
    html[data-crossing='out']::view-transition-image-pair(walk) { animation: walk-square 460ms var(--ease-move) reverse both; }
  }

  /* The strip that says where you are comes down from the top edge, and leaves the same way. The menu beside it is another one, so it changes softly. */
  ::view-transition-group(hq-strip) { z-index: 6; animation-duration: 0s; }
  ::view-transition-old(hq-strip), ::view-transition-new(hq-strip) { animation: none; }
  ::view-transition-new(hq-strip):only-child { animation: strip-down 260ms var(--ease-out) both; }
  ::view-transition-old(hq-strip):only-child { animation: strip-up 160ms var(--ease-in) both; }
  html[data-crossing]::view-transition-new(tabbar) { animation: walk-in 220ms var(--ease-out) both; }
  @media (min-width: 900px) {
    html[data-crossing]::view-transition-group(tabbar) { overflow: clip; }
    /* It stands under the strip, so the strip pushes it down on its way in and lets it up again on its way out. */
    html[data-crossing='in']::view-transition-group(tabbar) { animation: frame-down 260ms var(--ease-out) both; }
    html[data-crossing='out']::view-transition-group(tabbar) { animation: frame-up 260ms var(--ease-out) both; }
  }
}
@keyframes walk-stay { from, to { opacity: 1; } }
@keyframes walk-over { from, 12% { opacity: 0; } 58%, to { opacity: 1; } }
@keyframes walk-out { to { opacity: 0; } }
@keyframes walk-in { from { opacity: 0; } }
@keyframes walk-square { to { border-radius: 0; } }
@keyframes frame-down { from { translate: 0 -2.75rem; } }
@keyframes frame-up { from { translate: 0 2.75rem; } }
@keyframes strip-down { from { transform: translateY(-100%); } }
@keyframes strip-up { to { transform: translateY(-100%); } }
`
export const WayStyles = () => <style>{WAY}</style>

/** `walking` on either side while somebody is between the street and a society's first page, and on no other way in or out. */
export function useWalking(inside: string): string | undefined {
  const [onStreet, atDoor] = [useViewTransitionState('/hq'), useViewTransitionState(inside)]
  return onStreet && atDoor ? 'walking' : undefined
}

// ── Coming back ──────────────────────────────────────────────────────
/** Which entry of the browser's history the street was, or null when none of those behind us is the street. */
let street: number | null = null
const idx = (): number => (window.history.state as { idx?: number } | null)?.idx ?? 0

/** Keeps `street` right, whichever way people move about at head office, and tells the stylesheet when a page change goes in or out. */
export function useStreet(): void {
  const { pathname, key } = useLocation()
  const inside = pathname.startsWith('/hq/society/')
  const was = useRef(inside)
  useLayoutEffect(() => {
    if (was.current !== inside) document.documentElement.dataset.crossing = inside ? 'in' : 'out'
    else delete document.documentElement.dataset.crossing
    was.current = inside
  }, [inside, key])
  useEffect(() => {
    if (pathname === '/hq') street = idx()
    else if (street !== null && idx() <= street) street = null
  }, [pathname, key])
}

/**
 * Back to the street. When we came from there it is the very same page, scrolled to where it was: whoever works through the list of
 * decisions goes on with the next one. After arriving by a link there is no such page, and it is opened.
 */
export function useLeave(): () => void {
  const go = useGo()
  const navigate = useNavigate()
  return useCallback(() => {
    const steps = street === null ? 0 : idx() - street
    if (steps < 1) return go('/hq', 'pop')
    goto('pop')
    void navigate(-steps)
  }, [go, navigate])
}

/** Everything head office sees inside a society: under the strip that says whose pages these are and leads back out, however far down one has read. */
export function Inside({ name, className, children }: { name: string | undefined; className?: string; children: ReactNode }) {
  const leave = useLeave()
  return (
    <div className="has-strip contents">
      <button type="button" onClick={leave} className="hq-strip flex items-center gap-2.5 bg-ink px-5 text-left text-paper t-label">
        <ArrowLeft size={17} weight="bold" aria-hidden />
        <span className="shrink-0">All societies</span>
        {name && <span className="ml-auto truncate opacity-70">You are in {name}</span>}
      </button>
      <div className={cx('inside contents', className)}>{children}</div>
    </div>
  )
}

/** The society's frame while it has not said a word yet: the menu's place and a building going up. Never a blank page. */
export function Entering() {
  const wide = useWide()
  return (
    <div className={cx('min-h-dvh pt-[var(--strip)]', wide && 'grid grid-cols-[15.5rem_minmax(0,1fr)]')} aria-busy="true">
      {wide && (
        <div className="tabbar sticky top-[var(--strip)] h-[calc(100dvh-var(--strip))] space-y-6 border-r border-line bg-card px-5 pt-6" aria-hidden>
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-9 w-40" />
          <div className="space-y-3.5">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-7" />)}</div>
        </div>
      )}
      <div className="min-w-0">
        <main className={cx('page-stage', wide && 'mx-auto grid max-w-[92rem] grid-cols-[minmax(0,1.62fr)_minmax(21rem,1fr)] items-start gap-6 px-6 pt-5')}>
          <BuildingSkeleton />
          <div className={cx(!wide && 'mt-6 px-4')}><SkeletonRows rows={5} /></div>
        </main>
      </div>
      {!wide && <div className="tabbar fixed inset-x-0 bottom-0 h-[var(--tabbar)] border-t border-line bg-card" aria-hidden />}
    </div>
  )
}
