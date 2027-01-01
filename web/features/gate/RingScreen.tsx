import { CaretDown, Check, Package, PhoneCall, X } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useId, useRef, useState } from 'react'
import { fmtVehicle } from '@shared/format'
import { placeHi } from '@shared/placeWords'
import { dayPart } from '@shared/time'
import type { GateScene, GateState } from '@/art/GateScene'
import { lights, onSky } from '@/art/light'
import { cx } from '@/lib/cx'
import { fit } from '@/lib/fit'
import { useTakeover } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button, IconButton } from '@/ui/Button'
import { Photo } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { Countdown } from '@/ui/Time'
import type { Ringing } from './ringing'
import { kindFace, visitorName } from './words'

export type Answer = 'approve' | 'deny' | 'leave_at_gate'
/** What has just become of a question. */
export interface Ended {
  visit: Ringing
  state: GateState
  /** Who answered, if it was somebody else. */
  by: string | null
  /** The guard let them through without an answer. */
  unasked?: boolean
}
/** What an answer looks like at the gate. A parcel to be kept there opens nothing. */
export const sceneOf = (status: string): GateState => (status === 'denied' ? 'refused' : status === 'leave_at_gate' ? 'kept' : 'allowed')
/** A yes opens nothing by itself: the guard has to have read it, and somebody at home can still say no. So it says what is true now. */
export function sayEnded({ visit, state, by, unasked }: Ended, t: (en: string, hi: string) => string): string {
  const child = visit.kind === 'child_exit'
  if (state === 'refused') return by ? t(`${by} said no`, `${by} ने मना किया`) : child ? t('Not allowed out', 'बाहर नहीं जाने दिया') : t('Not allowed in', 'अंदर नहीं आने दिया')
  if (state === 'kept') return by ? t(`${by} asked the guard to keep it`, `${by} ने गेट पर रखने को कहा`) : t('The guard keeps it for you', 'गार्ड इसे आपके लिए रख लेगा')
  if (unasked) return child ? t('The guard let them out', 'गार्ड ने बाहर जाने दिया') : t('The guard let them in', 'गार्ड ने आने दिया')
  return by ? t(`${by} said yes`, `${by} ने हां कहा`) : t('The guard has your answer', 'गार्ड को आपका जवाब मिल गया')
}

interface Props {
  visit: Ringing
  /** The picture of the gate, once it is there. */
  Scene: typeof GateScene | null
  ringing: boolean
  /** Somebody has opened it, and it did not come up by itself. */
  asked: boolean
  /** The answer that is on its way. */
  going: Answer | null
  ended: Ended | null
  /** How many more have a question after this. */
  after: number
  /** It is at the gate of another society than the one the app is on. */
  elsewhere: boolean
  onAnswer: (answer: Answer) => void
  onHide: () => void
}

/** One question: who it is, and the answers. */
export function RingScreen({ visit: v, Scene, ringing, asked, going, ended, after, elsewhere, onAnswer, onHide }: Props) {
  const { t } = useWords()
  const ref = useRef<HTMLDialogElement>(null)
  const ready = useTakeover(ref, asked ? 0 : undefined)
  const asks = useId()
  const [late] = useState(!Scene)
  const child = v.kind === 'child_exit'
  const face = kindFace[v.kind]
  const question = child ? t(`${v.name} wants to go out alone`, `${v.name} को अकेले बाहर जाना है`) : visitorName(v)
  // Who it is has to be read together with the answers. So a long name gets smaller letters, and a name on a low screen too, which has room for two lines.
  const size = `min(${fit(question, 2.125).fontSize}, max(1.375rem, min(8.5dvh, ${Math.round(310 / question.length)}cqi)))`
  const more = after > 0 && t(`${after} more waiting after this`, `इसके बाद ${after} और`)

  /** The one that was tapped shows that it is on its way, and the others wait for what comes of it. */
  const button = (answer: Answer) => ({ busy: going === answer, disabled: going !== null, onClick: () => onAnswer(answer) })

  const state: GateState = ended?.state ?? (ringing ? 'waiting' : 'quiet')
  const said = ended && sayEnded(ended, t)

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
          {Scene && (
            <motion.div initial={late && { opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0">
              <Scene kind={v.kind} company={v.company} state={state} className="size-full" />
            </motion.div>
          )}
          <div className={cx('absolute inset-x-0 top-0 flex items-start justify-between p-4 pt-[calc(1rem+var(--safe-top))]', onSky(lights[dayPart()]))}>
            <span inert={!ready} className={cx('transition-opacity duration-300', !ready && 'opacity-60')}>{!ended && <IconButton icon={CaretDown} label={t('Not now', 'अभी नहीं')} tone="card" onClick={onHide} />}</span>
            {ringing && v.askedAt && (
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring.lively} className="scheme-dark grid place-items-center rounded-full bg-[rgb(12_19_16/0.82)] p-1.5">
                <Countdown until={v.ringUntil!} from={v.askedAt} size={66} stroke={6} tone="white" track="rgb(255 255 255 / 0.22)" />
              </motion.span>
            )}
          </div>
          {more && !ended && <p className="scheme-dark absolute bottom-4 left-4 hidden rounded-full bg-[rgb(12_19_16/0.82)] px-3.5 py-1.5 t-label text-white sideways:block">{more}</p>}
          {v.photoId && !ended && (
            <motion.div initial={{ scale: 0.6, opacity: 0, rotate: -8 }} animate={{ scale: 1, opacity: 1, rotate: -3 }} transition={{ ...spring.lively, delay: 0.3 }} className="absolute bottom-10 right-4 rounded-2xl bg-white p-1.5 shadow-lift">
              <Photo id={v.photoId} alt={t('Photo taken at the gate', 'गेट पर ली गई फ़ोटो')} className="size-24 rounded-xl" />
            </motion.div>
          )}
        </div>

        <div className="relative -mt-6 min-h-0 overflow-y-auto overscroll-contain rounded-t-sheet bg-paper px-6 pt-6 [--below:calc(1.5rem+var(--safe-bottom))] sideways:mt-0 sideways:flex sideways:w-[min(26rem,54vw)] sideways:shrink-0 sideways:flex-col sideways:justify-center-safe sideways:rounded-none sideways:pt-4 sideways:[--below:1rem]">
          <AnimatePresence mode="wait" initial={false}>
            {said ? (
              <motion.div key="said" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring.lively} className="grid min-h-60 content-center justify-items-center gap-4 pb-(--below) text-center" role="status">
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
                    {t(face.en, face.hi)}, {t(v.gate, placeHi(v.gate))}{elsewhere && `, ${v.society}`}
                  </span>
                </div>
                <h1 className="mt-3 t-display [overflow-wrap:anywhere] sideways:mt-2" style={{ fontSize: size }}>{question}</h1>
                <p className="mt-2 min-h-6 text-ink-2">
                  {[v.people > 1 && t(`${v.people} people`, `${v.people} लोग`), v.vehicleNo && fmtVehicle(v.vehicleNo), v.note].filter(Boolean).join(' · ') || (ringing ? t('Waiting at the barrier', 'बैरियर पर इंतज़ार') : t('The ring has stopped, but you can still answer.', 'घंटी रुक गई, पर आप अब भी जवाब दे सकते हैं।'))}
                </p>
                </div>
                {/* A long name in large letters can be higher than a phone that lies on its side. It goes behind the answers, which stay where they are. */}
                <div className="sticky bottom-0 -mx-6 bg-gradient-to-t from-paper from-[calc(100%-1.25rem)] to-transparent px-6 pb-(--below) pt-5">
                <div inert={!ready} className={cx('transition-opacity duration-300', !ready && 'opacity-60')}>
                  <div className="grid grid-cols-2 gap-3">
                    <Button tone="stop" size="xl" icon={X} className="whitespace-nowrap !px-2 sideways:!min-h-15" {...button('deny')}>
                      {t('No', 'नहीं')}
                    </Button>
                    <Button tone="go" size="xl" icon={Check} className="whitespace-nowrap !px-2 sideways:!min-h-15" {...button('approve')}>
                      {child ? t('Allow', 'जाने दें') : t('Let in', 'आने दें')}
                    </Button>
                  </div>
                  <div className={cx('mt-3 grid gap-3', v.kind === 'delivery' && v.gatePhone ? 'grid-cols-2' : 'grid-cols-1')}>
                    {v.kind === 'delivery' && (
                      <Button tone="slab" icon={Package} className="!px-3 text-[0.9375rem]" {...button('leave_at_gate')}>
                        {t('Keep at the gate', 'गेट पर रखें')}
                      </Button>
                    )}
                    {v.gatePhone && (
                      <a href={`tel:${v.gatePhone}`} className="flex min-h-12 items-center justify-center gap-2 rounded-control bg-slab px-3 text-center text-[0.9375rem] font-[640] leading-tight active:scale-[0.985]">
                        <PhoneCall size={20} weight="bold" aria-hidden />
                        {t('Talk to the guard', 'गार्ड से बात करें')}
                      </a>
                    )}
                  </div>
                </div>
                {more && <p className="mt-4 text-center t-label text-ink-3 sideways:hidden">{more}</p>}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </dialog>
  )
}
