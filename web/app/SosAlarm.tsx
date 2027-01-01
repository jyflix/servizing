import { CaretRight, PersonSimpleRun, PhoneCall, WifiSlash } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router'
import { roleInfo } from '@shared/roles'
import { MINUTE } from '@shared/time'
import { SOS_OUTCOMES, SOS_RINGS_MS } from '@shared/visits'
import { heard, stopCalling, useCall } from '@/features/care/calling'
import { sayCalled } from '@/features/care/line'
import { clock, ownAlert, sosFace } from '@/features/care/words'
import { floorWords } from '@/features/people/words'
import { useAct, useApi, type Out } from '@/lib/api'
import { now as clockNow } from '@/lib/clock'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useCalm, useModal, useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { sound } from '@/lib/sound'
import { useHeld, useHold } from '@/lib/urgent'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Chips, Input } from '@/ui/Form'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { useMe } from './me'

type Alert = Out['care']['active']['alerts'][number] | Out['care']['mySos']['open'][number]

/**
 * When somebody presses SOS, everyone who can help sees this over whatever they were doing. The first to tap "I am going"
 * is named to the person in trouble and to everyone else, and the alarm quietens to a strip that stays until it is over.
 */
export function SosAlarm() {
  const me = useMe()
  const { pathname } = useLocation()
  const api = useApi()
  const responds = me.can('sos.respond') && Boolean(me.society)
  const family = me.active.role === 'resident'
  const active = useQuery(api.care.active.queryOptions(undefined, { enabled: responds, staleTime: 0, refetchInterval: 60_000 }))
  const home = useQuery(api.care.mySos.queryOptions(undefined, { enabled: family, staleTime: 0, refetchInterval: 60_000 }))
  const [quiet, setQuiet] = useState<string[]>([])
  const alerts: Alert[] = responds ? (active.data?.alerts ?? []) : family ? (home.data?.open.filter((a) => !a.mine) ?? []) : []
  const here = pathname.endsWith('/sos')
  // A call for help that has not got through goes on from any page, and every page says so.
  const call = useCall()
  const mine = useQuery(api.care.mySos.queryOptions(undefined, { enabled: call !== null, staleTime: 0, refetchInterval: 5_000 }))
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
  const loud = calls ? undefined : alerts.find((a) => a.status === 'active' && !a.mine && !quiet.includes(a.id))
  useHold('alarm', Boolean(loud))
  const own = ownAlert(here ? alerts : undefined, me.active.role, useNow(10_000))
  const calm = loud ? [] : alerts.filter((a) => a !== own).slice(0, 2)
  const strips = calm.length + (stuck ? 1 : 0)
  /** `forGood` once this person goes, or has been told as family. That somebody else goes is a hope: until one does, it asks again each minute, as the phones do. */
  const hush = (a: Alert, forGood: boolean) => {
    setQuiet((q) => [...q, a.id])
    if (!forGood && clockNow() - a.createdAt.getTime() < SOS_RINGS_MS - MINUTE) setTimeout(() => setQuiet((q) => q.filter((id) => id !== a.id)), MINUTE)
  }
  // The strip sits above the page and pushes it down, so it never covers a button someone needs. The page of the button is as red as the strip, and joins on to it.
  useEffect(() => {
    document.documentElement.style.setProperty('--strip', strips ? `calc(${strips * 3.75}rem + ${here ? 0 : 0.5}rem)` : '0px')
  }, [strips, here])
  return createPortal(
    <>
      <AnimatePresence>{loud && <Alarm key={loud.id} alert={loud} responds={responds} onQuiet={(goes) => hush(loud, goes || !responds)} />}</AnimatePresence>
      <div className="fixed inset-x-0 top-0 z-40 pt-[var(--safe-top)]">
        <AnimatePresence>
          {stuck && <Unheard key="mine" to={`${roleInfo[me.active.role].home}/sos`} />}
          {calm.map((a) => <Strip key={a.id} alert={a} responds={responds} own={a.mine && !a.unitId} />)}
        </AnimatePresence>
      </div>
    </>,
    document.body,
  )
}

function Alarm({ alert: a, responds, onQuiet }: { alert: Alert; responds: boolean; onQuiet: (goes: boolean) => void }) {
  const api = useApi()
  const { t } = useWords()
  const ref = useRef<HTMLDialogElement>(null)
  const still = useCalm()
  const now = useNow(1000)
  const face = sosFace[a.kind]
  // In a drill a guard gets the number with its middle hidden. The flat's own phone is still there to ring.
  const number = [a.phone, a.homePhone].find((n) => n && /^\d{6,}$/.test(n))
  const go = useAct(api.care.ackSos.mutationOptions(), { touch: ['care'], feel: 'yes', onDone: () => onQuiet(true) })
  useModal(ref)
  useEffect(() => {
    const wail = () => {
      sound.siren()
      haptic('no')
    }
    wail()
    const timer = setInterval(wail, 2600)
    return () => clearInterval(timer)
  }, [])
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onQuiet(false) }} aria-label="SOS" className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 backdrop:bg-transparent">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }} className="flex h-full flex-col bg-[#a92414] text-white">
        {!still && <motion.div className="absolute inset-0 bg-[#d3301d]" animate={{ opacity: [0, 1, 0] }} transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }} aria-hidden />}
        <div className="relative flex flex-1 flex-col items-center justify-center px-6 text-center" role="alert">
          {a.drill && <p className="mb-5 rounded-full bg-white px-5 py-1.5 text-lg font-[760] text-[#a92414]">{t('DRILL, not real', 'अभ्यास, असली नहीं')}</p>}
          <motion.span initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={spring.lively} className="grid size-28 place-items-center rounded-[34%] bg-white text-[#a92414]"><face.icon size={66} weight="fill" aria-hidden /></motion.span>
          <p className="mt-6 text-[clamp(2.4rem,11vw,3.75rem)] font-[830] leading-[1.02] [font-stretch:110%]">{t(face.en, face.hi)}</p>
          <div className="mt-5">{a.unitId ? <Plate label={a.unit} size="xl" /> : <span className="text-2xl font-[720]">{a.unit}</span>}</div>
          <p className="mt-5 text-xl font-[640]">{a.name}{a.tower && a.floor !== null && `, ${`${t(`tower ${a.tower}`, `टावर ${a.tower}`)}, ${floorWords(a.floor, t).toLowerCase()}`}`}</p>
          {a.note && <p className="mt-2 text-lg opacity-90">{a.note}</p>}
          <p className="mt-3 text-2xl font-[760] t-num">{clock(now - a.createdAt.getTime())}</p>
        </div>
        <div className="relative mx-auto w-full max-w-md space-y-3 px-6 pb-[calc(1.5rem+var(--safe-bottom))]">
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

/** Pressed by mistake is a button of its own. */
const outcomes = SOS_OUTCOMES.slice(0, 4)

/** Nobody knows yet that this person needs help. The way back to the numbers to call has to stay in sight. */
function Unheard({ to }: { to: string }) {
  const { t } = useWords()
  return (
    <motion.div layout initial={{ y: '-100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }} transition={spring.calm} className="bg-[#c22e1d] text-white" role="alert">
      <Link to={to} className="flex h-[3.75rem] items-center gap-3 px-4">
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

function Strip({ alert: a, responds, own }: { alert: Alert; responds: boolean; /** They called for help themselves. Saying that they go would only tell everybody else to stay. */ own: boolean }) {
  const api = useApi()
  const { t } = useWords()
  const now = useNow(1000)
  const [open, setOpen] = useState(false)
  const [said, setSaid] = useState('')
  const ack = useAct(api.care.ackSos.mutationOptions(), { touch: ['care'], feel: 'yes' })
  const end = useAct(api.care.resolveSos.mutationOptions(), { touch: ['care'], done: t('Closed. Thank you.', 'बंद किया। धन्यवाद।'), onDone: () => setOpen(false) })
  const seen = a.status === 'acknowledged'
  return (
    <motion.div layout initial={{ y: '-100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }} transition={spring.calm} className={cx('flex h-[3.75rem] items-center gap-3 border-b border-white/15 px-4 text-white', seen ? 'bg-[#7c1509]' : 'bg-[#c22e1d]')}>
      {a.unitId ? <Plate label={a.unit} size="s" /> : null}
      <p className="min-w-0 flex-1 leading-tight">
        <span className="block truncate font-[700]">{a.drill && `${t('Drill', 'अभ्यास')}: `}{seen ? t(`${a.ackBy?.split(' ')[0]} is on it`, `${a.ackBy?.split(' ')[0]} देख रहे हैं`) : t('SOS, nobody has answered', 'SOS, किसी ने जवाब नहीं दिया')}</span>
        <span className="t-small opacity-85 t-num">{clock(now - a.createdAt.getTime())}, {a.name}</span>
      </p>
      {responds && (seen ? <Button size="s" tone="line" className="!text-ink" onClick={() => setOpen(true)}>{t('It is over', 'खत्म हुआ')}</Button> : !own && <Button size="s" tone="line" className="!text-ink" busy={ack.busy} onClick={() => void ack.run({ alertId: a.id })}>{t('I am going', 'मैं रास्ते में हूं')}</Button>)}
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
