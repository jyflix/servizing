import { Check, PhoneCall, ShieldCheck, WifiSlash, X } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { SOS_KINDS, type SosKind } from '@shared/visits'
import { useMe, useSociety } from '@/app/me'
import { useAct, useApi, useApiClient, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useAssistedClick, useNow } from '@/lib/hooks'
import { sayHere, useWords } from '@/lib/i18n'
import { refresh } from '@/lib/refresh'
import { sound } from '@/lib/sound'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Spinner } from '@/ui/Button'
import { BackButton } from '@/ui/Page'
import { callForHelp, stopCalling, useCall } from './calling'
import { clock, numberHi, sosFace } from './words'

type Alert = Out['care']['mySos']['open'][number]
const HOLD_MS = 900
const UNDO_SECONDS = 5

/**
 * Press and hold, then five seconds to change your mind. Nothing to choose and nothing to type first: the kind of help can be
 * picked while the seconds run, and if it is not, help comes anyway.
 */
export function SosPage({ back }: { back: string }) {
  const api = useApi()
  const client = useApiClient()
  const cache = useQueryClient()
  const { t } = useWords()
  const me = useMe()
  // Nobody in the flat is told about somebody the office has not confirmed yet.
  const resident = me.active.role === 'resident' && !me.waiting
  const mine = useQuery(api.care.mySos.queryOptions(undefined, { staleTime: 0, refetchInterval: 15_000 }))
  const [counting, setCounting] = useState(false)
  const call = useCall()
  // One's own comes first, also before what somebody else at home has raised: that one says nothing about this one.
  const own = mine.data?.open.find((a) => a.mine)
  const sent = own ?? (call || counting ? undefined : mine.data?.open[0])
  const send = (kind: SosKind) => {
    setCounting(false)
    callForHelp(kind, {
      raise: (k, tap) => client.care.raiseSos.mutate({ kind: k }, { context: { tap } }),
      arrived: (alert) => {
        // From the answer itself, so that it stands here even if the line is dead again before anything else can be asked.
        cache.setQueryData(api.care.mySos.queryKey(), (old) => ({ now: old?.now ?? alert.createdAt, ended: old?.ended ?? null, open: [alert, ...(old?.open ?? []).filter((a) => a.id !== alert.id)] }))
        refresh(cache, ['care'])
        if (!location.pathname.endsWith('/sos')) toast(sayHere('Help has been called', 'मदद बुला ली गई है'), { tone: 'good' })
      },
    })
  }
  const dropped = useRef(false)
  dropped.current = counting
  useEffect(() => () => {
    if (dropped.current) toast(sayHere('SOS was not sent. You left the page before the end.', 'SOS नहीं भेजा गया। आप पेज से पहले ही निकल गए।'), { tone: 'bad' })
  }, [])
  return (
    // Without a signal the bar that says so stands above this page, and the last button still has to be in sight.
    <div className={cx('scheme-dark -mb-[calc(var(--tabbar)+0.5rem)] flex flex-col bg-[#7c1509] pb-[var(--tabbar)] text-white min-[900px]:-mb-10 min-[900px]:min-h-dvh min-[900px]:pb-0', call?.failed ? 'min-h-[calc(100dvh-2.25rem)]' : 'min-h-dvh')}>
      <header className="flex items-center gap-1 px-4 pt-[calc(0.75rem+var(--safe-top))]">
        {!counting && (!call || call.failed) && <span className="[&_button]:text-white [&_button:hover]:bg-white/15"><BackButton to={back} /></span>}
      </header>
      <AnimatePresence mode="wait" initial={false}>
        {sent ? (
          <Sent key="sent" alert={sent} />
        ) : call?.failed ? (
          <NotSent key="stuck" why={call.failed.why} onStop={() => stopCalling()} />
        ) : call || counting ? (
          <Counting key="count" calling={call !== null} onCancel={() => setCounting(false)} onSend={send} />
        ) : (
          <motion.div key="idle" exit={{ opacity: 0, transition: { duration: 0.1 } }} className="flex flex-1 flex-col items-center justify-between px-6 pb-8 text-center">
            <div>
              <h1 className="mt-4 t-display">{t('Need help now?', 'अभी मदद चाहिए?')}</h1>
              <p className="mx-auto mt-3 max-w-[32ch] text-lg text-white/85">{resident ? t('Guards, the supervisor, the office and your family are told at once.', 'गार्ड, सुपरवाइज़र, ऑफिस और आपके परिवार को तुरंत खबर जाएगी।') : t('The guards, the supervisor and the office are told at once.', 'गार्ड, सुपरवाइज़र और ऑफिस को तुरंत खबर जाएगी।')}</p>
            </div>
            <HoldButton onDone={() => { sound.unlock(); setCounting(true) }} />
            <Numbers />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function HoldButton({ onDone }: { onDone: () => void }) {
  const { t } = useWords()
  const p = useMotionValue(0)
  const run = useRef<ReturnType<typeof animate> | null>(null)
  const C = 2 * Math.PI * 132
  const offset = useTransform(p, (v) => C * (1 - v))
  const scale = useTransform(p, [0, 1], [1, 0.93])
  const press = () => {
    haptic('light')
    run.current = animate(p, 1, { duration: HOLD_MS / 1000, ease: 'linear', onComplete: () => { haptic('heavy'); onDone() } })
  }
  const release = () => {
    run.current?.stop()
    if (p.get() < 1) animate(p, 0, spring.calm)
  }
  const assisted = useAssistedClick(onDone)
  return (
    // As large as fits: on a short phone, or with large letters, the numbers to call below it must stay in sight.
    <div className="my-4 flex w-full flex-col items-center overflow-x-clip [--dial:min(17.5rem,74vw,max(9.5rem,calc(100dvh-28.4rem)))]">
      <div className="relative grid size-[var(--dial)] place-items-center">
        {[0, 0.9].map((d) => <span key={d} className="absolute inset-[8.5%] rounded-full bg-white/25 animate-ripple" style={{ animationDelay: `${d}s` }} aria-hidden />)}
        <svg viewBox="0 0 280 280" className="absolute inset-0 size-full -rotate-90" aria-hidden>
          <circle cx="140" cy="140" r="132" fill="none" stroke="#fff" strokeOpacity="0.2" strokeWidth="9" />
          <motion.circle cx="140" cy="140" r="132" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeDasharray={C} style={{ strokeDashoffset: offset }} />
        </svg>
        <motion.button
          type="button"
          style={{ scale }}
          {...assisted}
          onPointerDown={press}
          onPointerUp={release}
          onPointerCancel={release}
          onPointerLeave={release}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && (e.preventDefault(), press())}
          onKeyUp={release}
          aria-label={t('SOS: press and hold to call for help', 'SOS: मदद बुलाने के लिए दबाकर रखें')}
          className="relative grid size-[80%] touch-none select-none place-items-center rounded-full bg-white text-[#a92414] shadow-[inset_0_-10px_0_rgb(0_0_0/0.12),0_18px_50px_-12px_rgb(0_0_0/0.6)]"
        >
          <span className="text-[calc(var(--dial)*0.257)] font-[840] leading-none [font-stretch:112%]">SOS</span>
        </motion.button>
      </div>
      <p className="mt-3 text-xl font-[660]">{t('Press and hold', 'दबाकर रखें')}</p>
    </div>
  )
}

function Counting({ onCancel, onSend, calling }: { onCancel: () => void; onSend: (kind: SosKind) => void; /** The seconds are over, and it is on its way. */ calling: boolean }) {
  const { t } = useWords()
  const [left, setLeft] = useState(calling ? 0 : UNDO_SECONDS)
  const [kind, setKind] = useState<SosKind>('other')
  const latest = useRef({ kind, onSend, calling })
  latest.current = { kind, onSend, calling }
  useEffect(() => {
    if (left === 0) {
      if (!latest.current.calling) latest.current.onSend(latest.current.kind)
      return
    }
    sound.bell()
    haptic('warn')
    const timer = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(timer)
  }, [left])
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="flex flex-1 flex-col items-center justify-between px-6 pb-8 pt-6 text-center">
      <div>
        <p className="text-xl font-[640]" role="status">{left > 0 ? t('Calling for help in', 'मदद बुला रहे हैं') : t('Sending', 'भेज रहे हैं')}</p>
        <motion.p key={left} initial={{ scale: 1.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.lively} className="text-[9rem] font-[840] leading-[0.95] t-num">{left}</motion.p>
      </div>
      <div className="w-full max-w-md">
        <p className="mb-3 t-label text-white/80">{t('What is wrong? You can skip this.', 'क्या हुआ है? चाहें तो छोड़ दें।')}</p>
        <div className="grid grid-cols-2 gap-2.5" role="radiogroup">
          {SOS_KINDS.filter((k) => k !== 'other').map((k) => {
            const f = sosFace[k]
            const on = kind === k
            return (
              <button key={k} type="button" role="radio" aria-checked={on} onClick={() => { haptic('tap'); setKind(on ? 'other' : k) }} className={cx('flex min-h-[4.5rem] items-center gap-3 rounded-2xl px-4 text-left text-lg font-[660] transition-transform active:scale-[0.97]', on ? 'bg-white text-[#a92414]' : 'bg-white/15')}>
                <f.icon size={30} weight="fill" aria-hidden />
                {t(f.en, f.hi)}
              </button>
            )
          })}
        </div>
      </div>
      <button type="button" disabled={calling || left === 0} onClick={onCancel} className="flex min-h-20 w-full max-w-md items-center justify-center gap-3 rounded-[1.375rem] bg-white text-2xl font-[760] text-[#14201a] active:scale-[0.985] disabled:opacity-60">
        <X size={30} weight="bold" aria-hidden />
        {t('Cancel', 'रद्द करें')}
      </button>
    </motion.div>
  )
}

/**
 * No signal, and somebody needs help. The one thing that must not happen is that they wait for people who know nothing about it, so
 * this says so first and puts the numbers that need no internet under the thumb. The phone keeps trying meanwhile, see `calling.ts`.
 */
function NotSent({ why, onStop }: { why: string; onStop: () => void }) {
  const { t } = useWords()
  return (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={spring.calm} className="flex flex-1 flex-col items-center justify-between gap-5 px-6 pb-6 pt-1 text-center">
      <div className="flex flex-col items-center" role="alert">
        <span className="grid size-[min(6rem,11dvh)] place-items-center rounded-full bg-white text-[#a92414]"><WifiSlash weight="bold" className="size-[54%]" aria-hidden /></span>
        <h1 className="mt-4 t-display">{t('Nobody has been told yet', 'अभी किसी को खबर नहीं गई')}</h1>
        <p className="mt-3 max-w-[30ch] text-lg text-white/90">{why || t('There is no connection.', 'नेटवर्क नहीं है।')} {t('Call one of these now.', 'अभी फ़ोन करें।')}</p>
      </div>
      <Numbers large />
      <div className="w-full max-w-md space-y-3">
        <p className="flex min-h-7 items-center justify-center gap-2.5 text-lg font-[620]" role="status"><Spinner size={22} />{t('We keep trying as well', 'हम भी भेजने की कोशिश कर रहे हैं')}</p>
        <button type="button" onClick={onStop} className="min-h-14 w-full rounded-2xl bg-white/15 font-[660]">{t('I am safe now', 'मैं अब ठीक हूं')}</button>
      </div>
    </motion.div>
  )
}

function Sent({ alert: a }: { alert: Alert }) {
  const api = useApi()
  const { t } = useWords()
  const now = useNow(1000)
  const cache = useQueryClient()
  const cancel = useAct(api.care.cancelSos.mutationOptions(), {
    touch: ['care'],
    done: t('Everyone has been told you are safe', 'सबको बता दिया कि आप ठीक हैं'),
    // From the answer itself: with the line dead again, this would go on saying that somebody is on the way.
    onDone: (over) => cache.setQueryData(api.care.mySos.queryKey(), (old) => old && { ...old, ended: over, open: old.open.filter((x) => x.id !== over.id) }),
  })
  const face = sosFace[a.kind]
  const seen = a.status === 'acknowledged'
  return (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={spring.calm} className="flex flex-1 flex-col items-center justify-between gap-4 px-6 pb-6 pt-2 text-center">
      <div className="flex flex-col items-center" role="status" aria-live="assertive">
        <span className="relative grid size-[min(8rem,15dvh)] place-items-center">
          {!seen && <span className="absolute inset-0 rounded-full bg-white/40 animate-ripple" aria-hidden />}
          <motion.span key={a.status} initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={spring.lively} className={cx('relative grid size-[88%] place-items-center rounded-full [&>svg]:size-[54%]', seen ? 'bg-[#1c7d48]' : 'bg-white text-[#a92414]')}>
            {seen ? <Check weight="bold" /> : <face.icon weight="fill" />}
          </motion.span>
        </span>
        <h1 className="mt-[min(1.5rem,2.5dvh)] t-display">{seen ? t(`${a.ackBy?.split(' ')[0]} is coming`, `${a.ackBy?.split(' ')[0]} आ रहे हैं`) : t('Help has been called', 'मदद बुला ली गई है')}</h1>
        <p className="mt-3 max-w-[30ch] text-lg text-white/85">{seen ? t('Stay where you are if it is safe.', 'सुरक्षित हों तो वहीं रुकें।') : t('Everyone on duty is being alerted. Waiting for the first person to answer.', 'ड्यूटी पर सभी को खबर दी जा रही है। पहले जवाब का इंतज़ार है।')}</p>
        <p className="mt-[min(1rem,1.5dvh)] text-3xl font-[760] t-num">{clock(now - a.createdAt.getTime())}</p>
        {a.drill && <p className="mt-3 rounded-full bg-white/20 px-4 py-1 font-[650]">{t('This is a drill', 'यह अभ्यास है')}</p>}
      </div>
      <div className="w-full max-w-md space-y-3">
        {a.ackPhone && <a href={`tel:${a.ackPhone}`} className="flex min-h-16 items-center justify-center gap-3 rounded-[1.25rem] bg-white text-xl font-[720] text-[#14201a]"><PhoneCall size={26} weight="fill" aria-hidden />{t(`Call ${a.ackBy?.split(' ')[0]}`, `${a.ackBy?.split(' ')[0]} को फ़ोन करें`)}</a>}
        {a.mine && a.cancelUntil && a.cancelUntil.getTime() > now && (
          <button type="button" disabled={cancel.busy} onClick={() => void cancel.run({ alertId: a.id })} className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-white/15 font-[660]"><ShieldCheck size={24} weight="bold" aria-hidden />{t('I am safe. It was a mistake.', 'मैं ठीक हूं। गलती से दबा।')}</button>
        )}
        <Numbers />
      </div>
    </motion.div>
  )
}

/** The numbers to call. `large` is for when they are the only way left. */
function Numbers({ large }: { large?: boolean }) {
  const society = useSociety()
  const me = useMe()
  const { t } = useWords()
  const list = [...(society.gatePhone && me.active.role !== 'guard' ? [{ label: t('Main gate', 'मेन गेट'), phone: society.gatePhone }] : []), ...society.emergency].slice(0, 4)
  return (
    <div className="grid w-full max-w-md gap-2" style={{ gridTemplateColumns: `repeat(${large ? Math.min(2, list.length) : Math.min(4, list.length)}, minmax(0, 1fr))` }}>
      {list.map((n) => (
        <a key={n.label} href={`tel:${n.phone}`} className={large ? 'flex min-h-20 items-center gap-2.5 rounded-2xl bg-white px-3 text-left text-[#a92414] active:scale-[0.98]' : 'flex flex-col items-center rounded-2xl bg-black/20 px-1 py-3 text-center active:bg-black/35'}>
          <PhoneCall size={large ? 28 : 20} weight="fill" className="shrink-0" aria-hidden />
          <span className={cx('min-w-0 leading-tight', !large && 'mt-1 flex flex-1 flex-col justify-between')}>
            <span className={cx('block [overflow-wrap:anywhere]', large ? 'text-lg font-[720] [font-stretch:92%]' : 't-small [font-stretch:92%]')}>{t(n.label, numberHi(n.label))}</span>
            <span className={cx('block text-[0.9375rem] font-[720] t-num', large && 'text-[#14201a]')}>{n.phone.length > 5 ? t('Call', 'फ़ोन') : n.phone}</span>
          </span>
        </a>
      ))}
    </div>
  )
}
