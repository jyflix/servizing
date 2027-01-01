import { BellRinging, Check, MapPin, PhoneCall, PhoneSlash, ShieldCheck, Siren, X } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { fmtPhone } from '@shared/format'
import { plural } from '@shared/money'
import { placeHi } from '@shared/placeWords'
import { MINUTE } from '@shared/time'
import { SOS_KINDS, SOS_RINGS_MS, sosGoesOn, type SosKind } from '@shared/visits'
import { useMe, type MeNow } from '@/app/me'
import { useRinging } from '@/features/gate/ringing'
import { visitorName } from '@/features/gate/words'
import { useAct, useApi, type Out } from '@/lib/api'
import { now as clockNow } from '@/lib/clock'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useAssistedClick, useNow, useWide } from '@/lib/hooks'
import { sayHere, useWords } from '@/lib/i18n'
import { sound } from '@/lib/sound'
import { toast } from '@/lib/toast'
import { useHold } from '@/lib/urgent'
import { spring } from '@/motion/tokens'
import { BackButton } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { callForHelp, correct, forget, getReady, halfWay, stopCalling, UNDO_MS, useCall, type Press } from './calling'
import { linesOf, NotSent, Numbers } from './NotSent'
import { clock, fitting, ownAlert, sosFace } from './words'

type Mine = Out['care']['mySos']
type Alert = Mine['open'][number]
type Spot = Mine['places'][number]
const HOLD_MS = 900

/** Until the server has said where help would come to, or when there is no signal: what the app knows about the role that is on. */
function spotsOf(me: MeNow): Spot[] {
  const here: Spot = { role: me.active.id, societyId: me.society?.id ?? '', society: me.society?.name ?? '', unitId: null, label: me.active.post, job: null, lines: linesOf(me) }
  if (me.active.role !== 'resident') return [here]
  const lived = me.homes.filter((h) => h.status === 'active' && h.livesHere)
  return lived.length ? lived.map((h) => ({ ...here, unitId: h.unitId, label: h.label })) : [{ ...here, label: me.homes.find((h) => h.status === 'pending')?.label ?? '' }]
}
const same = (s: Spot, p: { role?: string; unitId?: string | null }) => s.role === p.role && s.unitId === (p.unitId ?? null)
/** Whether that alert sends people here. Two posts in one society have only their names to tell them apart. */
const isAt = (s: Spot, a: Alert) => s.societyId === a.societyId && s.unitId === a.unitId && (s.unitId !== null || (s.label || s.society) === a.unit)

/**
 * Press and hold, then five seconds to change your mind. Nothing to choose and nothing to type first: the kind of help can be
 * picked while the seconds run, and if it is not, help comes anyway.
 */
export function SosPage({ back }: { back: string }) {
  const api = useApi()
  const { t } = useWords()
  const me = useMe()
  // Nobody in the flat is told about somebody the office has not confirmed yet.
  const family = me.active.role === 'resident' && !me.waiting
  const mine = useQuery(api.care.mySos.queryOptions(undefined, { staleTime: 0, refetchInterval: 15_000 }))
  const [ready, setReady] = useState(() => halfWay(me.user.id))
  const byKey = useRef(false)
  const call = useCall()
  // Only one's own call stands in the place of the button, and only while it says something about now. What somebody else at home has
  // raised is in the strip above, and takes the button from nobody.
  const own = ownAlert(mine.data?.open, useNow(10_000))
  const sent = call || ready ? undefined : own
  useHold('calling', ready !== null || call !== null)
  // Whoever opens this page is about to press, and once it is out they wait here for an answer, or look for a number. A delivery must not
  // stand in front of that. It is in the corner of this page, and answered when they want to. A phone that is left lying here rings again.
  const [fresh, setFresh] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setFresh(false), MINUTE)
    return () => clearTimeout(timer)
  }, [])
  useHold('button', fresh || sent !== undefined)
  const { list: atTheGate, open } = useRinging()
  const visitor = atTheGate.find((v) => v.status === 'waiting')

  const spots = mine.data?.places.length ? mine.data.places : spotsOf(me)
  const [picked, pick] = useState<{ role?: string; unitId?: string | null } | null>(null)
  const find = (p: { role?: string; unitId?: string | null } | null) => (p ? spots.find((s) => same(s, p)) : undefined)
  // Whoever presses again is taken to be where they were.
  const spot = find(ready) ?? find(picked) ?? (own && spots.find((s) => isAt(s, own))) ?? spots[0]!

  /** The alert that nobody had answered when its owner asked to ring everybody once more. */
  const asked = useRef<string | null>(null)
  const count = ({ key = false, elsewhere = false } = {}) => {
    sound.unlock()
    byKey.current = key
    asked.current = own?.status === 'active' && !elsewhere ? own.id : null
    // What they have said before is still true while the same call goes on, and stands there so that it can be corrected.
    setReady(getReady(me.user.id, spot, own && sosGoesOn(own, clockNow()) ? own.kind : undefined))
  }
  const drop = () => {
    forget()
    setReady(null)
  }
  // Somebody says that they are coming while the seconds run to ring everybody once more: that was all it was for. But what has been
  // corrected meanwhile, or is about to be, still has to go out, or they would come to the wrong place.
  useEffect(() => {
    if (ready && own?.id === asked.current && own?.status === 'acknowledged' && isAt(spot, own) && (ready.kind === own.kind || ready.kind === 'other')) drop()
  }, [own?.id, own?.status]) // eslint-disable-line react/exhaustive-deps
  const send = (press: Press) => {
    setReady(null)
    callForHelp(press)
  }
  const where = (at: Spot, onPick: (s: Spot) => void) => <Where spots={spots} at={at} onPick={onPick} />

  const dropped = useRef(false)
  dropped.current = ready !== null
  useEffect(() => () => {
    if (!dropped.current) return
    forget()
    toast(sayHere('SOS was not sent. You left the page before the end.', 'SOS नहीं भेजा गया। आप पेज से पहले ही निकल गए।'), { tone: 'bad' })
  }, [])

  // Somebody else has closed it in the last minutes. If they were wrong, the one who pressed has to hear of it from this page.
  const ended = mine.data?.ended
  const closed = ended?.own && !ended.endedByMe && !ended.drill ? ended : null
  return (
    // Somebody else's alert, or without a signal the bar that says so, stands above this page, and the last button still has to be in sight.
    <div className={cx('scheme-dark -mb-[calc(var(--tabbar)+0.5rem)] flex flex-col bg-[#7c1509] pb-[var(--tabbar)] text-white min-[900px]:-mb-10 min-[900px]:min-h-[calc(100dvh-var(--strip,0px))] min-[900px]:pb-0', call?.failed ? 'min-h-[calc(100dvh-2.25rem-var(--strip,0px))]' : 'min-h-[calc(100dvh-var(--strip,0px))]')}>
      <header className="flex items-center gap-1 px-4 pt-[calc(0.75rem+var(--safe-top))]">
        {!ready && (!call || call.failed) && <span className="[&_button]:text-white [&_button:hover]:bg-white/15"><BackButton to={back} /></span>}
        {!ready && !call && visitor && (
          <motion.button type="button" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.lively} onClick={() => open(visitor.id)} aria-label={t(`${visitorName(visitor)} is at the gate. Answer`, `गेट पर ${visitorName(visitor)}। जवाब दें`)} className="relative z-10 ml-auto flex min-h-11 items-center gap-2 rounded-full bg-white px-4 font-[680] text-[#14201a] active:scale-[0.97]">
            <BellRinging size={20} weight="fill" className="shrink-0" aria-hidden />
            {t('Gate', 'गेट')}
          </motion.button>
        )}
      </header>
      <AnimatePresence mode="wait" initial={false}>
        {sent ? (
          <Sent key="sent" alert={sent} lines={(spots.find((s) => s.societyId === sent.societyId) ?? spot).lines} elsewhere={spots.length > 1} onAgain={(elsewhere) => count({ elsewhere })} />
        ) : call?.failed ? (
          <NotSent key="stuck" why={call.failed.why} lines={fitting((find(call) ?? spot).lines, call.kind)} before={own && !own.drill && (own.ackBy || own.told) ? { alert: own, moved: find(call) !== undefined && !isAt(find(call)!, own) } : undefined} onStop={() => stopCalling()} />
        ) : call || ready ? (
          <Counting key="count" press={ready} kind={(ready ?? call)!.kind} byKey={byKey.current} onKind={(kind) => ready && setReady(correct(ready, { kind }))} onCancel={drop} onSend={send}>
            {where(spot, (s) => ready && setReady(correct(ready, { role: s.role, unitId: s.unitId })))}
          </Counting>
        ) : (
          // On its side the phone has no room for the words above the button, so they stand beside it. It stays in sight when they are longer than the screen.
          <motion.div key="idle" exit={{ opacity: 0, transition: { duration: 0.1 } }} className="flex flex-1 flex-col items-center px-6 pb-6 text-center sideways:grid sideways:grid-cols-2 sideways:grid-rows-[auto_1fr] sideways:items-start sideways:gap-x-6 sideways:gap-y-4 sideways:pb-3">
            <div className="flex w-full flex-col items-center">
              <h1 className="mt-2 t-display sideways:mt-0 sideways:text-[length:min(1.75rem,3.6vw)]">{t('Need help now?', 'अभी मदद चाहिए?')}</h1>
              {/* Whoever has just been helped has read that before. What counts now is how it was closed. */}
              {!closed && <p className="mx-auto mt-2 max-w-[32ch] text-balance text-lg leading-snug text-white/85">{family ? t('Guards, the supervisor, the office and your family are told at once.', 'गार्ड, सुपरवाइज़र, ऑफिस और आपके परिवार को तुरंत खबर जाएगी।') : t('The guards, the supervisor and the office are told at once.', 'गार्ड, सुपरवाइज़र और ऑफिस को तुरंत खबर जाएगी।')}</p>}
              <div className="mt-3 flex w-full flex-col items-center gap-3">
                {where(spot, pick)}
                {closed && (
                  <p className="w-full max-w-md rounded-2xl bg-white/15 px-4 py-3 text-left leading-snug" role="status">
                    {closed.endedBy ? t(`${closed.endedBy} closed your alert: ${closed.outcome.replace(/[.।]$/, '')}.`, `${closed.endedBy} ने आपका अलर्ट बंद किया: ${closed.outcome.replace(/[.।]$/, '')}।`) : t('Your alert was closed.', 'आपका अलर्ट बंद हुआ।')} <span className="font-[680]">{t('If you still need help, hold the button again.', 'अब भी मदद चाहिए तो बटन फिर से दबाकर रखें।')}</span>
                  </p>
                )}
              </div>
            </div>
            <HoldButton onDone={(key) => count({ key })} />
            <Numbers lines={spot.lines} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/**
 * Where people will run to. It stands there before anybody presses, because the app cannot know where its phone is: a guard may be at
 * home with it, and somebody with two flats in the other one.
 */
function Where({ spots, at, onPick }: { spots: Spot[]; at: Spot; onPick: (s: Spot) => void }) {
  const { t } = useWords()
  const many = new Set(spots.map((s) => s.societyId)).size > 1
  const name = (s: Spot) => (s.unitId || !s.label ? s.label || s.society : t(s.label, placeHi(s.label)))
  if (spots.length > 1)
    return (
      <div className="w-full max-w-md">
        <p className="mb-2 flex items-center justify-center gap-1.5 font-[620]"><MapPin size={20} weight="fill" aria-hidden />{t('Where are you?', 'आप कहां हैं?')}</p>
        <div className="flex flex-wrap justify-center gap-2" role="radiogroup" aria-label={t('Where are you?', 'आप कहां हैं?')}>
          {spots.map((s) => {
            const on = s === at
            return (
              <button key={`${s.role} ${s.unitId}`} type="button" role="radio" aria-checked={on} onClick={() => { haptic('tap'); onPick(s) }} className={cx('min-h-12 max-w-full rounded-2xl px-4 py-1.5 leading-tight transition-transform active:scale-[0.97]', on ? 'bg-white text-[#a92414]' : 'bg-white/15')}>
                <span className="block text-lg font-[700]">{name(s)}</span>
                {many && s.label && <span className="block t-small opacity-85">{s.society}</span>}
              </button>
            )
          })}
        </div>
      </div>
    )
  if (!at.label && !at.job) return at.society ? <p className="max-w-[34ch] text-balance leading-snug text-white/85">{t(`We can only say that you are at ${at.society}. When somebody phones you, tell them where.`, `हम सिर्फ़ इतना बता सकते हैं कि आप ${at.society} में हैं। कोई फ़ोन करे तो जगह बताएं।`)}</p> : null
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-lg">
      <span className="inline-flex items-center gap-1.5"><MapPin size={20} weight="fill" aria-hidden />{t('Help comes to', 'मदद यहां आएगी')}</span>
      {at.unitId ? <Plate label={at.label} /> : <span className="font-[720]">{at.job ? t(at.job, placeHi(at.job)) : t(at.label, placeHi(at.label))}</span>}
      {at.job && <span>{t('where your job is', 'जहां आपका काम है')}</span>}
    </p>
  )
}

function HoldButton({ onDone }: { onDone: (byKey: boolean) => void }) {
  const { t } = useWords()
  const p = useMotionValue(0)
  const run = useRef<ReturnType<typeof animate> | null>(null)
  const C = 2 * Math.PI * 132
  const offset = useTransform(p, (v) => C * (1 - v))
  const scale = useTransform(p, [0, 1], [1, 0.93])
  // With a whole hand on it, or the thumbs of both, one finger may leave and the others still press.
  const fingers = useRef(new Set<number>())
  // From the first moment on: what comes up under the finger now would break it off.
  const [down, setDown] = useState(false)
  useHold('calling', down)
  const press = (byKey: boolean) => {
    setDown(true)
    haptic('light')
    run.current = animate(p, 1, { duration: HOLD_MS / 1000, ease: 'linear', onComplete: () => { haptic('heavy'); onDone(byKey) } })
  }
  const release = () => {
    setDown(false)
    run.current?.stop()
    if (p.get() < 1) animate(p, 0, spring.calm)
  }
  const touch = (e: PointerEvent) => {
    if (fingers.current.add(e.pointerId).size === 1) press(false)
  }
  const lift = (e: PointerEvent) => {
    if (fingers.current.delete(e.pointerId) && !fingers.current.size) release()
  }
  const assisted = useAssistedClick(() => onDone(false))
  return (
    // It takes the room that is left: on a short phone, or with large letters, the numbers to call below it must stay in sight.
    <div className="relative my-3 min-h-[12rem] w-full flex-1 sideways:sticky sideways:top-[var(--strip,0px)] sideways:col-start-2 sideways:row-span-2 sideways:row-start-1 sideways:my-0 sideways:h-[calc(100dvh-4.25rem-var(--tabbar)-var(--strip,0px)-var(--safe-top))] min-[900px]:sideways:h-[calc(100dvh-4.25rem-var(--strip,0px))] sideways:min-h-[9rem]">
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="relative aspect-square max-h-[min(17.5rem,74vw)] min-h-0 flex-1">
          {[0, 0.9].map((d) => <span key={d} className="absolute inset-[8.5%] rounded-full bg-white/25 animate-ripple" style={{ animationDelay: `${d}s` }} aria-hidden />)}
          <svg viewBox="0 0 280 280" className="absolute inset-0 size-full -rotate-90" aria-hidden>
            <circle cx="140" cy="140" r="132" fill="none" stroke="#fff" strokeOpacity="0.2" strokeWidth="9" />
            <motion.circle cx="140" cy="140" r="132" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeDasharray={C} style={{ strokeDashoffset: offset }} />
          </svg>
          <motion.button
            type="button"
            style={{ scale }}
            {...assisted}
            onPointerDown={touch}
            onPointerUp={lift}
            onPointerCancel={lift}
            onPointerLeave={lift}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && (e.preventDefault(), press(true))}
            onKeyUp={release}
            aria-label={t('SOS: press and hold to call for help', 'SOS: मदद बुलाने के लिए दबाकर रखें')}
            className="absolute inset-[10%] touch-none select-none rounded-full bg-white text-[#a92414] shadow-[inset_0_-10px_0_rgb(0_0_0/0.12),0_18px_50px_-12px_rgb(0_0_0/0.6)]"
          >
            {/* Drawn, so that the letters grow and shrink with the button. */}
            <svg viewBox="0 0 224 224" className="size-full" aria-hidden><text x="112" y="137" textAnchor="middle" fontSize="72" fill="currentColor" className="font-[840] [font-stretch:112%]">SOS</text></svg>
          </motion.button>
        </div>
        <p className="mt-3 text-xl font-[660]">{t('Press and hold', 'दबाकर रखें')}</p>
      </div>
    </div>
  )
}

const secondsLeft = (press: Press) => Math.min(UNDO_MS / 1000, Math.max(0, Math.ceil((press.at + UNDO_MS - Date.now()) / 1000)))

/** `press` is gone once the seconds are over and it is on its way. What has been picked goes with it, and still stands there. */
function Counting({ press, kind, byKey, onKind, onCancel, onSend, children }: { press: Press | null; kind: SosKind; byKey: boolean; onKind: (kind: SosKind) => void; onCancel: () => void; onSend: (press: Press) => void; children: ReactNode }) {
  const { t } = useWords()
  const [left, setLeft] = useState(press ? secondsLeft(press) : 0)
  const at = press?.at
  const latest = useRef({ press, onSend })
  latest.current = { press, onSend }
  // By the clock, not by counting: a page that was put to sleep in between must not start to wait again when it is opened.
  useEffect(() => {
    const look = () => setLeft(latest.current.press ? secondsLeft(latest.current.press) : 0)
    look()
    const timer = setInterval(look, 200)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [at])
  useEffect(() => {
    if (left > 0) {
      sound.bell()
      haptic('warn')
    } else if (latest.current.press) latest.current.onSend(latest.current.press)
  }, [left])
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const focus = () => cancel.current?.focus({ preventScroll: true })
    if (!byKey) return focus()
    // The key that held the button is still down, and on this button it would call everything off.
    window.addEventListener('keyup', focus, { once: true })
    return () => window.removeEventListener('keyup', focus)
  }, []) // eslint-disable-line react/exhaustive-deps
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="flex flex-1 flex-col items-center justify-between gap-3 px-6 pb-5 pt-2 text-center">
      <p className="sr-only" role="status">{left > 0 ? t('Everyone is alerted in five seconds, unless you cancel', 'पांच सेकंड में सबको खबर जाएगी, चाहें तो रद्द करें') : t('Sending', 'भेज रहे हैं')}</p>
      <div aria-hidden>
        <p className="text-xl font-[640]">{left > 0 ? t('Calling for help in', 'मदद बुला रहे हैं') : t('Sending', 'भेज रहे हैं')}</p>
        <motion.p key={left} initial={{ scale: 1.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.lively} className="text-[min(9rem,15dvh)] font-[840] leading-[0.95] t-num">{left}</motion.p>
      </div>
      {children}
      <div className="@container w-full max-w-md">
        <p className={cx('mb-2.5 t-label text-white/80', !press && 'invisible')}>{t('What is wrong? You can skip this.', 'क्या हुआ है? चाहें तो छोड़ दें।')}</p>
        <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label={t('What is wrong?', 'क्या हुआ है?')}>
          {SOS_KINDS.filter((k) => k !== 'other').map((k) => {
            const f = sosFace[k]
            const on = kind === k
            return (
              // On a small phone with large letters there is no room for a word beside its picture, so it stands below.
              <button key={k} type="button" role="radio" aria-checked={on} disabled={!press} onClick={() => { haptic('tap'); onKind(on ? 'other' : k) }} className={cx('flex min-h-[min(4.5rem,9dvh)] flex-col items-center justify-center gap-1 rounded-2xl px-2 py-1.5 text-center text-lg font-[660] leading-tight transition-transform active:scale-[0.97] @min-[16.5rem]:flex-row @min-[16.5rem]:justify-start @min-[16.5rem]:gap-2 @min-[16.5rem]:px-3 @min-[16.5rem]:text-left @min-[19rem]:gap-3 @min-[19rem]:px-4', on ? 'bg-white text-[#a92414]' : 'bg-white/15', !press && !on && 'opacity-50')}>
                <f.icon size={30} weight="fill" className="shrink-0" aria-hidden />
                {t(f.en, f.hi)}
              </button>
            )
          })}
        </div>
      </div>
      {/* With large letters, or many places to choose from, the page is longer than the phone. This stays where the thumb is. */}
      <button ref={cancel} type="button" disabled={!press || left === 0} onClick={onCancel} className="sticky bottom-[calc(var(--tabbar)+0.75rem)] z-10 flex min-h-[min(5rem,11.5dvh)] w-full max-w-md items-center justify-center gap-3 rounded-[1.375rem] bg-white text-2xl font-[760] text-[#14201a] active:scale-[0.985] disabled:text-[#14201a]/50">
        <X size={30} weight="bold" aria-hidden />
        {t('Cancel', 'रद्द करें')}
      </button>
    </motion.div>
  )
}

/**
 * What is true at this moment. In the first minute somebody is about to answer. After that the one who waits has to know that nobody has,
 * and what else to do: an alert that says "help has been called" for half an hour is worse than none.
 */
const stageOf = (a: Alert, now: number) => {
  if (a.status === 'acknowledged') return 'coming'
  if (a.told === 0) return 'nobody'
  if (a.onlyFamily) return 'family'
  const waited = now - a.createdAt.getTime()
  if (a.backBy && waited < SOS_RINGS_MS) return 'back'
  return waited < MINUTE ? 'called' : waited < SOS_RINGS_MS ? 'waiting' : 'silent'
}

function Sent({ alert: a, lines, elsewhere, onAgain }: { alert: Alert; lines: Spot['lines']; /** There is more than one place where they could be. */ elsewhere: boolean; onAgain: (elsewhere: boolean) => void }) {
  const api = useApi()
  const { t } = useWords()
  const now = useNow(1000)
  const wide = useWide()
  const cache = useQueryClient()
  const cancel = useAct(api.care.cancelSos.mutationOptions(), {
    touch: ['care'],
    done: t('Everyone has been told you are safe', 'सबको बता दिया कि आप ठीक हैं'),
    // From the answer itself: with the line dead again, this would go on saying that somebody is on the way.
    always: (over) => cache.setQueryData(api.care.mySos.queryKey(), (old) => old && { ...old, ended: over, open: old.open.filter((x) => x.id !== over.id) }),
  })
  const face = sosFace[a.kind]
  const stage = stageOf(a, now)
  const who = a.ackBy?.split(' ')[0]
  const back = a.backBy?.split(' ')[0]
  const cannot = back && t(`${back} cannot come`, `${back} नहीं आ पा रहे`)
  const takeBack = a.cancelUntil && a.cancelUntil.getTime() > now
  const words: Record<typeof stage, [title: string, line: string]> = {
    coming: [t(`${who} is coming`, `${who} आ रहे हैं`), t('Stay where you are if it is safe.', 'सुरक्षित हों तो वहीं रुकें।')],
    called: [t('Help has been called', 'मदद बुला ली गई है'), t(`${plural(a.told ?? 0, 'person is', 'people are')} being alerted. Waiting for the first to answer.`, `${a.told} लोगों को खबर दी जा रही है। पहले जवाब का इंतज़ार है।`)],
    back: [cannot || '', a.drill ? t('Everyone has been alerted again.', 'सबको फिर से खबर दी गई है।') : t('Everyone has been alerted again. Phone one of these as well.', 'सबको फिर से खबर दी गई है। आप भी इनमें से किसी को फ़ोन करें।')],
    waiting: [t('Nobody has answered yet', 'अभी किसी ने जवाब नहीं दिया'), a.drill ? t('Their phones ring again every minute.', 'उनके फ़ोन हर मिनट फिर बजते हैं।') : t('Their phones ring again every minute. Phone one of these as well.', 'उनके फ़ोन हर मिनट फिर बजते हैं। आप भी इनमें से किसी को फ़ोन करें।')],
    silent: [cannot || t('Nobody has answered', 'किसी ने जवाब नहीं दिया'), a.drill ? t('Their phones have stopped ringing.', 'उनके फ़ोन बजने बंद हो गए हैं।') : t('Their phones have stopped ringing. Phone one of these now, or alert everyone again.', 'उनके फ़ोन बजने बंद हो गए हैं। इनमें से किसी को अभी फ़ोन करें, या सबको फिर से खबर दें।')],
    nobody: [t('Nobody could be told', 'किसी को खबर नहीं जा सकी'), t('Nobody here answers alerts in the app yet. Phone one of these now.', 'यहां अभी कोई ऐप पर अलर्ट नहीं देखता। इनमें से किसी को अभी फ़ोन करें।')],
    family: [t('Only your family has been told', 'सिर्फ़ आपके परिवार को खबर गई'), t('Nobody else here answers alerts in the app yet. Phone one of these now.', 'यहां और कोई अभी ऐप पर अलर्ट नहीं देखता। इनमें से किसी को अभी फ़ोन करें।')],
  }
  const [title, line] = words[stage]
  const alone = !a.drill && stage !== 'coming' && stage !== 'called'
  const rings = stage === 'called' || stage === 'back' || stage === 'waiting'
  const Mark = stage === 'coming' ? Check : rings ? face.icon : PhoneSlash
  return (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={spring.calm} className="flex flex-1 flex-col items-center justify-between gap-4 px-6 pb-5 text-center">
      {/* Beside the way back, not below it: on a short phone the numbers and the button have to be in sight. */}
      <div className={cx('flex flex-col items-center', alone ? '-mt-7' : 'pt-1')}>
        <span className={cx('relative grid place-items-center', alone ? 'size-[min(5.5rem,10.5dvh)]' : 'size-[min(8rem,15dvh)]')} aria-hidden>
          {rings && <span className="absolute inset-0 rounded-full bg-white/40 animate-ripple" />}
          <motion.span key={stage} initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={spring.lively} className={cx('relative grid size-[88%] place-items-center rounded-full [&>svg]:size-[54%]', stage === 'coming' ? 'bg-[#1c7d48]' : 'bg-white text-[#a92414]')}>
            <Mark weight={stage === 'coming' ? 'bold' : 'fill'} />
          </motion.span>
        </span>
        {/* Not the running clock below it: read out every second, nothing else could be heard. */}
        <div role="status" aria-live="assertive">
          <h1 className="mt-[min(1.25rem,2dvh)] t-display">{title}</h1>
          <p className="mx-auto mt-2.5 max-w-[32ch] text-balance text-lg leading-snug text-white/85">{line}</p>
        </div>
        <p className="mt-[min(0.75rem,1.25dvh)] text-3xl font-[760] t-num" role="timer" aria-live="off">{clock(now - a.createdAt.getTime())}</p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-white/85">
          <MapPin size={18} weight="fill" aria-hidden />
          {a.unitId ? <Plate label={a.unit} size="s" /> : a.unit !== a.society && <span className="font-[680] text-white">{t(a.unit, placeHi(a.unit))}</span>}
          <span>{a.society}</span>
          {a.note && <span>{a.note}</span>}
          {takeBack && !a.drill && elsewhere && <button type="button" onClick={() => onAgain(true)} aria-label={t('I am somewhere else', 'मैं कहीं और हूं')} className="min-h-10 rounded-full bg-white/15 px-3.5 font-[660] text-white">{t('Change', 'बदलें')}</button>}
        </div>
        {a.drill && <p className="mt-3 rounded-full bg-white/20 px-4 py-1 font-[650]">{t('This is a drill', 'यह अभ्यास है')}</p>}
      </div>
      {alone && <Numbers large lines={fitting(lines, a.kind).slice(0, 4)} />}
      <div className="w-full max-w-md space-y-3">
        {a.ackPhone && <a href={`tel:${a.ackPhone}`} className="flex min-h-16 items-center justify-center gap-3 rounded-[1.25rem] bg-white text-xl font-[720] text-[#14201a]"><PhoneCall size={26} weight="fill" aria-hidden />{t(`Call ${who}`, `${who} को फ़ोन करें`)}{wide && <span className="t-num">{fmtPhone(a.ackPhone)}</span>}</a>}
        {takeBack && (
          <button type="button" disabled={cancel.busy} onClick={() => void cancel.run({ alertId: a.id })} className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-white/15 font-[660]"><ShieldCheck size={24} weight="bold" aria-hidden />{t('I am safe. It was a mistake.', 'मैं ठीक हूं। गलती से दबा।')}</button>
        )}
        {/* This stands where the SOS button was, so from here as well help is one tap away: whoever came may have left, and practice may have turned real. */}
        {(!takeBack || a.drill) && (
          <button type="button" onClick={() => onAgain(false)} className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-white/15 text-lg font-[680]"><Siren size={24} weight="fill" aria-hidden />{a.drill ? t('I really need help', 'मुझे सच में मदद चाहिए') : stage === 'coming' ? t('I need help again', 'मुझे फिर मदद चाहिए') : t('Alert everyone again', 'सबको फिर से खबर दें')}</button>
        )}
        {!alone && <Numbers lines={fitting(lines, a.kind)} />}
      </div>
    </motion.div>
  )
}
