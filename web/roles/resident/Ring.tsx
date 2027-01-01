import { CaretDown, Check, Package, PhoneCall, X } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { fmtVehicle } from '@shared/format'
import { placeHi } from '@shared/placeWords'
import { GateScene, type GateState } from '@/art/GateScene'
import { useMe, useSociety } from '@/app/me'
import { RingContext, type Ringing } from '@/features/gate/ringing'
import { kindFace, visitorName } from '@/features/gate/words'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { fit } from '@/lib/fit'
import { haptic } from '@/lib/haptics'
import { useNow, useTakeover } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useLive } from '@/lib/live'
import { alarm as loud } from '@/lib/sound'
import { useHeld } from '@/lib/urgent'
import { spring } from '@/motion/tokens'
import { Button, IconButton } from '@/ui/Button'
import { Photo } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { Countdown } from '@/ui/Time'

interface Ended {
  visit: Ringing
  state: GateState
  /** Who answered, if it was somebody else. */
  by: string | null
  /** The guard let them through without an answer. */
  unasked?: boolean
}
/** What an answer looks like at the gate. A parcel to be kept there opens nothing. */
const sceneOf = (status: string): GateState => (status === 'denied' ? 'refused' : status === 'leave_at_gate' ? 'kept' : 'allowed')

/**
 * The most important thing the app does. Someone is standing at the gate: take over the screen, say who, and make both
 * answers one thumb away. Every phone in the flat shows this, and all of them clear the moment anyone answers.
 */
export function RingProvider({ children }: { children: ReactNode }) {
  const api = useApi()
  const queryClient = useQueryClient()
  const q = useQuery(api.gate.ringing.queryOptions(undefined, { staleTime: 0, refetchInterval: 60_000 }))
  const list = useMemo(() => q.data ?? [], [q.data])
  const [hidden, setHidden] = useState<string[]>([])
  /** The one that somebody has opened themselves, and looks at. */
  const [wanted, setWanted] = useState<string | null>(null)
  /** What just happened, shown for a moment before the screen goes back. */
  const [ended, setEnded] = useState<Ended | null>(null)
  const seen = useAct(api.gate.seen.mutationOptions(), { quiet: true, feel: 'none', byItself: true })
  // This phone's own answer can come back as news before the server has said "done" to the tap.
  const mine = useMe().user.name
  const someoneElse = (name: string | null) => (name && name !== mine ? name.split(' ')[0]! : null)
  const told = useRef(new Set<string>())
  // An SOS comes first: one at home, one of their own, and the button while somebody has just opened it. The ring stands behind it, and comes
  // up after that. Only over the page of the button it comes as well when it is asked for there.
  const alarm = useHeld('alarm')
  const calling = useHeld('calling')
  const button = useHeld('button')
  const first = ended?.visit ?? list.find((v) => v.id === wanted) ?? list.find((v) => !hidden.includes(v.id) && (v.status === 'waiting' || told.current.has(`${v.id}:${v.rings}`)))
  const shown = first && !alarm && !calling && (!button || first.id === wanted) ? first : null
  useEffect(() => {
    if (shown?.id !== wanted) setWanted(null)
  }, [shown?.id, wanted])

  // Ring again after "No answer" brings it back even if it was put away.
  useLive('ring', (e) => {
    const id = String(e.data?.visitId)
    setHidden((h) => h.filter((x) => x !== id))
  })
  useLive('ring_end', (e) => {
    const visit = list.find((v) => v.id === e.data?.visitId)
    if (!visit || ended?.visit.id === visit.id) return
    const status = String(e.data?.status)
    // Nobody here has answered, and the guard did not wait any longer. Whoever put the ring away finds it among the messages.
    if (status === 'inside' && shown?.id === visit.id) setEnded({ visit, state: 'allowed', by: null, unasked: true })
    if (status === 'approved' || status === 'denied' || status === 'leave_at_gate') setEnded({ visit, state: sceneOf(status), by: someoneElse(e.data?.decidedBy as string | null) })
  })
  useEffect(() => {
    if (!ended) return
    const t = setTimeout(() => setEnded(null), 1900)
    return () => clearTimeout(t)
  }, [ended])

  // The guard sees "Meera's phone has shown it" as soon as this appears.
  useEffect(() => {
    if (!shown || ended) return
    const key = `${shown.id}:${shown.rings}`
    if (told.current.has(key)) return
    told.current.add(key)
    void seen.run({ visitId: shown.id })
  }, [shown, ended]) // eslint-disable-line react/exhaustive-deps

  const ready = q.isSuccess && !q.isFetching
  const value = useMemo(() => ({ list, ready, open: (id: string) => { told.current.add(`${id}:${list.find((v) => v.id === id)?.rings}`); setHidden((h) => h.filter((x) => x !== id)); setWanted(id) } }), [list, ready])
  return (
    <RingContext value={value}>
      {children}
      {createPortal(
        <AnimatePresence>
          {shown && (
            <RingScreen
              key={shown.id}
              visit={shown}
              asked={shown.id === wanted}
              more={list.filter((v) => v.id !== shown.id && v.status === 'waiting').length}
              ended={ended}
              onAnswered={(state) => {
                setEnded({ visit: shown, state, by: null })
                void queryClient.invalidateQueries({ queryKey: [['gate']] })
              }}
              onHide={() => {
                setHidden((h) => [...h, shown.id])
                setWanted(null)
              }}
            />
          )}
        </AnimatePresence>,
        document.body,
      )}
    </RingContext>
  )
}

function RingScreen({ visit: v, asked, more, ended, onAnswered, onHide }: { visit: Ringing; /** Somebody has opened it, and it did not come up by itself. */ asked: boolean; more: number; ended: Ended | null; onAnswered: (s: GateState) => void; onHide: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const society = useSociety()
  const ref = useRef<HTMLDialogElement>(null)
  const ready = useTakeover(ref, asked ? 0 : undefined)
  const asks = useId()
  const now = useNow(1000)
  const ringing = !ended && v.status === 'waiting' && Boolean(v.ringUntil) && v.ringUntil!.getTime() > now
  const decide = useAct(api.gate.decide.mutationOptions(), { feel: 'yes', onDone: (r) => onAnswered(sceneOf(r.status)) })
  const child = v.kind === 'child_exit'
  const face = kindFace[v.kind]
  const question = child ? t(`${v.name} wants to go out alone`, `${v.name} को अकेले बाहर जाना है`) : visitorName(v)

  useEffect(() => {
    if (!ringing) return
    const ring = () => {
      loud.bell()
      haptic('yes')
    }
    ring()
    const t2 = setInterval(ring, 3400)
    return () => clearInterval(t2)
  }, [ringing])

  const state: GateState = ended?.state ?? (ringing ? 'waiting' : 'quiet')
  // A yes opens nothing by itself: the guard has to have read it, and somebody at home can still say no. So it says what is true now.
  const said = ended
    ? ended.state === 'refused'
      ? ended.by ? t(`${ended.by} said no`, `${ended.by} ने मना किया`) : child ? t('Not allowed out', 'बाहर नहीं जाने दिया') : t('Not allowed in', 'अंदर नहीं आने दिया')
      : ended.state === 'kept'
        ? ended.by ? t(`${ended.by} asked the guard to keep it`, `${ended.by} ने गेट पर रखने को कहा`) : t('The guard keeps it for you', 'गार्ड इसे आपके लिए रख लेगा')
        : ended.unasked
          ? child ? t('The guard let them out', 'गार्ड ने बाहर जाने दिया') : t('The guard let them in', 'गार्ड ने आने दिया')
          : ended.by ? t(`${ended.by} said yes`, `${ended.by} ने हां कहा`) : t('The guard has your answer', 'गार्ड को आपका जवाब मिल गया')
    : null

  return (
    <dialog ref={ref} tabIndex={-1} onCancel={(e) => { e.preventDefault(); if (ready) onHide() }} aria-label={t('Someone is at the gate', 'गेट पर कोई है')} aria-describedby={asks} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 outline-none backdrop:bg-transparent">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="absolute inset-0 bg-[rgb(10_18_14/0.55)] min-[600px]:block hidden" />
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%', transition: { duration: 0.24, ease: 'easeIn' } }}
        transition={spring.calm}
        className="relative mx-auto flex h-full w-full flex-col overflow-hidden bg-paper text-ink min-[600px]:mt-[max(2rem,calc(50dvh-24rem))] min-[600px]:h-[min(46rem,92dvh)] min-[600px]:w-[25.5rem] min-[600px]:rounded-[2.25rem] min-[600px]:shadow-sheet sideways:m-0 sideways:h-full sideways:w-full sideways:flex-row sideways:rounded-none"
      >
        {/* The way out and the time that is left stand in the picture, so some of it always stays. What is asked can be scrolled when it is long. */}
        <div className="relative min-h-[7.5rem] flex-[1.15] sideways:min-h-0">
          <GateScene kind={v.kind} company={v.company} state={state} className="absolute inset-0 size-full" />
          <div className="absolute inset-x-0 top-0 flex items-start justify-between p-4 pt-[calc(1rem+var(--safe-top))]">
            {!ended ? <IconButton icon={CaretDown} label={t('Not now', 'अभी नहीं')} tone="card" onClick={() => ready && onHide()} /> : <span />}
            {ringing && v.askedAt && (
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring.lively} className="scheme-dark grid place-items-center rounded-full bg-[rgb(12_19_16/0.82)] p-1.5">
                <Countdown until={v.ringUntil!} from={v.askedAt} size={66} stroke={6} tone="white" track="rgb(255 255 255 / 0.22)" />
              </motion.span>
            )}
          </div>
          {v.photoId && !ended && (
            <motion.div initial={{ scale: 0.6, opacity: 0, rotate: -8 }} animate={{ scale: 1, opacity: 1, rotate: -3 }} transition={{ ...spring.lively, delay: 0.3 }} className="absolute bottom-10 right-4 rounded-2xl bg-white p-1.5 shadow-lift">
              <Photo id={v.photoId} alt={t('Photo taken at the gate', 'गेट पर ली गई फ़ोटो')} className="size-24 rounded-xl" />
            </motion.div>
          )}
        </div>

        <div className="relative -mt-6 min-h-0 overflow-y-auto overscroll-contain rounded-t-sheet bg-paper px-6 pb-[calc(1.5rem+var(--safe-bottom))] pt-6 sideways:mt-0 sideways:flex sideways:w-[min(26rem,54vw)] sideways:shrink-0 sideways:flex-col sideways:justify-center-safe sideways:rounded-none sideways:py-4">
          <AnimatePresence mode="wait" initial={false}>
            {said ? (
              <motion.div key="said" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring.lively} className="grid min-h-60 content-center justify-items-center gap-4 text-center" role="status">
                <span className={cx('grid size-20 place-items-center rounded-full text-white', ended!.state === 'refused' ? 'bg-stop' : ended!.state === 'kept' ? 'bg-enamel' : 'bg-go')}>{ended!.state === 'refused' ? <X size={44} weight="bold" /> : ended!.state === 'kept' ? <Package size={44} weight="bold" /> : <Check size={44} weight="bold" />}</span>
                <p className="t-title [text-wrap:balance]">{said}</p>
              </motion.div>
            ) : (
              <motion.div key="ask" exit={{ opacity: 0, transition: { duration: 0.08 } }}>
                <div id={asks} className="@container">
                <div className="flex items-center gap-2.5">
                  <Plate label={v.unit} />
                  <span className="flex items-center gap-1.5 t-label text-ink-2">
                    <face.icon size={20} weight="duotone" aria-hidden />
                    {t(face.en, face.hi)}, {t(v.gate, placeHi(v.gate))}
                  </span>
                </div>
                <h1 className="mt-3 t-display [overflow-wrap:anywhere]" style={fit(question, 2.125)}>{question}</h1>
                <p className="mt-2 min-h-6 text-ink-2">
                  {[v.people > 1 && t(`${v.people} people`, `${v.people} लोग`), v.vehicleNo && fmtVehicle(v.vehicleNo), v.note].filter(Boolean).join(' · ') || (ringing ? t('Waiting at the barrier', 'बैरियर पर इंतज़ार') : t('The ring has stopped, but you can still answer.', 'घंटी रुक गई, पर आप अब भी जवाब दे सकते हैं।'))}
                </p>
                </div>
                <div inert={!ready} className={cx('transition-opacity duration-300', !ready && 'opacity-60')}>
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <Button tone="stop" size="xl" icon={X} className="whitespace-nowrap !px-2" disabled={decide.busy} onClick={() => void decide.run({ visitId: v.id, answer: 'deny' })}>
                      {t('No', 'नहीं')}
                    </Button>
                    <Button tone="go" size="xl" icon={Check} className="whitespace-nowrap !px-2" busy={decide.busy} onClick={() => void decide.run({ visitId: v.id, answer: 'approve' })}>
                      {child ? t('Allow', 'जाने दें') : t('Let in', 'आने दें')}
                    </Button>
                  </div>
                  <div className={cx('mt-3 grid gap-3', v.kind === 'delivery' && society.gatePhone ? 'grid-cols-2' : 'grid-cols-1')}>
                    {v.kind === 'delivery' && (
                      <Button tone="slab" icon={Package} className="!px-3 text-[0.9375rem]" disabled={decide.busy} onClick={() => void decide.run({ visitId: v.id, answer: 'leave_at_gate' })}>
                        {t('Keep at the gate', 'गेट पर रखें')}
                      </Button>
                    )}
                    {society.gatePhone && (
                      <a href={`tel:${society.gatePhone}`} className="flex min-h-12 items-center justify-center gap-2 rounded-control bg-slab px-3 text-center text-[0.9375rem] font-[640] leading-tight active:scale-[0.985]">
                        <PhoneCall size={20} weight="bold" aria-hidden />
                        {t('Talk to the guard', 'गार्ड से बात करें')}
                      </a>
                    )}
                  </div>
                </div>
                {more > 0 && <p className="mt-4 text-center t-label text-ink-3">{t(`${more} more waiting after this`, `इसके बाद ${more} और`)}</p>}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </dialog>
  )
}
