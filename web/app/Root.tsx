import { ArrowClockwise, Compass, WarningOctagon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { isRouteErrorResponse, Navigate, Outlet, ScrollRestoration, useLocation, useRouteError } from 'react-router'
import { can, roleInfo } from '@shared/roles'
import { stopCalling, useCall } from '@/features/care/calling'
import { useCallLine } from '@/features/care/line'
import { KeptNumbers, keptHelpLines, NotSent, useKeptHelpLines } from '@/features/care/NotSent'
import { SosPage } from '@/features/care/SosPage'
import { SosRecord } from '@/features/care/SosRecord'
import { Bell } from '@/features/gate/Bell'
import { ApiProvider, isSignedOut, sayError, useAct, useApi } from '@/lib/api'
import { useSlow } from '@/lib/hooks'
import { LangProvider, settleLang, useDoorLang, useWords } from '@/lib/i18n'
import { inSight, roam } from '@/lib/keys'
import { LiveProvider } from '@/lib/live'
import { session } from '@/lib/session'
import { useHeld } from '@/lib/urgent'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Empty, Toaster } from '@/ui/Feedback'
import { SosAlarm } from './SosAlarm'
import { leads } from './leads'
import { MeProvider, useMeQuery } from './me'
import { OtherRole, type Meant } from './OtherRole'
import { PageChanges } from './PageChanges'
import { ThisPhone } from './push'
import { OPEN, rememberHome } from './roles'
import { Splash } from './Shell'
import { FindFlat, Waiting } from './SignIn'
import { useTheme } from './theme'

export function Root() {
  useEffect(() => {
    window.addEventListener('keydown', roam)
    window.addEventListener('focusin', inSight)
    return () => {
      window.removeEventListener('keydown', roam)
      window.removeEventListener('focusin', inSight)
    }
  }, [])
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

/** Decides what someone may see before any page does: sign in, set up, wait for approval, or go to work. */
function Gatekeeper() {
  const { pathname, search } = useLocation()
  const api = useApi()
  const me = useMeQuery()
  const status = useQuery(api.auth.status.queryOptions(undefined, { staleTime: 5 * 60_000 }))
  const signedOut = me.isError && isSignedOut(me.error)
  useCallLine(me.data?.user.id, signedOut)
  useKeptHelpLines(me.data)
  useTheme(me.data?.active?.role === 'guard')
  // Before the pages below look at how much room there is for something.
  useLayoutEffect(() => {
    document.documentElement.dataset.large = me.data?.user.largeText ? '1' : ''
  }, [me.data?.user.largeText])
  const at = me.data?.active && roleInfo[me.data.active.role].home
  useEffect(() => {
    if (at) rememberHome(at)
  }, [at])
  /** Which role this page was on a moment ago. When it is another by now, somebody has changed it, here or in another tab. */
  const on = me.data?.active?.id
  const was = useRef(on)
  useEffect(() => void (was.current = on), [on])

  // As long as somebody is calling for help nothing else about them changes. Another role, taken here or in another tab, has other pages, and
  // the call would be lost with this one.
  const calling = useHeld('calling')
  const still = useRef(me.data)
  if (!calling) still.current = me.data

  const door = useDoorLang()
  const speak = useAct(api.me.update.mutationOptions(), { quiet: true, feel: 'none', touch: ['me'], byItself: true })
  const own = me.data?.user.lang
  // Somebody who chose Hindi before signing in means it for good.
  useEffect(() => {
    if (!own || !door.tapped) return
    if (own === door.lang) settleLang()
    else void speak.run({ lang: door.lang })
  }, [own, door]) // eslint-disable-line react/exhaustive-deps

  if (OPEN.test(pathname)) {
    if (status.data?.setupNeeded && !pathname.startsWith('/setup')) return <Navigate to="/setup" replace />
    if (status.data && !status.data.setupNeeded && pathname.startsWith('/setup')) return <Navigate to="/login" replace />
    // What was known before is still there when somebody has been signed out from elsewhere, and does not count any more.
    if (me.data && !signedOut && /^\/(login|setup)/.test(pathname)) return <Navigate to="/" replace />
    return <LangProvider lang={door.lang}><Outlet /></LangProvider>
  }
  if (signedOut && status.data) {
    if (session.framed) return <Splash><p className="text-ink-2">This seat has been signed out. Reload the stage to start again.</p></Splash>
    return <Navigate to={status.data.setupNeeded ? '/setup' : status.data.demo ? '/demo' : '/login'} replace />
  }
  // Only when nothing is known yet. If the answer from before is still here, a dropped line is no reason to take away what somebody is doing.
  // Somebody who is signed out waits to hear which page that leads to.
  if (!me.data) {
    const asked = signedOut ? status : me
    return (
      <LangProvider lang={door.lang}>
        <Unheard why={asked.error && sayError(asked.error)} busy={asked.isFetching} retry={asked.refetch} />
      </LangProvider>
    )
  }

  const m = still.current ?? me.data
  const lang = door.tapped ? door.lang : m.user.lang
  if (!m.active || !m.user.name) return <LangProvider lang={lang}><FindFlat name={m.user.name} phone={m.user.phone} /></LangProvider>
  // Until the office agrees they may call for help, see what became of it and see to their own account, and nothing else.
  const alert = /^(?:\/resident)?\/sos(?:\/([\w-]*))?$/.exec(pathname)
  if (m.waiting)
    return (
      <MeProvider me={m}>
        <LangProvider lang={lang}>
          <LiveProvider who={m.active.id}>
            <Bell>
              <div className="pt-[var(--strip,0px)]">{!alert ? <Waiting society={m.society?.name ?? ''} flat={m.homes[0]?.label ?? ''} helpdesk={m.society?.helpdesk.phone ?? ''} /> : alert[1] ? <SosRecord back="/" id={alert[1]} /> : <SosPage back="/" />}</div>
            </Bell>
            <SosAlarm />
          </LiveProvider>
        </LangProvider>
      </MeProvider>
    )

  const home = roleInfo[m.active.role].home
  // The SOS button is the same one in every role. Nobody who is about to press it is taken to the first page.
  if (pathname.endsWith('/sos') && pathname !== `${home}/sos` && can(m.active.role, 'sos.raise')) return <Navigate to={`${home}/sos`} replace />
  const link = pathname + search
  const { to, others } = leads(link, { active: m.active, hats: m.hats })
  if (others) {
    const meant: Meant | null = others.length && (was.current ?? on) === on ? { meant: link } : null
    return <Navigate to={home} state={meant} replace />
  }
  if (to !== link) return <Navigate to={to} replace />
  return (
    <MeProvider me={m}>
      <LangProvider lang={lang} own>
        <LiveProvider who={m.active.id}>
          <Bell>
            <Outlet />
            <OtherRole />
          </Bell>
          <SosAlarm />
          <ThisPhone />
        </LiveProvider>
      </LangProvider>
    </MeProvider>
  )
}

/** Most answers are there before anybody has read a word. */
const SOON_MS = 4000

/** The society has not answered yet. On a line that hangs nobody is told that it is dead for a long time, and somebody may need help now. */
function Unheard({ why, busy, retry }: { why: string | null; busy: boolean; retry: () => unknown }) {
  const { t } = useWords()
  const late = useSlow(true, SOON_MS)
  // There is no error while it asks again, and what was said about the last one stays.
  const [said, setSaid] = useState(why)
  if (why && why !== said) setSaid(why)
  // It goes on asking by itself: a tablet at the gate that was switched on before the router has nobody standing by to tap.
  useEffect(() => {
    const timer = busy ? undefined : setTimeout(retry, 6000)
    return () => clearTimeout(timer)
  }, [busy, retry])
  // Somebody pressed SOS, and then the page was loaded again without a signal.
  const call = useCall()
  const [lines] = useState(keptHelpLines)
  if (call)
    return (
      <main className="scheme-dark flex min-h-dvh flex-col bg-[#7c1509] pt-[calc(3.75rem+var(--safe-top))] text-white">
        <NotSent why={call.failed?.why ?? ''} lines={lines} onStop={() => stopCalling()} />
      </main>
    )
  if (!said && !late) return <Splash />
  return (
    <Splash>
      <p className="max-w-[34ch] font-[600]" role="alert">{said ?? t('No answer yet. Still trying.', 'अभी जवाब नहीं आया। कोशिश जारी है।')}</p>
      {said && <Button icon={ArrowClockwise} onClick={() => void retry()} busy={busy}>{t('Try again', 'फिर से कोशिश करें')}</Button>}
      <KeptNumbers />
    </Splash>
  )
}

export function NotFound({ home = '/' }: { home?: string }) {
  const { t } = useWords()
  return (
    <Empty icon={Compass} title={t('There is nothing at this address', 'यहां कुछ नहीं है')} action={<Button onClick={() => window.location.assign(home)}>{t('Go home', 'होम पर जाएं')}</Button>}>
      {t('The link may be old, or it belongs to another role.', 'लिंक पुराना हो सकता है, या किसी दूसरी भूमिका का है।')}
    </Empty>
  )
}

/** The last safety net: a sentence and a way out, never a white page. */
export function Crash() {
  const error = useRouteError()
  const { t } = useWords()
  const stale = error instanceof Error && /dynamically imported module|Importing a module script failed|Failed to fetch/.test(error.message)
  useEffect(() => {
    if (!isRouteErrorResponse(error)) console.error(error)
    // A new version was published while this page was open: its old pieces are gone, so load the new one. Without a connection the
    // browser would only show its own error in place of this page.
    if (stale && navigator.onLine && Date.now() - Number(sessionStorage.getItem('reloaded') ?? 0) > 60_000) {
      sessionStorage.setItem('reloaded', String(Date.now()))
      window.location.reload()
    }
  }, [error, stale])
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 px-5 pb-8">
      <Empty icon={WarningOctagon} title={t('This page stopped working', 'यह पेज रुक गया')} action={<Button icon={ArrowClockwise} onClick={() => window.location.assign('/')}>{t('Start again', 'फिर से शुरू करें')}</Button>}>
        {t('Your data is safe. If it keeps happening, tell your office what you were doing.', 'आपकी जानकारी सुरक्षित है। बार-बार हो तो ऑफिस को बताएं कि आप क्या कर रहे थे।')}
      </Empty>
      <KeptNumbers />
    </div>
  )
}
export const Page404 = ({ children }: { children?: ReactNode }) => <>{children ?? <NotFound />}</>
