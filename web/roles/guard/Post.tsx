import { ArrowsClockwise, Check, HandPalm, Hash, MapPin, Package, PhoneCall, QrCode, ShieldWarning, SignIn, X } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { fmtTime, HOUR, MINUTE } from '@shared/time'
import { placeHi } from '@shared/placeWords'
import { GateScene } from '@/art/GateScene'
import { useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { kindFace, visitorName } from '@/features/gate/words'
import { DutyFirst } from '@/features/team/DutyFirst'
import { useAct, useApi, type Out } from '@/lib/api'
import { now as clock } from '@/lib/clock'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useModal, useNow, useStored, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { goto, useGo } from '@/lib/nav'
import { sound } from '@/lib/sound'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Chips, Field, Input } from '@/ui/Form'
import { Lamp } from '@/ui/Lamp'
import { Ticker } from '@/ui/Moments'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Row, Rows, Section } from '@/ui/Surface'
import { Countdown } from '@/ui/Time'
import { CodeSheet } from './CodeSheet'
import { KeepParcel } from './KeepParcel'
import { pad } from './kinds'

type Board = Out['gate']['board']
export type Waiting = Board['waiting'][number]

/** The guard's post: who is waiting, a pad for whoever comes next, and the code box. Everything else is one tab away. */
export function Post() {
  const api = useApi()
  const { t } = useWords()
  const q = useQuery(api.gate.board.queryOptions(undefined, { staleTime: 0, refetchInterval: 30_000 }))
  const wide = useWide()
  const [code, setCode] = useState<'keys' | 'scan' | null>(null)
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PostHeader board={q.data} />
      <div className={cx('px-4 pt-4 md:px-6', wide && 'grid grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] items-start gap-6')}>
        {!wide && <div className="mb-4 empty:hidden"><DutyFirst /></div>}
        <Await query={q} skeleton={<span />}>
          {(b) => <Queue board={b} />}
        </Await>
        <div className={cx('space-y-4', wide ? 'row-start-1' : 'mt-4')}>
          {wide && <DutyFirst />}
          <Pad />
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <Button size="xl" tone="line" icon={Hash} onClick={() => setCode('keys')}>
              {t('Pass code', 'पास कोड')}
            </Button>
            <Button size="xl" tone="line" aria-label={t('Scan a pass', 'पास स्कैन करें')} onClick={() => setCode('scan')}>
              <QrCode size={34} weight="bold" />
            </Button>
          </div>
          {q.data && q.data.expected.length > 0 && <Expected list={q.data.expected} onCode={() => setCode('keys')} />}
        </div>
      </div>
      <CodeSheet mode={code} onClose={() => setCode(null)} onMode={setCode} />
      <Verdicts board={q.data} />
    </div>
  )
}

export const useGateName = () => {
  const society = useSociety()
  const [stored, set] = useStored('my-gate', society.gates[0] ?? 'Main gate')
  return [society.gates.includes(stored) ? stored : (society.gates[0] ?? 'Main gate'), set] as const
}

/** By itself, so that the page around it is not drawn anew every second of the day. */
function Clock() {
  const [h, ap] = fmtTime(useNow(1000)).split(' ')
  return <p className="mr-1 whitespace-nowrap text-right leading-none"><span className="text-[clamp(1.375rem,7vw,1.75rem)] font-[780] t-num">{h}</span> <span className="t-label">{ap}</span></p>
}

/** Enamel blue with the barrier's stripes along its foot. You always know you are at the gate. */
function PostHeader({ board }: { board?: Board }) {
  const { t } = useWords()
  const go = useGo()
  const society = useSociety()
  const [gate, setGate] = useGateName()
  const [choose, setChoose] = useState(false)
  const waiting = board?.waiting.filter((v) => v.status === 'waiting' || v.status === 'no_reply').length ?? 0
  return (
    <header className="relative bg-[#1d3ba8] pt-[var(--safe-top)] text-white min-[900px]:mx-6 min-[900px]:mt-5 min-[900px]:overflow-hidden min-[900px]:rounded-card">
      <div className="flex items-start justify-between px-5 pt-4">
        <button type="button" disabled={society.gates.length < 2} onClick={() => setChoose(true)} className="min-h-11 min-w-0 pr-2 text-left">
          <span className="flex items-center gap-1.5 t-label text-white/80"><MapPin size={16} weight="fill" className="shrink-0" aria-hidden /><span className="truncate">{society.name}</span></span>
          <span className="mt-0.5 block text-[clamp(1.25rem,6.2vw,1.5rem)] font-[780] leading-tight [font-stretch:110%]">{t(gate, placeHi(gate))}</span>
        </button>
        <h1 className="sr-only">{t(gate, placeHi(gate))}</h1>
        <div className="flex shrink-0 items-center gap-1 [&_button]:shrink-0 [&_button]:text-white [&_button:hover]:bg-white/15">
          <Clock />
          <TopActions />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2.5 px-5 pb-6 pt-4">
        <Count n={waiting} label={t('Waiting', 'इंतज़ार में')} hot={waiting > 0} />
        <Count n={board?.inside.length ?? 0} label={t('Inside', 'अंदर')} warn={board?.inside.filter((v) => v.overstay).length} onClick={() => go('/guard/inside', 'tab')} />
        <Count n={board?.parcelsHeld ?? 0} label={t('Parcels', 'पार्सल')} onClick={() => go('/guard/parcels', 'tab')} />
      </div>
      <div className="stripes h-2.5" />
      <Sheet open={choose} onClose={() => setChoose(false)} title={t('Which gate are you at?', 'आप किस गेट पर हैं?')}>
        <Rows>{society.gates.map((g) => <Row key={g} title={t(g, placeHi(g))} end={g === gate ? <Check size={22} weight="bold" /> : undefined} onClick={() => { setGate(g); setChoose(false) }} />)}</Rows>
      </Sheet>
    </header>
  )
}

function Count({ n, label, hot, warn, onClick }: { n: number; label: string; hot?: boolean; warn?: number; onClick?: () => void }) {
  return (
    <button type="button" disabled={!onClick} onClick={onClick} className={cx('relative rounded-2xl px-3 py-2.5 text-left transition-transform active:scale-95 disabled:active:scale-100', hot ? 'bg-bay text-bay-ink' : 'bg-white/12')}>
      <Ticker value={n} className="block text-[1.75rem] font-[800] leading-none" />
      <span className="mt-1 block truncate t-small">{label}</span>
      {warn ? <span className="absolute right-2.5 top-2.5 grid size-5 place-items-center rounded-full bg-stop text-[0.75rem] font-bold text-white">{warn}</span> : null}
    </button>
  )
}

function Pad() {
  const { t, lang } = useWords()
  const navigate = useNavigate()
  const society = useSociety()
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 min-[900px]:grid-cols-2">
      {pad
        .filter((p) => p.id !== 'child_exit' || society.features.childExit)
        .map((p, i) => (
          <motion.button
            key={p.id}
            type="button"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring.base, delay: i * 0.02 }}
            onClick={() => {
              haptic('light')
              sound.unlock()
              goto('push')
              void navigate(p.id === 'helper' ? '/guard/helpers' : `/guard/new/${p.id}`, { viewTransition: true })
            }}
            style={{ background: p.bg, color: p.fg }}
            className="enamelled flex h-28 flex-col justify-between rounded-[1.375rem] p-4 text-left transition-[filter] duration-75 active:brightness-90"
          >
            <p.icon size={40} weight="fill" aria-hidden />
            <span className="leading-tight">
              <span className="block text-xl font-[740]">{t(p.en, p.hi)}</span>
              {lang === 'hi' && <span className="block text-[0.8125rem] font-[560] opacity-80">{p.en}</span>}
            </span>
          </motion.button>
        ))}
    </div>
  )
}

/** Everyone standing at the barrier. The guard can serve the next person while a flat is still ringing. */
function Queue({ board }: { board: Board }) {
  const { t } = useWords()
  const wide = useWide()
  const now = useNow(5000)
  const [done, setDone] = useDismissed()
  const list = board.waiting.filter((v) => !done.includes(v.id) && !(v.status === 'denied' && v.decidedAt && now - v.decidedAt.getTime() > 10 * MINUTE))
  if (!list.length)
    return wide ? (
      <div className="card">
        <Empty icon={ShieldWarning} title={t('Nobody is waiting', 'कोई इंतज़ार में नहीं')}>{t('Tap a tile when someone arrives.', 'कोई आए तो बटन दबाएं।')}</Empty>
      </div>
    ) : null
  return (
    <Section title={t('At the barrier', 'बैरियर पर')} count={list.length}>
      <ul className="space-y-3">
        <AnimatePresence initial={false} mode="popLayout">
          {list.map((v) => (
            <motion.li key={v.id} layout initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 80, transition: { duration: 0.18 } }} transition={spring.calm}>
              <QueueCard visit={v} onDismiss={() => setDone(v.id)} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Section>
  )
}

const DEALT_WITH = 'gate-dealt-with'
/**
 * Refusals and parcels the guard has dealt with, and when. Kept on this phone for the shift: the board lists them for hours, and a
 * phone that is short of memory loads the page again in between.
 */
const dismissed = new Map<string, number>(
  (() => {
    try {
      return Object.entries(JSON.parse(localStorage.getItem(DEALT_WITH) ?? '{}') as Record<string, number>).filter(([, at]) => at > clock() - 12 * HOUR)
    } catch {
      return []
    }
  })(),
)
const dismissListeners = new Set<() => void>()
function useDismissed() {
  const [, bump] = useState(0)
  useEffect(() => {
    const l = () => bump((n) => n + 1)
    dismissListeners.add(l)
    return () => void dismissListeners.delete(l)
  }, [])
  const add = (id: string) => {
    dismissed.set(id, clock())
    try {
      localStorage.setItem(DEALT_WITH, JSON.stringify(Object.fromEntries(dismissed)))
    } catch {
      /* storage blocked */
    }
    dismissListeners.forEach((l) => l())
  }
  return [[...dismissed.keys()], add] as const
}

function QueueCard({ visit: v, onDismiss }: { visit: Waiting; onDismiss: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const now = useNow(1000)
  const [why, setWhy] = useState(false)
  const [parcel, setParcel] = useState(false)
  const letIn = useAct(api.gate.letIn.mutationOptions(), { touch: ['gate'], feel: 'yes' })
  const again = useAct(api.gate.ringAgain.mutationOptions(), { touch: ['gate'] })
  const cancel = useAct(api.gate.cancel.mutationOptions(), { touch: ['gate'] })
  const face = kindFace[v.kind]
  const ringing = v.status === 'waiting' && v.ringUntil && v.ringUntil.getTime() > now
  const status = v.status === 'waiting' && !ringing ? 'no_reply' : v.status
  const longRing = ringing && v.askedAt && now - v.askedAt.getTime() > 25_000
  // Whoever is told to phone the flat has its answer before the ring in the app has run out.
  const phones = Boolean(v.homePhone) && (status === 'no_reply' || longRing || (ringing && v.callFirst))
  return (
    <article className={cx('overflow-hidden rounded-card bg-card', status === 'approved' ? 'shadow-[inset_0_0_0_3px_var(--go)]' : status === 'denied' ? 'shadow-[inset_0_0_0_3px_var(--stop)]' : status === 'leave_at_gate' ? 'shadow-[inset_0_0_0_3px_var(--enamel)]' : 'shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}>
      <div className="flex items-center gap-3.5 p-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Plate label={v.unit} size="m" />
            <span className="flex items-center gap-1 t-small text-ink-2"><face.icon size={17} weight="duotone" aria-hidden />{t(face.en, face.hi)}</span>
          </div>
          <p className="mt-2 text-xl font-[720] leading-tight [overflow-wrap:anywhere]">{visitorName(v)}</p>
          <p className="mt-1 flex items-center gap-1.5 t-label text-ink-2" aria-live="polite">
            {status === 'waiting' && (v.callFirst && !v.seenBy ? <><Lamp tone="bay" live />{t('This flat wants a phone call', 'इस फ्लैट से फ़ोन पर पूछें')}</> : v.seenBy ? <><Check size={16} weight="bold" className="text-go-text" />{t(`${v.seenBy.split(' ')[0]} is looking at it`, `${v.seenBy.split(' ')[0]} ने देख लिया`)}</> : <><Lamp tone="bay" live />{t('Ringing the flat', 'घंटी बज रही है')}</>)}
            {status === 'no_reply' && <><Lamp tone="bay" />{v.rings > 1 ? t(`No answer after ${v.rings} rings`, `${v.rings} घंटी के बाद भी जवाब नहीं`) : t('No answer yet', 'अभी जवाब नहीं मिला')}</>}
            {status === 'approved' && <span className="font-[700] text-go-text">{v.decidedBy ? t(`${v.decidedBy.split(' ')[0]} says yes`, `${v.decidedBy.split(' ')[0]} ने हां कहा`) : t('Allowed', 'अनुमति है')}</span>}
            {status === 'denied' && <span className="font-[700] text-stop-text">{v.decidedBy ? t(`${v.decidedBy.split(' ')[0]} says no`, `${v.decidedBy.split(' ')[0]} ने मना किया`) : t('Not allowed', 'मना है')}</span>}
            {status === 'leave_at_gate' && <span className="font-[700] text-enamel-text">{t('Keep it here for them', 'यहीं रख लें')}</span>}
          </p>
        </div>
        {ringing && v.askedAt && <Countdown until={v.ringUntil!} from={v.askedAt} size={62} stroke={6} />}
      </div>
      <div className="grid gap-2.5 px-4 pb-4 [grid-template-columns:repeat(auto-fit,minmax(7.5rem,1fr))] empty:hidden">
        {status === 'approved' && <Button tone="go" size="l" icon={SignIn} busy={letIn.busy} onClick={() => void letIn.run({ visitId: v.id })}>{v.kind === 'child_exit' ? t('Let out', 'बाहर जाने दें') : t('Let in', 'अंदर आने दें')}</Button>}
        {status === 'denied' && <Button tone="stop" size="l" icon={HandPalm} onClick={onDismiss}>{t('Sent back', 'वापस भेज दिया')}</Button>}
        {status === 'leave_at_gate' && <Button size="l" onClick={() => setParcel(true)}>{t('Keep the parcel', 'पार्सल रखें')}</Button>}
        {phones && (
          <a href={`tel:${v.homePhone}`} className="flex min-h-12 items-center justify-center gap-2 rounded-control bg-enamel px-3 font-[640] text-white enamelled active:translate-y-px"><PhoneCall size={20} weight="bold" aria-hidden />{t('Call', 'फ़ोन करें')}</a>
        )}
        {status === 'no_reply' && <Button tone="bay" icon={ArrowsClockwise} busy={again.busy} onClick={() => void again.run({ visitId: v.id })}>{t('Ring again', 'फिर घंटी')}</Button>}
        {(status === 'no_reply' || phones) && <Button tone="slab" onClick={() => setWhy(true)}>{t('They answered', 'जवाब मिल गया')}</Button>}
        {status === 'no_reply' && <Button tone="slab" icon={X} busy={cancel.busy} onClick={() => void cancel.run({ visitId: v.id })}>{t('Gone', 'चले गए')}</Button>}
      </div>
      <AnsweredSheet open={why} onClose={() => setWhy(false)} visit={v} onKeep={() => setParcel(true)} />
      <KeepParcel open={parcel} onClose={() => setParcel(false)} visitId={v.id} flat={{ id: v.unitId, label: v.unit }} courier={v.company || v.name} onKept={onDismiss} />
    </article>
  )
}

const reasons: [string, string][] = [
  ['Resident spoke on the intercom', 'निवासी ने इंटरकॉम पर बताया'],
  ['Resident is with the visitor', 'निवासी मेहमान के साथ हैं'],
  ['Known relative or neighbour', 'जान-पहचान का है'],
  ['Emergency service', 'इमरजेंसी सेवा'],
]

/** The app got no answer but a person did. Record what was said, or let them in with a reason that a supervisor reads. */
function AnsweredSheet({ open, onClose, visit, onKeep }: { open: boolean; onClose: () => void; visit: Waiting; onKeep: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const [why, setWhy] = useState('')
  const call = useAct(api.gate.recordCall.mutationOptions(), { touch: ['gate'], feel: 'yes', onDone: (_, said) => { onClose(); if (said.answer === 'leave_at_gate') onKeep() } })
  const override = useAct(api.gate.override.mutationOptions(), { touch: ['gate'], done: t('Noted. The supervisor will see this.', 'लिख लिया। सुपरवाइज़र देखेंगे।'), onDone: onClose })
  return (
    <Sheet open={open} onClose={onClose} title={t(`What did ${visit.unit} say?`, `${visit.unit} ने क्या कहा?`)}>
      <div className="grid grid-cols-2 gap-3">
        <Button tone="stop" size="xl" icon={X} busy={call.busy} onClick={() => void call.run({ visitId: visit.id, answer: 'deny' })}>{t('No', 'नहीं')}</Button>
        <Button tone="go" size="xl" icon={Check} busy={call.busy} onClick={() => void call.run({ visitId: visit.id, answer: 'approve' })}>{t('Yes', 'हां')}</Button>
        {visit.kind === 'delivery' && <Button tone="line" size="l" icon={Package} busy={call.busy} className="col-span-2" onClick={() => void call.run({ visitId: visit.id, answer: 'leave_at_gate' })}>{t('Keep it at the gate', 'गेट पर रख लें')}</Button>}
      </div>
      <div className="mt-7">
        <Field label={t('Nobody answered, but let them in because', 'जवाब नहीं मिला, फिर भी आने दें क्योंकि')}>
          <Chips label={t('Reason', 'कारण')} value={why} onChange={setWhy} options={reasons.map(([en, hi]) => ({ value: en, label: t(en, hi) }))} />
        </Field>
        <Input className="mt-3" value={reasons.some(([en]) => en === why) ? '' : why} onChange={(e) => setWhy(e.target.value)} placeholder={t('Or write why', 'या कारण लिखें')} aria-label={t('Reason', 'कारण')} />
        <Button tone="bay" size="l" full className="mt-4" disabled={why.trim().length < 3} busy={override.busy} onClick={() => void override.run({ visitId: visit.id, reason: why })}>{t('Let in and note it', 'आने दें और लिख लें')}</Button>
      </div>
    </Sheet>
  )
}

/**
 * The answer, across the whole screen. Reviews of other gate apps tell of refusals the guard never noticed, so this one
 * makes a sound, shakes the phone, and waits to be acknowledged.
 */
function Verdicts({ board }: { board?: Board }) {
  const before = useRef<Map<string, string> | null>(null)
  const [queue, setQueue] = useState<Waiting[]>([])
  const [, dismiss] = useDismissed()
  /** A delivery the flat wants kept, whose parcel is being written down. It stays while the panel slides away. */
  const [parcel, setParcel] = useState<{ visit: Waiting; open: boolean } | null>(null)
  useEffect(() => {
    if (!board) return
    const now = new Map(board.waiting.map((v) => [v.id, v.status]))
    if (before.current) {
      const fresh = board.waiting.filter((v) => ['approved', 'denied', 'leave_at_gate'].includes(v.status) && ['waiting', 'no_reply'].includes(before.current!.get(v.id) ?? '') && v.decidedVia === 'app')
      // What the guard at the other gate has dealt with meanwhile needs nobody here any more.
      setQueue((q) => (fresh.length || q.some((x) => !now.has(x.id)) ? [...q.filter((x) => now.has(x.id)), ...fresh.filter((f) => !q.some((x) => x.id === f.id))] : q))
    }
    before.current = now
  }, [board])
  const v = queue[0]
  const done = (id: string) => setQueue((q) => q.filter((x) => x.id !== id))
  return (
    <>
      {createPortal(<AnimatePresence>{v && <Verdict key={v.id} visit={v} onDone={() => { if (v.status === 'denied') dismiss(v.id); if (v.status === 'leave_at_gate') setParcel({ visit: v, open: true }); done(v.id) }} />}</AnimatePresence>, document.body)}
      {parcel && <KeepParcel key={parcel.visit.id} open={parcel.open} onClose={() => setParcel({ ...parcel, open: false })} visitId={parcel.visit.id} flat={{ id: parcel.visit.unitId, label: parcel.visit.unit }} courier={parcel.visit.company || parcel.visit.name} onKept={() => dismiss(parcel.visit.id)} />}
    </>
  )
}

function Verdict({ visit: v, onDone }: { visit: Waiting; onDone: () => void }) {
  const api = useApi()
  const { t, lang } = useWords()
  const ref = useRef<HTMLDialogElement>(null)
  const yes = v.status === 'approved'
  const keep = v.status === 'leave_at_gate'
  const letIn = useAct(api.gate.letIn.mutationOptions(), { touch: ['gate'], feel: 'yes', onDone })
  const [lifted, setLifted] = useState(false)
  useModal(ref)
  useEffect(() => {
    if (yes || keep) sound.yes()
    else sound.no()
    haptic(yes || keep ? 'yes' : 'no')
  }, [yes, keep])
  const big = useMemo(() => (yes ? (v.kind === 'child_exit' ? ['Let out', 'जाने दें'] : ['Let in', 'आने दें']) : keep ? ['Keep it here', 'यहीं रख लें'] : ['Do not let in', 'अंदर न आने दें']) as [string, string], [yes, keep, v.kind])
  return (
    <dialog ref={ref} onCancel={(e) => e.preventDefault()} aria-label={t(...big)} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 backdrop:bg-transparent">
      <motion.div initial={{ clipPath: 'circle(0% at 50% 42%)' }} animate={{ clipPath: 'circle(142% at 50% 42%)' }} exit={{ opacity: 0, transition: { duration: 0.16 } }} transition={{ duration: 0.38, ease: [0.2, 0, 0, 1] }} className={cx('flex h-full flex-col text-white', yes ? 'bg-[#12613a]' : keep ? 'bg-[#1d3ba8]' : 'bg-[#a92414]')}>
        <div className="relative min-h-0 flex-1">
          <GateScene kind={v.kind} company={v.company} state={yes ? (lifted ? 'allowed' : 'waiting') : keep ? 'kept' : 'refused'} className="absolute inset-0 size-full [mask-image:linear-gradient(#000_72%,transparent)]" />
        </div>
        <div className="px-6 pb-[calc(1.5rem+var(--safe-bottom))] text-center" role="alert">
          <div className="flex justify-center"><Plate label={v.unit} size="l" /></div>
          <p className="mt-4 text-[clamp(2.6rem,12vw,4rem)] font-[820] leading-[1.02] [font-stretch:112%]">{t(...big)}</p>
          {lang === 'hi' && <p className="mt-1 text-xl font-[650] opacity-85">{big[0]}</p>}
          <p className="mt-2 text-lg font-[560] opacity-90">{visitorName(v)}{v.decidedBy && `. ${t(`${v.decidedBy.split(' ')[0]} answered`, `${v.decidedBy.split(' ')[0]} ने जवाब दिया`)}`}</p>
          {yes ? (
            <button type="button" disabled={letIn.busy || lifted} onClick={() => { setLifted(true); setTimeout(() => void letIn.run({ visitId: v.id }).then((ok) => ok || onDone()), 900) }} className="mt-6 flex min-h-[4.75rem] w-full items-center justify-center gap-3 rounded-[1.25rem] bg-white text-2xl font-[740] text-[#12613a] active:scale-[0.985]">
              <SignIn size={32} weight="bold" aria-hidden />{t('Open the gate', 'गेट खोलें')}
            </button>
          ) : (
            <button type="button" onClick={onDone} className={cx('mt-6 flex min-h-[4.75rem] w-full items-center justify-center gap-3 rounded-[1.25rem] bg-white text-2xl font-[740] active:scale-[0.985]', keep ? 'text-[#1d3ba8]' : 'text-[#a92414]')}>
              {keep ? <Package size={32} weight="bold" aria-hidden /> : <HandPalm size={32} weight="bold" aria-hidden />}{keep ? t('Keep the parcel', 'पार्सल रखें') : t('I have sent them back', 'वापस भेज दिया')}
            </button>
          )}
        </div>
      </motion.div>
    </dialog>
  )
}

function Expected({ list, onCode }: { list: Board['expected']; onCode: () => void }) {
  const { t, time } = useWords()
  const [all, setAll] = useState(false)
  const shown = all ? list : list.slice(0, 4)
  return (
    <Section title={t('Expected today', 'आज आने वाले')} count={list.length} action={list.length > 4 ? <Button size="s" tone="ghost" onClick={() => setAll(!all)}>{all ? t('Fewer', 'कम') : t('All', 'सभी')}</Button> : undefined}>
      <Rows>
        {shown.map((p) => {
          const face = p.kind === 'party' ? kindFace.guest : kindFace[p.kind]
          return <Row key={p.id} lead={<face.icon size={26} weight="duotone" className="text-ink-2" aria-hidden />} title={p.name} sub={p.maxUses > 1 ? t(`${p.uses} of ${p.maxUses} have come`, `${p.maxUses} में से ${p.uses} आए`) : t(`Until ${time(p.validTo)}`, `${time(p.validTo)} तक`)} end={<Plate label={p.unit} size="s" />} onClick={onCode} />
        })}
      </Rows>
    </Section>
  )
}
