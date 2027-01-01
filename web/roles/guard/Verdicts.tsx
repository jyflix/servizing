import { Check, HandPalm, House, Package, SignIn } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router'
import { HOUR, MINUTE } from '@shared/time'
import type { VisitStatus } from '@shared/visits'
import { GateScene } from '@/art/GateScene'
import { useMe, useSociety } from '@/app/me'
import { visitorName } from '@/features/gate/words'
import { useAct, useApi, type Out } from '@/lib/api'
import { now as clock } from '@/lib/clock'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useModal } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { alarm as loud } from '@/lib/sound'
import { useHeld } from '@/lib/urgent'
import { Plate } from '@/ui/Plate'
import { useGateName } from './gateName'
import { KeepParcel } from './KeepParcel'

export type Waiting = Out['gate']['board']['waiting'][number]

/** How long an answer is news. Then a refusal leaves the list, and no answer fills the screen of a phone that has just woken up. */
export const NEWS_MS = 10 * MINUTE
const ASKED: readonly VisitStatus[] = ['waiting', 'no_reply']
const ANSWERED: readonly VisitStatus[] = ['approved', 'denied', 'leave_at_gate']
/** The screen belongs to whoever reads it, and not to the finger that was typing when it came up. */
const SETTLE_MS = 800
/** The barrier goes up before the screen goes away. */
const LIFT_MS = 900
/** One answer. The same visit can get another one: until the visitor is through, the flat can still say no. */
export const answer = (v: Pick<Waiting, 'id' | 'status'>) => `${v.id} ${v.status}`
/** The flat is still asked, or has said yes a moment ago and can take it back. */
const open = (v: Waiting, now: Date) => ASKED.includes(v.status) || (v.status === 'approved' && v.decidedAt !== null && now.getTime() - v.decidedAt.getTime() < NEWS_MS)

const DEALT_WITH = 'gate-dealt-with'
/**
 * Refusals and parcels the guard has dealt with (by visit: they leave the list), answers that have been read (by visit and answer), and
 * when. Kept on this phone for the shift: the board lists them for hours, and a phone that is short of memory loads the page again in between.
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
export function useDismissed() {
  const [, bump] = useState(0)
  useEffect(() => {
    const l = () => bump((n) => n + 1)
    dismissListeners.add(l)
    return () => void dismissListeners.delete(l)
  }, [])
  const add = (id: string, on = true) => {
    if (on) dismissed.set(id, clock())
    else dismissed.delete(id)
    try {
      localStorage.setItem(DEALT_WITH, JSON.stringify(Object.fromEntries(dismissed)))
    } catch {
      /* storage blocked */
    }
    dismissListeners.forEach((l) => l())
  }
  return [[...dismissed.keys()], add] as const
}

/**
 * The answer, across the whole screen. Reviews of other gate apps tell of refusals the guard never noticed, so this one
 * makes a sound, shakes the phone, and waits to be acknowledged. It stands beside the pages: whoever has asked a flat hears from it
 * on whichever page is open by then. On the page of the gate everybody at that gate does, because that is the phone that lies at the barrier.
 */
export function Verdicts() {
  const api = useApi()
  const me = useMe()
  const { gates } = useSociety()
  const [gate] = useGateName()
  const { pathname } = useLocation()
  // By number: two guards can have the same name.
  const mine = (v: Waiting) => v.guardId === me.user.id
  // The live line brings every change. While an answer can come, or change, it is not the only thing to rely on.
  const board = useQuery(api.gate.board.queryOptions(undefined, { refetchInterval: ({ state: { data } }) => (data?.waiting.some((v) => mine(v) && open(v, data.now)) ? 10_000 : false) })).data
  const before = useRef<Map<string, VisitStatus> | null>(null)
  const [queue, setQueue] = useState<Waiting[]>([])
  /** Let in a moment ago. It stays until the barrier is up, whatever the board says by then. */
  const [opened, setOpened] = useState<Waiting | null>(null)
  const [, dismiss] = useDismissed()
  /** Deliveries the flat wants kept, whose parcels are written down one after the other. */
  const [parcels, setParcels] = useState<Waiting[]>([])
  const [written, setWritten] = useState<string[]>([])
  // It goes on when the screen has gone. On a bad line the next visitor is not kept waiting for it, and this one stays in the list until it has got through.
  const letIn = useAct(api.gate.letIn.mutationOptions(), { touch: ['gate'], feel: 'yes' })
  const atGate = pathname === '/guard'
  useEffect(() => {
    if (!board) return
    const is = new Map(board.waiting.map((v) => [v.id, v.status]))
    /** What this phone has been told. Not always all there is. */
    const knows = new Map(is)
    const fresh = board.waiting.filter((v) => {
      const was = before.current?.get(v.id)
      if (!ANSWERED.includes(v.status) || !v.decidedAt || was === v.status) return false
      // What a flat says on the phone is typed in by a guard, and no news here. Unless it takes back a yes: then it is for everybody who did not type it.
      if (v.decidedVia === 'call' ? was !== 'approved' || v.status !== 'denied' || dismissed.has(answer(v)) : v.decidedVia !== 'app') return false
      // Any change is news, also from yes to no, and however late the line brings it. On a bad line the answer can be here before this phone
      // has seen the question, and after the page was loaded again it is the first thing it sees: that is news for a while, until it has been read.
      if (!was && (dismissed.has(v.id) || dismissed.has(answer(v)) || board.now.getTime() - v.decidedAt.getTime() > NEWS_MS)) return false
      if (mine(v) || (atGate && (v.gate === gate || !gates.includes(v.gate)))) return true
      // Not for this page, or not for this gate. It comes up once the guard is back or has set the phone right, so nobody has been told of it
      // yet. A yes that was seen here before is remembered, because the no to that is news at any time.
      if (was === 'approved') knows.set(v.id, was)
      else knows.delete(v.id)
      return false
    })
    // What the board says differently by now is no answer any more: another one came, or the guard at the other gate has dealt with it.
    setQueue((q) => (fresh.length || q.some((x) => is.get(x.id) !== x.status) ? [...q.filter((x) => is.get(x.id) === x.status && !fresh.some((f) => f.id === x.id)), ...fresh] : q))
    before.current = knows
  }, [board, atGate, gate]) // eslint-disable-line react/exhaustive-deps
  // Whoever reads an alarm, has called for help, or is on the way to somebody who has, is not asked about a delivery first.
  const alarm = useHeld('alarm') || pathname.startsWith('/guard/sos')
  const v = alarm ? undefined : (opened ?? queue[0])
  // While it is being read, one of the other flats can say no as well.
  const shown = v && (board?.waiting.find((x) => answer(x) === answer(v)) ?? v)
  const read = (x: Waiting) => {
    dismiss(answer(x))
    setQueue((q) => q.filter((o) => o.id !== x.id))
  }
  const act = (x: Waiting) => {
    read(x)
    if (x.status === 'denied') dismiss(x.id)
    else if (x.status === 'leave_at_gate') setParcels((list) => [...list.filter((p) => p.id !== x.id && !written.includes(p.id)), x])
    else {
      setOpened(x)
      setTimeout(() => setOpened(null), LIFT_MS)
      void letIn.run({ visitId: x.id })
    }
  }
  const writing = parcels.find((p) => !written.includes(p.id))
  /** The form that has come up. It waits until every answer has been read, or it would lie on top of the next. One that is open by then stays. */
  const [form, setForm] = useState<string>()
  useEffect(() => {
    if (!v && !alarm) setForm(writing?.id)
  }, [v, alarm, writing?.id])
  return (
    <>
      {createPortal(<AnimatePresence>{v && shown && <Verdict key={answer(v)} visit={shown} lifted={v === opened} onAct={() => act(v)} onLater={() => read(v)} />}</AnimatePresence>, document.body)}
      {parcels.map((p) => <KeepParcel key={p.id} open={p === writing && p.id === form} onClose={() => setWritten((w) => [...w, p.id])} visitId={p.id} flat={{ id: p.unitId, label: p.unit }} courier={p.company || p.name} onKept={() => dismiss(p.id)} />)}
    </>
  )
}

/** Words with the numbers of flats among them. None of them is broken at the end of a line: "A-" above and "302" below is no flat. */
export const Flats = ({ children }: { children: string }) => children.split(/(\S*\d\S*)/).map((part, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{part}</span> : part))

function Verdict({ visit: v, lifted, onAct, onLater }: { visit: Waiting; lifted: boolean; onAct: () => void; onLater: () => void }) {
  const { t, lang } = useWords()
  const ref = useRef<HTMLDialogElement>(null)
  const yes = v.status === 'approved'
  const keep = v.status === 'leave_at_gate'
  const child = v.kind === 'child_exit'
  /** One of several flats has said no, and the same person may still go to the others, or is with them already. */
  const others = !yes && !keep && !child ? v.stillFor.join(', ') : ''
  const [ready, setReady] = useState(false)
  useModal(ref)
  useEffect(() => {
    if (yes || keep) loud.yes()
    else loud.no()
    haptic(yes || keep ? 'yes' : 'no')
  }, [yes, keep])
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [])
  const big = useMemo(
    () => (yes ? (child ? ['Let out', 'जाने दें'] : ['Let in', 'आने दें']) : keep ? ['Keep it here', 'यहीं रख लें'] : child ? ['Do not let out', 'बाहर न जाने दें'] : others ? [`Not to ${v.unit}`, `${v.unit} नहीं जाना है`] : ['Do not let in', 'अंदर न आने दें']) as [string, string],
    [yes, keep, child, others, v.unit],
  )
  const [Icon, says] = yes ? ([SignIn, t('Open the gate', 'गेट खोलें')] as const) : keep ? ([Package, t('Keep the parcel', 'पार्सल रखें')] as const) : child ? ([House, t('I have kept them in', 'अंदर ही रोक लिया')] as const) : others ? ([Check, t('I have told them', 'बता दिया')] as const) : ([HandPalm, t('I have sent them back', 'वापस भेज दिया')] as const)
  return (
    <dialog ref={ref} onCancel={(e) => e.preventDefault()} onClose={({ currentTarget: d }) => d.isConnected && !d.open && d.showModal()} aria-label={t(...big)} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 backdrop:bg-transparent">
      <motion.div initial={{ clipPath: 'circle(0% at 50% 42%)' }} animate={{ clipPath: 'circle(142% at 50% 42%)' }} exit={{ opacity: 0, transition: { duration: 0.16 } }} transition={{ duration: 0.38, ease: [0.2, 0, 0, 1] }} className={cx('on-fill flex h-full flex-col text-white', yes ? 'bg-[#12613a]' : keep ? 'bg-[#1d3ba8]' : 'bg-[#a92414]')}>
        <div className="relative min-h-0 flex-1">
          <GateScene kind={v.kind} company={v.company} state={yes ? (lifted ? 'allowed' : 'waiting') : keep ? 'kept' : 'refused'} className="absolute inset-0 size-full [mask-image:linear-gradient(#000_72%,transparent)]" />
        </div>
        {/* On a phone that lies on its side, with large letters, this is all there is room for and more. */}
        <div className="min-h-0 overflow-y-auto overscroll-contain px-6 pb-[calc(1.5rem+var(--safe-bottom))] pt-3 text-center" role="alert">
          <div className="flex justify-center"><Plate label={v.unit} size="l" /></div>
          <p className="mt-4 text-[clamp(2.6rem,12vw,4rem)] font-[820] leading-[1.02] [font-stretch:112%]"><Flats>{t(...big)}</Flats></p>
          {lang === 'hi' && <p className="mt-1 text-xl font-[650] opacity-85">{big[0]}</p>}
          <p className="mt-2 text-lg font-[560] opacity-90">{visitorName(v)}{v.decidedVia === 'call' ? `. ${t('They said so on the phone', 'फ़ोन पर बताया')}` : v.decidedBy && `. ${t(`${v.decidedBy.split(' ')[0]} answered`, `${v.decidedBy.split(' ')[0]} ने जवाब दिया`)}`}</p>
          {others && <p className="mt-1 text-lg font-[680]"><Flats>{t(`Nothing changes for ${others}`, `${others} के लिए कुछ नहीं बदला`)}</Flats></p>}
          {/* Nobody has read it yet in the first moment: a key or a tap that comes then was meant for the page below. */}
          <button type="button" disabled={!ready || lifted} onClick={onAct} className={cx('mt-6 flex min-h-[4.75rem] w-full items-center justify-center gap-3 rounded-[1.25rem] bg-white px-5 py-2 text-2xl leading-tight font-[740] transition-opacity duration-300 active:scale-[0.985]', yes ? 'text-[#12613a]' : keep ? 'text-[#1d3ba8]' : 'text-[#a92414]', !ready && 'opacity-60')}>
            <Icon size={32} weight="bold" className="shrink-0" aria-hidden />{says}
          </button>
          {/* A yes can wait: they have gone to fetch something, or the vehicle before them is still in the way. A no cannot. */}
          {yes && <button type="button" disabled={!ready || lifted} onClick={onLater} className={cx('mt-2 min-h-12 w-full rounded-2xl font-[650] transition-opacity duration-300 active:bg-white/15', !ready && 'opacity-60')}>{t('Not now', 'अभी नहीं')}</button>}
        </div>
      </motion.div>
    </dialog>
  )
}
