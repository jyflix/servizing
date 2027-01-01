import { CaretDown, CaretRight, PersonSimpleRun, PhoneCall, WifiSlash } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router'
import { placeHi } from '@shared/placeWords'
import { roleInfo } from '@shared/roles'
import { MINUTE } from '@shared/time'
import { SOS_OUTCOMES, SOS_RINGS_MS } from '@shared/visits'
import { heard, stopCalling, useCall } from '@/features/care/calling'
import { sayCalled } from '@/features/care/line'
import { allAlerts, answersIn, clock, ownAlert, sosFace } from '@/features/care/words'
import { floorWords } from '@/features/people/words'
import { useAct, useApi, type Out } from '@/lib/api'
import { now as clockNow } from '@/lib/clock'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useCalm, useModal, useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { alarm } from '@/lib/sound'
import { useHeld, useHold } from '@/lib/urgent'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Chips, Input } from '@/ui/Form'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { useMe } from './me'

type Alert = Out['care']['active']['alerts'][number] | Out['care']['mySos']['open'][number]
/** Strips for two alerts leave room for the page. More of them are one tap away. */
const ROOM = 2
/** What somebody has put away. When the same call turns into a fire, they have not heard that yet. */
const heardAs = (a: Alert) => `${a.id} ${a.kind}`

/**
 * When somebody presses SOS, everyone who can help sees this over whatever they were doing. The first to tap "I am going"
 * is named to the person in trouble and to everyone else, and the alarm quietens to a strip that stays until it is over.
 */
export function SosAlarm() {
  const me = useMe()
  const { pathname } = useLocation()
  const api = useApi()
  const page = me.waiting ? '/sos' : `${roleInfo[me.active.role].home}/sos`
  // In whatever society they can help, and wherever their people live: an emergency does not ask what the app is on.
  const seats = answersIn(me)
  const call = useCall()
  const active = useQuery(api.care.active.queryOptions(undefined, { enabled: seats.size > 0, staleTime: 0, refetchInterval: 60_000 }))
  const mine = useQuery(api.care.mySos.queryOptions(undefined, { enabled: me.hats.some((h) => h.societyId), staleTime: 0, refetchInterval: call ? 5_000 : 60_000 }))
  const alerts: Alert[] = allAlerts(active.data?.alerts ?? [], mine.data?.open ?? [], seats)
  const [quiet, setQuiet] = useState<string[]>([])
  const here = pathname.endsWith('/sos')
  // A call for help that has not got through goes on from any page, and every page says so.
  const known = call !== null && mine.data !== undefined && heard(call, mine.data.open, mine.data.now, mine.dataUpdatedAt)
  useEffect(() => {
    if (!known) return
    stopCalling(true)
    if (!here) sayCalled()
  }, [known]) // eslint-disable-line react/exhaustive-deps
  const stuck = !here && call?.failed
  // Nobody is woken by their own call, and nobody is asked to go anywhere in the seconds in which they call for help themselves. Apart
  // from that there is no page on which somebody else's emergency stays silent: the phone at the gate can lie open on any of them.
  const calls = useHeld('calling')
  const ringing = calls ? [] : alerts.filter((a) => a.status === 'active' && !a.mine && !quiet.includes(heardAs(a)))
  const loud = ringing[0]
  useHold('alarm', Boolean(loud))
  // On the page of the button one's own stands large. Everywhere else it is a strip like the others, and the way back to that page.
  const own = ownAlert(here ? alerts : undefined, useNow(10_000))
  const calm = loud ? [] : alerts.filter((a) => a !== own)
  const [all, setAll] = useState(false)
  const shown = all ? calm : calm.slice(0, ROOM)
  const hidden = calm.slice(ROOM)
  useEffect(() => {
    if (!hidden.length) setAll(false)
  }, [hidden.length])
  const height = (shown.length + (stuck ? 1 : 0)) * 3.75 + (hidden.length ? 2.5 : 0)
  /** `forGood` once this person goes, or has been told as family. That somebody else goes is a hope: until one does, it asks again each minute, as the phones do. */
  const hush = (a: Alert, forGood: boolean) => {
    const what = heardAs(a)
    setQuiet((q) => [...q, what])
    if (!forGood && clockNow() - a.createdAt.getTime() < SOS_RINGS_MS - MINUTE) setTimeout(() => setQuiet((q) => q.filter((x) => x !== what)), MINUTE)
  }
  // The strip sits above the page and pushes it down, so it never covers a button someone needs. The page of the button is as red as the strip, and joins on to it.
  useEffect(() => {
    document.documentElement.style.setProperty('--strip', height ? `${height + (here ? 0 : 0.5)}rem` : '0px')
  }, [height, here])
  const line = (a: Alert) => {
    const to = a.own ? page : `${page}/${a.id}`
    return <Strip key={a.id} alert={a} responds={seats.has(a.societyId)} to={pathname === to || (a.own && here) ? undefined : to} />
  }
  return createPortal(
    <>
      <AnimatePresence>{loud && <Alarm key={loud.id} alert={loud} next={ringing.slice(1)} responds={seats.has(loud.societyId)} onQuiet={(goes) => hush(loud, goes || !seats.has(loud.societyId))} />}</AnimatePresence>
      <div className="fixed inset-x-0 top-0 z-40 max-h-dvh overflow-y-auto pt-[var(--safe-top)]">
        <AnimatePresence>
          {stuck && <Unheard key="mine" to={page} />}
          {shown.map(line)}
          {hidden.length > 0 && <More key="more" hidden={hidden} open={all} onOpen={() => setAll(!all)} />}
        </AnimatePresence>
      </div>
    </>,
    document.body,
  )
}

/** A flat is known by its plate. Any other place is said in words, and the society too when it is not the one the app is on. */
function usePlace() {
  const me = useMe()
  const { t } = useWords()
  return {
    place: (a: Alert) => (a.unitId ? a.unit : t(a.unit, placeHi(a.unit))),
    elsewhere: (a: Alert) => (a.societyId !== me.society?.id && a.unit !== a.society ? a.society : null),
  }
}

function Alarm({ alert: a, next, responds, onQuiet }: { alert: Alert; /** They ring after this one. */ next: Alert[]; responds: boolean; onQuiet: (goes: boolean) => void }) {
  const api = useApi()
  const { t } = useWords()
  const { place, elsewhere } = usePlace()
  const ref = useRef<HTMLDialogElement>(null)
  const still = useCalm()
  const face = sosFace[a.kind]
  // In a drill a guard gets the number with its middle hidden. The flat's own phone is still there to ring.
  const number = [a.phone, a.homePhone].find((n) => n && /^\d{6,}$/.test(n))
  const go = useAct(api.care.ackSos.mutationOptions(), { touch: ['care'], feel: 'yes', onDone: () => onQuiet(true) })
  useModal(ref)
  useEffect(() => {
    const wail = () => {
      alarm.siren()
      haptic('no')
      // Something that was already on its way may have opened a panel over it since.
      const box = ref.current
      const top = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2)
      if (box?.open && top && top !== document.documentElement && !box.contains(top)) {
        box.close()
        box.showModal()
      }
    }
    wail()
    const timer = setInterval(wail, 2600)
    return () => clearInterval(timer)
  }, [])
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onQuiet(false) }} aria-label="SOS" className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 backdrop:bg-transparent">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }} className="on-fill flex h-full flex-col bg-[#a92414] text-white sideways:flex-row">
        {!still && <motion.div className="pointer-events-none fixed inset-0 bg-[#d3301d]" animate={{ opacity: [0, 1, 0] }} transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }} aria-hidden />}
        {/* What it says may be longer than the phone is high, or the phone lie on its side. The buttons never leave the screen for that. */}
        <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center-safe overflow-y-auto px-6 py-3 text-center">
          <div className="flex flex-col items-center" role="alert">
            {a.drill && <p className="mb-5 rounded-full bg-white px-5 py-1.5 text-lg font-[760] text-[#a92414]">{t('DRILL, not real', 'अभ्यास, असली नहीं')}</p>}
            <motion.span initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={spring.lively} className="grid size-[min(7rem,12.5dvh)] place-items-center rounded-[34%] bg-white text-[#a92414] [&>svg]:size-[58%]"><face.icon weight="fill" aria-hidden /></motion.span>
            <p className="mt-[min(1.5rem,2.5dvh)] text-[clamp(2.4rem,11vw,3.75rem)] font-[830] leading-[1.02] [font-stretch:110%] sideways:text-[clamp(2rem,11dvh,3rem)]">{t(face.en, face.hi)}</p>
            <div className="mt-[min(1.25rem,2dvh)]">{a.unitId ? <Plate label={a.unit} size="xl" /> : <span className="text-2xl font-[720]">{place(a)}</span>}</div>
            {elsewhere(a) && <p className="mt-3 text-xl font-[720]">{elsewhere(a)}</p>}
            {/* Raised by staff for a flat, it has the flat in the place of a name, and that stands above already. */}
            <p className="mt-[min(1.25rem,2dvh)] text-xl font-[640]">{[a.name !== a.unit && a.name, a.tower && a.floor !== null && `${t(`Tower ${a.tower}`, `टावर ${a.tower}`)}, ${floorWords(a.floor, t).toLowerCase()}`].filter(Boolean).join(', ')}</p>
            {a.note && <p className="mt-2 text-lg opacity-90">{a.note}</p>}
          </div>
          <Since at={a.createdAt} />
          {next.length > 0 && (
            <p className="mt-3 rounded-[1.25rem] bg-black/25 px-4 py-1.5 font-[650]" role="status">
              {t(next.length === 1 ? 'Another alert is waiting' : `${next.length} more alerts are waiting`, `${next.length} और अलर्ट`)}: {next.slice(0, 4).map((n, i) => <span key={n.id}>{i > 0 && ', '}<span className="whitespace-nowrap">{place(n)}</span></span>)}{next.length > 4 && '…'}
            </p>
          )}
        </div>
        <div className="relative mx-auto w-full max-w-md shrink-0 space-y-3 px-6 pb-[calc(1.5rem+var(--safe-bottom))] pt-1 sideways:mx-0 sideways:w-[22rem] sideways:self-center sideways:pb-0 sideways:pl-2">
          {responds && (
            <button type="button" disabled={go.busy} onClick={() => void go.run({ alertId: a.id })} className="flex min-h-[5rem] w-full items-center justify-center gap-3 rounded-[1.375rem] bg-white text-2xl font-[770] text-[#a92414] active:scale-[0.985]">
              <PersonSimpleRun size={34} weight="bold" aria-hidden />
              {t('I am going', 'मैं रास्ते में हूं')}
            </button>
          )}
          <div className="grid grid-cols-2 gap-3">
            {number && <a href={`tel:${number}`} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-black/25 font-[680]"><PhoneCall size={22} weight="fill" aria-hidden />{t('Call them', 'फ़ोन करें')}</a>}
            <button type="button" onClick={() => onQuiet(false)} className={cx('min-h-14 rounded-2xl bg-black/25 font-[680]', !number && 'col-span-2')}>{responds ? t('Someone else can', 'कोई और जाए') : t('Quieten', 'आवाज़ बंद')}</button>
          </div>
        </div>
      </motion.div>
    </dialog>
  )
}

/** Apart from the words that are read out: these would be read out again every second. */
function Since({ at }: { at: Date }) {
  const now = useNow(1000)
  return <p className="mt-3 text-2xl font-[760] t-num" role="timer" aria-live="off">{clock(now - at.getTime())}</p>
}

/** Pressed by mistake is a button of its own. */
const outcomes = SOS_OUTCOMES.slice(0, 4)

/** Nobody knows yet that this person needs help. The way back to the numbers to call has to stay in sight. */
function Unheard({ to }: { to: string }) {
  const { t } = useWords()
  return (
    <motion.div layout initial={{ y: '-100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }} transition={spring.calm} className="on-fill bg-[#c22e1d] text-white" role="alert">
      <Link to={to} className="ring-in flex h-[3.75rem] items-center gap-3 px-4">
        <WifiSlash size={26} weight="bold" className="shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate font-[700]">{t('SOS: nobody has been told yet', 'SOS: अभी किसी को खबर नहीं गई')}</span>
          <span className="block truncate t-small opacity-85">{t('Still trying. Tap for numbers to call.', 'कोशिश जारी है। फ़ोन नंबर के लिए दबाएं।')}</span>
        </span>
        <CaretRight size={18} weight="bold" className="shrink-0" aria-hidden />
      </Link>
    </motion.div>
  )
}

/** The ones there is no room for. None of them may be forgotten, so this says where they are. */
function More({ hidden, open, onOpen }: { hidden: Alert[]; open: boolean; onOpen: () => void }) {
  const { t } = useWords()
  const { place } = usePlace()
  const face = (a: Alert) => t(sosFace[a.kind].en, sosFace[a.kind].hi)
  return (
    <motion.button type="button" layout initial={{ y: '-100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }} transition={spring.calm} aria-expanded={open} onClick={onOpen} className="on-fill ring-in flex h-10 w-full items-center gap-2 border-b border-white/15 bg-[#a92414] px-4 text-left text-white">
      <span className="min-w-0 flex-1 truncate font-[660]">{open ? t('Show fewer', 'कम दिखाएं') : t(`${hidden.length} more: ${hidden.map((a) => `${place(a)}, ${face(a)}`).join('; ')}`, `${hidden.length} और: ${hidden.map((a) => `${place(a)}, ${face(a)}`).join('; ')}`)}</span>
      <CaretDown size={18} weight="bold" className={cx('shrink-0 transition-transform duration-150', open && 'rotate-180')} aria-hidden />
    </motion.button>
  )
}

/**
 * It leads back (`to`): one's own to the page that has the numbers, any other to where exactly it is and whom to phone. Saying that one
 * goes to one's own would only tell everybody else to stay.
 */
function Strip({ alert: a, responds, to }: { alert: Alert; responds: boolean; to: string | undefined }) {
  const api = useApi()
  const { t } = useWords()
  const { place, elsewhere } = usePlace()
  const now = useNow(1000)
  const [open, setOpen] = useState(false)
  const [said, setSaid] = useState('')
  const ack = useAct(api.care.ackSos.mutationOptions(), { touch: ['care'], feel: 'yes' })
  const end = useAct(api.care.resolveSos.mutationOptions(), { touch: ['care'], done: t('Closed. Thank you.', 'बंद किया। धन्यवाद।'), onDone: () => setOpen(false) })
  const seen = a.status === 'acknowledged'
  const who = a.ackBy?.split(' ')[0]
  const face = sosFace[a.kind]
  const headline = a.own ? (seen ? t(`${who} is coming`, `${who} आ रहे हैं`) : t('Your SOS: no answer yet', 'आपका SOS: अभी जवाब नहीं')) : [a.kind === 'other' ? 'SOS' : t(face.en, face.hi), !a.unitId && place(a), elsewhere(a)].filter(Boolean).join(', ')
  // What can be cut off on a narrow phone stands last.
  const more = a.own
    ? [seen ? t('your SOS', 'आपका SOS') : to ? t('tap for numbers to call', 'फ़ोन नंबर के लिए दबाएं') : t('hold the button to call again', 'बटन दबाकर फिर बुलाएं')]
    : [seen ? t(`${who} is on it`, `${who} देख रहे हैं`) : t('nobody has answered', 'किसी ने जवाब नहीं दिया'), a.name !== a.unit && a.name]
  const words = (
    <>
      {a.unitId && <Plate label={a.unit} size="s" />}
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate font-[700]">{a.drill && `${t('Drill', 'अभ्यास')}: `}{headline}</span>
        <span className="block truncate t-small opacity-85 t-num">{[clock(now - a.createdAt.getTime()), ...more].filter(Boolean).join(', ')}</span>
      </span>
    </>
  )
  return (
    <motion.div layout initial={{ y: '-100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }} transition={spring.calm} className={cx('on-fill flex h-[3.75rem] items-center gap-3 border-b border-white/15 pr-4 text-white', seen ? 'bg-[#7c1509]' : 'bg-[#c22e1d]')}>
      {to ? <Link to={to} className="ring-in flex h-full min-w-0 flex-1 items-center gap-3 pl-4">{words}<CaretRight size={18} weight="bold" className="shrink-0" aria-hidden /></Link> : <p className="flex min-w-0 flex-1 items-center gap-3 pl-4">{words}</p>}
      {responds && (seen ? <Button size="s" tone="line" className="!text-ink" onClick={() => setOpen(true)}>{t('It is over', 'खत्म हुआ')}</Button> : !a.own && <Button size="s" tone="line" className="!text-ink" busy={ack.busy} onClick={() => void ack.run({ alertId: a.id })}>{t('I am going', 'मैं रास्ते में हूं')}</Button>)}
      <Sheet open={open} onClose={() => setOpen(false)} title={t('How did it end?', 'क्या हुआ?')} width={440}>
        <div className="space-y-4 pb-2">
          <Chips label={t('Outcome', 'नतीजा')} value={said} onChange={setSaid} options={outcomes.map(([en, hi]) => ({ value: en, label: t(en, hi) }))} />
          <Input aria-label={t('What happened', 'क्या हुआ')} placeholder={t('Or write what happened', 'या लिखें क्या हुआ')} value={outcomes.some(([en]) => en === said) ? '' : said} onChange={(e) => setSaid(e.target.value)} />
          <Button size="l" full busy={end.busy} disabled={said.trim().length < 3} onClick={() => void end.run({ alertId: a.id, outcome: said })}>{t('Close this alert', 'अलर्ट बंद करें')}</Button>
          <Button tone="ghost" full busy={end.busy} onClick={() => void end.run({ alertId: a.id, outcome: 'Pressed by mistake', falseAlarm: true })}>{t('It was a false alarm', 'गलती से दबा था')}</Button>
        </div>
      </Sheet>
    </motion.div>
  )
}
