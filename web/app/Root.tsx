import { ArrowClockwise, Compass, WarningOctagon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { useEffect, type ReactNode } from 'react'
import { isRouteErrorResponse, Navigate, Outlet, ScrollRestoration, useLocation, useRouteError } from 'react-router'
import { roleInfo } from '@shared/roles'
import { ApiProvider, isSignedOut, sayError, useApi } from '@/lib/api'
import { LangProvider, useWords } from '@/lib/i18n'
import { LiveProvider } from '@/lib/live'
import { session } from '@/lib/session'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Empty, Toaster } from '@/ui/Feedback'
import { SosAlarm } from './SosAlarm'
import { MeProvider, useMeQuery } from './me'
import { PageChanges } from './PageChanges'
import { Splash } from './Shell'
import { FindFlat, Waiting } from './SignIn'
import { useTheme } from './theme'

export function Root() {
  return (
    <MotionConfig reducedMotion="user" transition={spring.base}>
      <PageChanges>
        <ApiProvider>
          <Gatekeeper />
          <Toaster />
        </ApiProvider>
      </PageChanges>
      <ScrollRestoration />
    </MotionConfig>
  )
}

const OPEN = /^\/(login|join|setup|demo)(\/|$)/

/** Decides what someone may see before any page does: sign in, set up, wait for approval, or go to work. */
function Gatekeeper() {
  const { pathname, search } = useLocation()
  const api = useApi()
  const me = useMeQuery()
  const status = useQuery(api.auth.status.queryOptions(undefined, { staleTime: 5 * 60_000 }))
  const signedOut = me.isError && isSignedOut(me.error)
  useTheme(me.data?.active?.role === 'guard')
  useEffect(() => {
    document.documentElement.dataset.large = me.data?.user.largeText ? '1' : ''
  }, [me.data?.user.largeText])

  if (OPEN.test(pathname)) {
    if (status.data?.setupNeeded && !pathname.startsWith('/setup')) return <Navigate to="/setup" replace />
    if (status.data && !status.data.setupNeeded && pathname.startsWith('/setup')) return <Navigate to="/login" replace />
    if (me.data && /^\/(login|setup)/.test(pathname)) return <Navigate to="/" replace />
    return <LangProvider lang="en"><Outlet /></LangProvider>
  }
  if (signedOut && status.data) {
    if (session.framed) return <Splash><p className="text-ink-2">This seat has been signed out. Reload the stage to start again.</p></Splash>
    return <Navigate to={status.data.setupNeeded ? '/setup' : status.data.demo ? '/demo' : '/login'} replace />
  }
  if (me.isError && !signedOut)
    return (
      <Splash>
        <p className="max-w-[34ch] font-[600]">{sayError(me.error)}</p>
        <Button icon={ArrowClockwise} onClick={() => void me.refetch()} busy={me.isFetching}>Try again</Button>
      </Splash>
    )
  if (!me.data) return <Splash />

  const m = me.data
  if (!m.active || !m.user.name) return <LangProvider lang={m.user.lang}><FindFlat name={m.user.name} phone={m.user.phone} /></LangProvider>
  if (m.waiting) return <LangProvider lang={m.user.lang}><LiveProvider who={m.active.id}><Waiting society={m.society?.name ?? ''} flat={m.homes[0]?.label ?? ''} helpdesk={m.society?.helpdesk.phone ?? ''} /></LiveProvider></LangProvider>

  const home = roleInfo[m.active.role].home
  if (pathname === '/') return <Navigate to={home} replace />
  // Links in messages leave the role out ("/people/requests"), because several roles receive them.
  const area = `/${pathname.split('/')[1]}`
  if (area !== home) return <Navigate to={Object.values(roleInfo).some((r) => r.home === area) ? home : home + pathname + search} replace />
  return (
    <MeProvider me={m}>
      <LangProvider lang={m.user.lang}>
        <LiveProvider who={m.active.id}>
          <Outlet />
          <SosAlarm />
        </LiveProvider>
      </LangProvider>
    </MeProvider>
  )
}

export function NotFound({ home = '/' }: { home?: string }) {
  const { t } = useWords()
  return (
    <Empty icon={Compass} title={t('There is nothing at this address', 'यहां कुछ नहीं है')} action={<Button onClick={() => window.location.assign(home)}>{t('Go home', 'होम पर जाएं')}</Button>}>
      {t('The link may be old, or it belongs to another role.', 'लिंक पुराना हो सकता है।')}
    </Empty>
  )
}

/** The last safety net: a sentence and a way out, never a white page. */
export function Crash() {
  const error = useRouteError()
  const stale = error instanceof Error && /dynamically imported module|Importing a module script failed|Failed to fetch/.test(error.message)
  useEffect(() => {
    if (!isRouteErrorResponse(error)) console.error(error)
    // A new version was published while this page was open: its old pieces are gone, so load the new one.
    if (stale && Date.now() - Number(sessionStorage.getItem('reloaded') ?? 0) > 60_000) {
      sessionStorage.setItem('reloaded', String(Date.now()))
      window.location.reload()
    }
  }, [error, stale])
  return (
    <div className="grid min-h-dvh place-items-center">
      <Empty icon={WarningOctagon} title="This page stopped working" action={<Button icon={ArrowClockwise} onClick={() => window.location.assign('/')}>Start again</Button>}>
        Your data is safe. If it keeps happening, tell your office what you were doing.
      </Empty>
    </div>
  )
}
export const Page404 = ({ children }: { children?: ReactNode }) => <>{children ?? <NotFound />}</>
