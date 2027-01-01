import { ArrowClockwise, Bell, DotsThreeCircle, WarningOctagon, type Icon } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { TREES } from '@shared/catalog'
import { roleInfo } from '@shared/roles'
import { Mark, Wordmark } from '@/art/Logo'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { toHeading, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { goto } from '@/lib/nav'
import { useHeld } from '@/lib/urgent'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button, buttonClass, IconButton } from '@/ui/Button'
import { Empty, OfflineBar, SkeletonRows } from '@/ui/Feedback'
import { Sheet } from '@/ui/Sheet'
import { AccountSheet, PinSheet } from './Account'
import { useArrival } from './arrive'
import { InboxSheet } from './Inbox'
import { useMe } from './me'
import { fetchAhead } from './page'

export interface NavItem {
  to: string
  icon: Icon
  label: string
  labelHi?: string
  /** A count that wants attention. */
  badge?: number
  /** Match only the exact address, for a role's first page. */
  end?: boolean
  /** Another page that belongs to this one and has no line of its own in the menu. */
  also?: string
  /** Section heading in the sidebar, shown above the first item that carries it. */
  group?: string
}

const isOn = (path: string, item: NavItem) => path === item.to || path === item.also || (!item.end && path.startsWith(`${item.to}/`))

/**
 * The frame every role lives in: tabs under the thumb on a phone, a sidebar on a desk.
 * The first `tabs` items (five at most) make the phone's tab bar; the rest sit behind "More".
 */
export function Shell({ nav, tabs = 5, children, banner }: { nav: NavItem[]; tabs?: number; children: ReactNode; banner?: ReactNode }) {
  const wide = useWide()
  const { pathname } = useLocation()
  const queryClient = useQueryClient()
  useEffect(() => fetchAhead(() => queryClient.isFetching() > 0), [queryClient])
  const { t } = useWords()
  const me = useMe()
  const main = useRef<HTMLElement>(null)
  const here = nav.find((i) => i.to === pathname)
  // Head office may have a tab open for each of its societies.
  const arrival = useArrival(main, here && t(here.label, here.labelHi ?? here.label), pathname.startsWith('/hq/society/') ? me.society?.name : undefined)
  return (
    <div className={cx('min-h-dvh pt-[var(--strip,0px)] transition-[padding] duration-200', wide && 'grid grid-cols-[15.5rem_minmax(0,1fr)]')}>
      {wide && <button type="button" onClick={() => toHeading()} className={cx(buttonClass('enamel', 'm'), 'sr-only focus-visible:not-sr-only focus-visible:!fixed focus-visible:left-3 focus-visible:top-3 focus-visible:z-50 focus-visible:!px-5')}>{t('Go to the page', 'पेज पर जाएं')}</button>}
      {wide && <Sidebar nav={nav} />}
      <div className={cx('flex min-w-0 flex-col', wide && 'col-start-2')}>
        <OfflineBar />
        {banner}
        <p className="sr-only" role="status">{arrival}</p>
        <main ref={main} className={cx('page-stage min-w-0 flex-1', wide ? 'pb-10' : 'pb-[calc(var(--tabbar)+0.5rem)]')}>
          <Suspense fallback={<div className="mx-auto w-full max-w-[92rem] px-4 pt-[4.5rem] min-[900px]:px-6"><SkeletonRows rows={6} /></div>}>
            <PageGuard at={pathname}>{children}</PageGuard>
          </Suspense>
        </main>
      </div>
      {!wide && <TabBar nav={nav} tabs={tabs} />}
      <FirstPin />
    </div>
  )
}

/** Without a text service a PIN is the only way back in after signing out, so people who came by a joining link are asked for one. */
function FirstPin() {
  const api = useApi()
  const me = useMe()
  const status = useQuery(api.auth.status.queryOptions(undefined, { staleTime: Infinity }))
  const [asked, setAsked] = useState(false)
  // It can wait: until somebody is done with an emergency, their own or another's.
  const sos = useLocation().pathname.endsWith('/sos')
  const alarm = useHeld('alarm')
  // With a second role since then the server would not take one: a PIN opens everything, and the link was for one of them.
  if (!status.data || status.data.canSendCodes || me.user.hasPin || (me.viaLink && me.hats.length > 1)) return null
  return <PinSheet open={!asked && !sos && !alarm} onClose={() => setAsked(true)} />
}

/** One page that fails must not take the tabs and the SOS button with it. */
class PageGuard extends Component<{ at: string; children: ReactNode }, { at: string; error: Error | null }> {
  override state = { at: this.props.at, error: null as Error | null }
  static getDerivedStateFromError = (error: Error) => ({ error })
  static getDerivedStateFromProps = (props: { at: string }, state: { at: string }) => (props.at === state.at ? null : { at: props.at, error: null })
  override render() {
    const { error } = this.state
    if (!error) return this.props.children
    // A page whose code can no longer be fetched means a newer version is out: `Crash` loads it.
    if (/dynamically imported module|Importing a module script failed|Failed to fetch/.test(error.message)) throw error
    return <PageFailed retry={() => this.setState({ error: null })} />
  }
}
function PageFailed({ retry }: { retry: () => void }) {
  const { t } = useWords()
  return (
    <Empty icon={WarningOctagon} title={t('This page stopped working', 'यह पेज रुक गया')} action={<Button icon={ArrowClockwise} onClick={retry}>{t('Try again', 'फिर से कोशिश करें')}</Button>}>
      {t('Everything else still works, and nothing you saved is lost.', 'बाकी सब चल रहा है, और आपका सेव किया हुआ सुरक्षित है।')}
    </Empty>
  )
}

function TabBar({ nav, tabs }: { nav: NavItem[]; tabs: number }) {
  const { pathname } = useLocation()
  const { t } = useWords()
  const [more, setMore] = useState(false)
  const overflow = nav.length > tabs
  const shown = overflow ? nav.slice(0, tabs - 1) : nav
  const rest = overflow ? nav.slice(tabs - 1) : []
  const restOn = rest.some((i) => isOn(pathname, i))
  const restBadge = rest.reduce((n, i) => n + (i.badge ?? 0), 0)
  return (
    <>
      {/* `layoutScroll`: the plate is measured in the bar and not on the page, which jumps to its top as the plate slides. */}
      <motion.nav layoutScroll aria-label={t('Main', 'मुख्य मेनू')} className="tabbar fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card pb-[var(--safe-bottom)]">
        <ul className="isolate mx-auto flex h-[4.25rem] max-w-xl items-stretch px-1.5">
          {shown.map((i) => (
            <li key={i.to} className="min-w-0 flex-1">
              <Tab item={i} on={isOn(pathname, i)} />
            </li>
          ))}
          {overflow && (
            <li className="min-w-0 flex-1">
              <button type="button" onClick={() => { haptic('tap'); setMore(true) }} className="block h-full w-full">
                <TabFace icon={DotsThreeCircle} label={t('More', 'और')} on={restOn} badge={restBadge} />
              </button>
            </li>
          )}
        </ul>
      </motion.nav>
      <Sheet open={more} onClose={() => setMore(false)} title={t('More', 'और')}>
        <ul className="grid grid-cols-3 gap-2.5 pb-2">
          {rest.map((i) => (
            <li key={i.to}>
              <Link to={i.to} onClick={() => { setMore(false); goto('tab') }} className={cx('relative flex h-28 flex-col items-center justify-center gap-2 rounded-card p-2 text-center transition-transform active:scale-95', isOn(pathname, i) ? 'bg-enamel-soft text-enamel-text' : 'card')}>
                <i.icon size={30} weight="duotone" aria-hidden />
                <span className="t-label leading-tight">{t(i.label, i.labelHi ?? i.label)}</span>
                {i.badge ? <Badge n={i.badge} className="absolute right-2.5 top-2.5" /> : null}
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  )
}

const Badge = ({ n, className }: { n: number; className?: string }) => (
  <motion.span key={n} initial={{ scale: 1.5 }} animate={{ scale: 1 }} transition={spring.lively} className={cx('grid h-5 min-w-5 place-items-center rounded-full bg-stop px-1 text-[0.75rem] font-bold leading-none text-white t-num', className)}>
    {n > 99 ? '99+' : n}
  </motion.span>
)

function Tab({ item, on }: { item: NavItem; on: boolean }) {
  const { t } = useWords()
  return (
    <Link
      to={item.to}
      viewTransition
      aria-current={on ? 'page' : undefined}
      onClick={() => {
        haptic('tap')
        goto('tab')
      }}
      className="block h-full"
    >
      <TabFace icon={item.icon} label={t(item.label, item.labelHi ?? item.label)} on={on} badge={item.badge} />
    </Link>
  )
}
function TabFace({ icon: I, label, on, badge }: { icon: Icon; label: string; on: boolean; badge?: number }) {
  return (
    <span className={cx('relative flex h-full flex-col items-center justify-center gap-1 transition-transform duration-100 active:scale-90', on ? 'text-enamel-text' : 'text-ink-3')}>
      <span className="relative grid h-8 w-[3.75rem] place-items-center">
        {on && <motion.span layoutId="tab-plate" transition={spring.lively} className="absolute inset-0 rounded-full bg-enamel-soft" />}
        <I size={25} weight={on ? 'fill' : 'regular'} className="relative z-[1]" aria-hidden />
        {badge ? <Badge n={badge} className="absolute -top-1 right-1 z-[1]" /> : null}
      </span>
      <span className={cx('max-w-full truncate px-0.5 text-[0.75rem] leading-none', on ? 'font-[680]' : 'font-[540]')}>{label}</span>
    </span>
  )
}

function Sidebar({ nav }: { nav: NavItem[] }) {
  const { pathname } = useLocation()
  const { t } = useWords()
  const me = useMe()
  // An office menu is longer than most screens. The page that is open must not be one of those out of sight.
  const list = useRef<HTMLElement>(null)
  useEffect(() => {
    const box = list.current!
    const on = box.querySelector('[aria-current="page"]')?.getBoundingClientRect()
    if (!on) return
    const { top, bottom } = box.getBoundingClientRect()
    if (on.top < top) box.scrollTop += on.top - top - 48
    else if (on.bottom > bottom) box.scrollTop += on.bottom - bottom + 48
  }, [pathname])
  let last: string | undefined
  return (
    <motion.header layoutScroll className="tabbar fixed left-0 top-[var(--strip,0px)] z-10 flex h-[calc(100dvh-var(--strip,0px))] w-[15.5rem] flex-col border-r border-line bg-card">
      <div className="px-5 pb-4 pt-5">
        <Wordmark size={21} />
        <SocietyLine className="mt-4" />
      </div>
      <motion.nav ref={list} layoutScroll aria-label={t('Main', 'मुख्य मेनू')} className="-mt-1.5 min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-1.5 [scrollbar-width:thin]">
        <ul className="isolate space-y-0.5">
          {nav.map((i) => {
            const on = isOn(pathname, i)
            const heading = i.group && i.group !== last ? i.group : null
            last = i.group ?? last
            return (
              <li key={i.to}>
                {heading && <p className="px-3 pb-1 pt-4 t-small text-ink-3">{heading}</p>}
                <Link to={i.to} viewTransition onClick={() => goto('tab')} aria-current={on ? 'page' : undefined} className={cx('relative flex min-h-11 items-center gap-3 rounded-xl px-3 font-[580] transition-colors duration-100', on ? 'text-enamel-text' : 'text-ink-2 hover:bg-slab/60 hover:text-ink')}>
                  {on && <motion.span layoutId="side-plate" transition={spring.lively} className="absolute inset-0 rounded-xl bg-enamel-soft" />}
                  <i.icon size={21} weight={on ? 'fill' : 'regular'} className="relative z-[1] shrink-0" aria-hidden />
                  <span className="relative z-[1] min-w-0 flex-1 truncate pt-[0.08em]">{t(i.label, i.labelHi ?? i.label)}</span>
                  {i.badge ? <Badge n={i.badge} className="relative z-[1]" /> : null}
                </Link>
              </li>
            )
          })}
        </ul>
      </motion.nav>
      <div className="flex items-center gap-1 border-t border-line p-2.5">
        <AccountButton full />
        <InboxButton unread={me.unread} />
      </div>
    </motion.header>
  )
}

/** Which society this is, with its tree's colour. */
export function SocietyLine({ className }: { className?: string }) {
  const me = useMe()
  const s = me.society
  const org = me.hats.find((h) => h.id === me.active.id)?.org
  return (
    <p className={cx('flex min-w-0 items-center gap-2.5 t-label', className)}>
      <span className="grid size-7 shrink-0 place-items-center rounded-full" style={{ background: s ? TREES[s.tree as keyof typeof TREES].bloom : 'var(--enamel)' }} aria-hidden>
        <span className="size-2.5 rounded-full bg-white/70" />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-[680]">{s?.name ?? org}</span>
        <span className="block truncate text-ink-3 t-small">{s ? s.city : 'All societies'}</span>
      </span>
    </p>
  )
}

export function AccountButton({ full }: { full?: boolean }) {
  const me = useMe()
  const { t } = useWords()
  const [open, setOpen] = useState(false)
  const info = roleInfo[me.active.role]
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`${t('Your account', 'आपका अकाउंट')}: ${me.user.name}`} className={cx('flex min-w-0 items-center gap-2.5 rounded-2xl text-left transition-transform active:scale-95', full && 'flex-1 p-2 hover:bg-slab/60')}>
        <Avatar name={me.user.name || '?'} photoId={me.user.photoId} size={full ? 36 : 44} />
        {full && (
          <span className="min-w-0">
            <span className="block truncate t-label font-[660]">{me.user.name}</span>
            <span className="block truncate text-ink-3 t-small">{t(info.label, info.labelHi)}</span>
          </span>
        )}
      </button>
      <AccountSheet open={open} onClose={() => setOpen(false)} />
    </>
  )
}
export function InboxButton({ unread }: { unread: number }) {
  const { t } = useWords()
  const [open, setOpen] = useState(false)
  return (
    <>
      <IconButton icon={Bell} label={t('Messages', 'संदेश')} badge={unread} onClick={() => setOpen(true)} />
      <InboxSheet open={open} onClose={() => setOpen(false)} />
    </>
  )
}
/** Bell and avatar for the top of a phone page. The sidebar carries them on wide screens. */
export function TopActions() {
  const wide = useWide()
  const me = useMe()
  if (wide) return null
  return (
    <>
      <InboxButton unread={me.unread} />
      <AccountButton />
    </>
  )
}

/** A calm full-screen wait, for the first load only. The logo in index.html is still standing then, and stays until there are words. */
export function Splash({ children }: { children?: ReactNode }) {
  const [standing] = useState(() => Boolean(document.getElementById('arrival')))
  if (standing && !children) return null
  return (
    <div className="grid min-h-dvh place-items-center p-8">
      <div className="flex flex-col items-center gap-6 text-center">
        <Mark size={84} animated={!standing} />
        {children}
      </div>
    </div>
  )
}
