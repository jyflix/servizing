import { CalendarPlus } from '@phosphor-icons/react'
import { animate, AnimatePresence, motion, useMotionValue } from 'motion/react'
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { haptic } from '@/lib/haptics'
import { useCalm } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { dayNight } from '@/lib/dayNight'
import { fade, spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { saveToCalendar } from './calendarFile'
import { Flight, flying, Ticket, tornTop } from './Ticket'
import type { Visit } from './words'

export interface Torn {
  visit: Visit
  /** Where the booking bar stood when it was pressed: the ticket is torn from there. */
  from: DOMRect
  /** Said when part of what was asked for went to someone else in the meantime. */
  missed: string | null
}

/**
 * The booking comes off the page as a ticket: it gives along its holes from one side, pulls free, and settles in the middle.
 * This is the one place in bookings that takes its time, because it happens once.
 */
export function TornTicket({ torn, onDone }: { torn: Torn | null; onDone: () => void }) {
  return createPortal(<AnimatePresence>{torn && <Tear key={torn.visit.key} torn={torn} onDone={onDone} />}</AnimatePresence>, document.body)
}

/** How much of the strip stays behind on the page. */
const STUB = 24
/** The page behind is dark, so at night the paper is a shade lighter than cards are, or the tear could not be seen. */
const PAPER = { '--card': dayNight('#fff', '#2c3a33') } as CSSProperties

function Tear({ torn: { visit: v, from, missed }, onDone }: { torn: Torn; onDone: () => void }) {
  const { t } = useWords()
  const calm = useCalm()
  const dialog = useRef<HTMLDialogElement>(null)
  const ticket = useRef<HTMLDivElement>(null)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const scale = useMotionValue(1)
  const rotate = useMotionValue(0)
  const [free, setFree] = useState(calm)
  const pending = v.first.status === 'pending'

  useLayoutEffect(() => {
    const d = dialog.current!
    d.showModal()
    haptic('yes')
    // Closed before it goes, or the focus would not find its way back.
    if (calm) return () => d.close()
    // Put it where the bar was before the first frame is drawn.
    const box = ticket.current!.getBoundingClientRect()
    const start = { x: from.left + from.width / 2 - (box.left + box.width / 2), y: from.bottom - STUB - box.bottom, scale: Math.min(1, from.width / box.width) }
    x.set(start.x)
    y.set(start.y)
    scale.set(start.scale)
    let on = true
    void (async () => {
      await Promise.all([animate(rotate, -6, { ...spring.base, delay: 0.1 }), animate(y, start.y - 10, { ...spring.base, delay: 0.1 })])
      if (!on) return
      haptic('light')
      setFree(true)
      for (const [value, to] of [[x, 0], [y, 0], [scale, 1], [rotate, 0]] as const) void animate(value, to, spring.lively)
    })()
    return () => {
      on = false
      d.close()
    }
  }, []) // eslint-disable-line react/exhaustive-deps

  return (
    <dialog ref={dialog} style={PAPER} onCancel={(e) => { e.preventDefault(); onDone() }} aria-label={pending ? t('Your request', 'आपका अनुरोध') : t('Your ticket', 'आपका टिकट')} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 text-ink backdrop:bg-transparent">
      <motion.div className="absolute inset-0 bg-[rgb(10_18_14/0.97)]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} onClick={onDone} />
      {!calm && <motion.div animate={free ? { y: 90, opacity: 0 } : { y: 0, opacity: 1 }} transition={spring.calm} className="absolute rounded-b-xl bg-card" style={{ ...tornTop, left: from.left, width: from.width, top: from.bottom - STUB, height: STUB }} aria-hidden />}
      <motion.div exit={{ opacity: 0, y: 24, transition: { duration: 0.16 } }} className="pointer-events-none relative flex h-full flex-col items-center justify-center overflow-y-auto px-5 py-8">
        <motion.div ref={ticket} initial={calm ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={fade} className="pointer-events-auto relative z-10 w-full max-w-[22rem]" style={{ x, y, scale, rotate, originX: 0, originY: 1, ...flying }}>
          <Flight />
          <Ticket visit={v} big />
        </motion.div>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: free ? 1 : 0 }} transition={{ ...fade, delay: calm ? 0 : 0.16 }} className="pointer-events-auto mt-7 w-full max-w-[22rem] text-center text-white">
          <p className="text-xl font-[740] [font-stretch:106%]" role="status">{pending ? t('Asked for', 'अनुरोध भेज दिया') : t('It is yours', 'यह आपकी हुई')}</p>
          <p className="mx-auto mt-2 max-w-[34ch] text-white/85">{missed ?? (pending ? t('The office will say yes or no, and you will get an alert. Nothing is charged until then.', 'ऑफिस हां या ना कहेगा और आपको अलर्ट मिलेगा। तब तक कोई पैसा नहीं लगेगा।') : t('It is kept under Bookings. If plans change, cancel it so someone else can have it.', 'यह बुकिंग में रखी है। मन बदले तो रद्द कर दें, ताकि कोई और आ सके।'))}</p>
          <div className="mt-6 grid grid-cols-2 gap-2.5">
            <Button tone="slab" className="scheme-dark" icon={CalendarPlus} onClick={() => saveToCalendar({ id: v.key, title: v.first.amenity, startsAt: v.startsAt, endsAt: v.endsAt, place: v.first.place })}>{t('My calendar', 'मेरा कैलेंडर')}</Button>
            <Button autoFocus onClick={onDone}>{t('Done', 'ठीक है')}</Button>
          </div>
        </motion.div>
      </motion.div>
    </dialog>
  )
}
