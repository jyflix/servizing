import { HandPalm, Package, SignIn } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router'
import { HOUR, MINUTE } from '@shared/time'
import type { VisitStatus } from '@shared/visits'
import { GateScene } from '@/art/GateScene'
import { useMe } from '@/app/me'
import { visitorName } from '@/features/gate/words'
import { useAct, useApi, type Out } from '@/lib/api'
import { now as clock } from '@/lib/clock'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useModal } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { sound } from '@/lib/sound'
import { Plate } from '@/ui/Plate'
import { KeepParcel } from './KeepParcel'

export type Waiting = Out['gate']['board']['waiting'][number]

/** How long an answer is news. Then a refusal leaves the list, and no answer fills the screen of a phone that has just woken up. */
export const NEWS_MS = 10 * MINUTE
const ASKED: readonly VisitStatus[] = ['waiting', 'no_reply']
const ANSWERED: readonly VisitStatus[] = ['approved', 'denied', 'leave_at_gate']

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
export function useDismissed() {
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

/**
 * The answer, across the whole screen. Reviews of other gate apps tell of refusals the guard never noticed, so this one
 * makes a sound, shakes the phone, and waits to be acknowledged. It stands beside the pages: whoever has asked a flat hears from it
 * on whichever page is open by then. On the page of the gate everybody does, because that is the phone that lies at the barrier.
 */
export function Verdicts() {
  const api = useApi()
  const me = useMe()
  const { pathname } = useLocation()
  const mine = (v: Waiting) => v.guard === me.user.name
  // The live line brings every change. While somebody waits for an answer, it is not the only thing to rely on.
  const board = useQuery(api.gate.board.queryOptions(undefined, { refetchInterval: (q) => (q.state.data?.waiting.some((v) => ASKED.includes(v.status) && mine(v)) ? 10_000 : false) })).data
  const before = useRef<Map<string, VisitStatus> | null>(null)
  const [queue, setQueue] = useState<Waiting[]>([])
  const [, dismiss] = useDismissed()
  /** A delivery the flat wants kept, whose parcel is being written down. It stays while the panel slides away. */
  const [parcel, setParcel] = useState<{ visit: Waiting; open: boolean } | null>(null)
  const atGate = pathname === '/guard'
  useEffect(() => {
    if (!board) return
    const now = new Map(board.waiting.map((v) => [v.id, v.status]))
    if (before.current) {
      const fresh = board.waiting.filter((v) => {
        if (!ANSWERED.includes(v.status) || v.decidedVia !== 'app' || !v.decidedAt || board.now.getTime() - v.decidedAt.getTime() > NEWS_MS) return false
        // On a bad line the answer can be here before this phone has seen the question.
        const was = before.current!.get(v.id)
        return (was ? ASKED.includes(was) : !dismissed.has(v.id)) && (atGate || mine(v))
      })
      // What the guard at the other gate has dealt with meanwhile needs nobody here any more.
      setQueue((q) => (fresh.length || q.some((x) => !now.has(x.id)) ? [...q.filter((x) => now.has(x.id)), ...fresh.filter((f) => !q.some((x) => x.id === f.id))] : q))
    }
    before.current = now
  }, [board]) // eslint-disable-line react/exhaustive-deps
  // Whoever has called for help, or is on the way to somebody who has, is not asked about a delivery first.
  const v = pathname.startsWith('/guard/sos') ? undefined : queue[0]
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
    <dialog ref={ref} onCancel={(e) => e.preventDefault()} onClose={({ currentTarget: d }) => d.isConnected && !d.open && d.showModal()} aria-label={t(...big)} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 backdrop:bg-transparent">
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
