import { Broom, CalendarX, CheckCircle, Hash, Package, QrCode, Truck, WarningCircle } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useLayoutEffect, useRef, useState } from 'react'
import { fmtVehicle } from '@shared/format'
import { PERMIT_KINDS } from '@shared/security'
import { fmtDate, istDay } from '@shared/time'
import { passFace, passUntil, soFar, visitorName } from '@/features/gate/words'
import { helperWords } from '@/features/people/words'
import { useAct, useApi, type Out } from '@/lib/api'
import { now } from '@/lib/clock'
import { fit } from '@/lib/fit'
import { haptic } from '@/lib/haptics'
import { useSideways, useStored } from '@/lib/hooks'
import { dateHi, useWords } from '@/lib/i18n'
import { sixDigits, type InView } from '@/lib/inView'
import { useGo } from '@/lib/nav'
import { sound } from '@/lib/sound'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Field, Input, Stepper } from '@/ui/Form'
import { AgainButton, CodeDesk, CodeWindows, Keypad } from '@/ui/Keypad'
import { Plate } from '@/ui/Plate'
import { Scan } from '@/ui/Scan'
import { Segmented } from '@/ui/Segmented'
import { Sheet } from '@/ui/Sheet'
import { Facts, Tile } from '@/ui/Surface'
import { useGateName } from './gateName'
import { KeepParcel } from './KeepParcel'
import { useDismissed } from './Verdicts'

type Found = Out['gate']['checkCode']
type Visit = Out['gate']['admitPass']

/** Six digits or a QR code: a guest's pass, a helper's card or a moving permit all go in the same box. */
export function CodeSheet({ mode, onClose, onMode }: { mode: 'keys' | 'scan' | null; onClose: () => void; onMode: (m: 'keys' | 'scan') => void }) {
  const api = useApi()
  const { t } = useWords()
  const [code, setCode] = useState('')
  const [shake, setShake] = useState(0)
  const [found, setFound] = useState<Found | null>(null)
  /** What a rider with a pass has handed over, and whether it is being written down. */
  const [parcel, setParcel] = useState<Visit | null>(null)
  const [writing, setWriting] = useState(false)
  const [, dealtWith] = useDismissed()
  const sideways = useSideways()
  /** The camera has read something that is no pass at all: the label of a parcel, a square to pay with. */
  const [other, setOther] = useState(false)
  /** The digits asked about last, for when nobody could be asked. */
  const [last, setLast] = useState('')
  // "Try another code" brings the scanner back while the first pass is still held up to it.
  const seen = useRef<InView | null>(null)
  const close = () => {
    onClose()
    setTimeout(() => {
      seen.current = null
      reset()
    }, 280)
  }
  // Until its answer is here. One that comes when another has been typed since, or the box was closed, is about somebody else.
  const asked = useRef('')
  /** What stands in the windows. Somebody who is putting a digit right is typing the code of the next visitor, or this one again. */
  const typed = useRef(code)
  typed.current = code
  // A code that is wrong is told where the digits were, and gone with the next one. As a message on top of the screen it would still be
  // there when the right code has been typed.
  const check = useAct(api.gate.checkCode.mutationOptions(), {
    feel: 'none',
    quiet: true,
    question: true,
    open: mode !== null,
    onDone: (f, { code: of }) => {
      if (of !== asked.current || of !== typed.current) return
      if (f.problem) {
        sound.no()
        haptic('no')
      } else {
        sound.yes()
        haptic('yes')
      }
      setFound(f)
    },
  })
  const reset = () => {
    asked.current = ''
    setCode('')
    setFound(null)
    setOther(false)
    // What was wrong with the last visitor's code is no greeting for the next one.
    check.reset()
  }
  const look = async (digits: string) => {
    if (digits === asked.current) return
    asked.current = digits
    setLast(digits)
    const ok = await check.run({ code: digits })
    if (asked.current !== digits) return
    asked.current = ''
    if (!ok && typed.current === digits) {
      setShake((n) => n + 1)
      setCode('')
    }
  }
  const scanned = (text: string) => {
    const digits = sixDigits(text)
    if (digits) {
      setOther(false)
      setCode(digits)
      return void look(digits)
    }
    // The label of the parcel in their other hand says nothing while a pass is being looked up.
    if (asked.current) return
    check.reset()
    setOther(true)
    setShake((n) => n + 1)
    haptic('warn')
  }
  // Whoever moved the list to reach the lowest keys has to see what came of the code: on a phone on its side it would be above the edge.
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if ((found || check.error || other) && box.current) box.current.parentElement!.scrollTop = 0
  }, [found, check.error, other])
  const wrong = other ? t('This is not a pass. Scan the square beside the six digits, or type them.', 'यह पास नहीं है। छह अंकों के पास वाला चौकोर निशान स्कैन करें, या अंक लिखें।') : check.error
  return (
    <>
    <Sheet open={mode !== null} onClose={close} title={t('Pass code', 'पास कोड')} width={sideways ? 720 : 440}>
      <div ref={box}>
        <AnimatePresence mode="wait" initial={false}>
          {found ? (
            <motion.div key="found" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={spring.lively}>
              <FoundCard found={found} onDone={close} onAgain={reset} onKeep={(v) => { close(); setParcel(v); setWriting(true) }} />
            </motion.div>
          ) : (
            <motion.div key="enter" exit={{ opacity: 0, transition: { duration: 0.08 } }} className="pb-2">
              <CodeDesk>
                <div className="space-y-5">
                  <Segmented label={t('How', 'कैसे')} value={mode ?? 'keys'} onChange={onMode} options={[{ value: 'keys', label: <span className="flex items-center gap-2"><Hash size={18} weight="bold" />{t('Type it', 'लिखें')}</span> }, { value: 'scan', label: <span className="flex items-center gap-2"><QrCode size={18} weight="bold" />{t('Scan it', 'स्कैन')}</span> }]} />
                  {/* Nobody could be asked, so it may well be a good one. */}
                  {check.error && check.wrong?.code !== 'BAD_REQUEST' && !code ? <AgainButton code={last} busy={false} why={check.error} onClick={() => { setCode(last); void look(last) }} /> : <CodeWindows value={code} length={6} shake={shake} wrong={wrong} />}
                </div>
                {mode === 'scan' ? (
                  <Scan seen={seen} onRead={scanned} />
                ) : (
                  <Keypad size="l" value={code} onChange={(v) => { setCode(v); setOther(false); if (check.error) check.reset() }} length={6} onFull={(v) => void look(v)} />
                )}
              </CodeDesk>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Sheet>
    {parcel && <KeepParcel key={parcel.id} open={writing} onClose={() => setWriting(false)} visitId={parcel.id} flat={{ id: parcel.unitId, label: parcel.unit }} courier={parcel.company || parcel.name} onKept={() => dealtWith(parcel.id)} />}
    </>
  )
}

function FoundCard({ found, onDone, onAgain, onKeep }: { found: Found; onDone: () => void; onAgain: () => void; /** The flat wants it kept here, so nobody goes in. */ onKeep: (v: Visit) => void }) {
  const api = useApi()
  const words = useWords()
  const { t, day, time, pick } = words
  const go = useGo()
  const [gate] = useGateName()
  // The page about moving and works says which codes this phone has seen today.
  const [checked, setChecked] = useStored<Record<string, number>>(`codes-${istDay()}`, {})
  const [people, setPeople] = useState(1)
  const [vehicle, setVehicle] = useState('')
  const admit = useAct(api.gate.admitPass.mutationOptions(), {
    touch: ['gate'],
    feel: 'yes',
    // By name: on a slow line the next visitor stands there by then.
    done: (v, _, here) => (v.status === 'inside' ? t(`${visitorName(v)} is checked in for ${v.unit}`, `${v.unit} के लिए ${visitorName(v)} की एंट्री हो गई`) : here ? null : t(`The parcel for ${v.unit} is still to be kept. It is in the list.`, `${v.unit} का पार्सल रखना बाकी है। वह सूची में है।`)),
    about: found.type === 'pass' ? `${visitorName(found.pass)}, ${found.pass.unit}` : undefined,
    onDone: (v) => (v.status === 'inside' ? onDone() : onKeep(v)),
  })
  const bad = found.problem
  const banner = (
    <div className={`-mx-5 mb-5 flex items-center gap-3 px-5 py-4 text-white ${bad ? 'bg-stop' : 'bg-go'}`} role="alert">
      {bad ? <WarningCircle size={34} weight="fill" className="shrink-0" /> : <CheckCircle size={34} weight="fill" className="shrink-0" />}
      <p className="text-xl font-[740] leading-tight">{bad ?? { pass: t('This pass is good', 'पास सही है'), helper: t('This card is good', 'कार्ड सही है'), permit: t('This permit is good', 'परमिट सही है') }[found.type]}</p>
    </div>
  )
  if (found.type === 'pass') {
    const p = found.pass
    const face = passFace[p.kind]
    const from = `${day(p.validFrom)}, ${time(p.validFrom)}`
    const stays = p.kind === 'delivery' && p.dropAt === 'gate'
    return (
      <div className="pb-2">
        {banner}
        <div className="flex items-center gap-4">
          <Tile icon={face.icon} tone={bad ? 'off' : 'enamel'} size={60} />
          <div className="@container min-w-0 flex-1">
            <p className="t-title [overflow-wrap:anywhere]" style={fit(visitorName(p), 1.625)}>{visitorName(p)}</p>
            <p className="t-label text-ink-2">{p.kind === 'guest' ? t(`Guest of ${p.host}`, `${p.host} के मेहमान`) : t(`${pick(passFace[p.kind])} for ${p.host}`, `${p.host} के लिए ${pick(passFace[p.kind])}`)}</p>
          </div>
          <Plate label={p.unit} size="l" />
        </div>
        <Facts className="mt-5" items={[[t('When', 'कब'), p.validFrom.getTime() > now() ? t(`From ${from.replace(/^(Today|Tomorrow)/, (w) => w.toLowerCase())}`, `${from} से`) : passUntil(p.validTo, words)], [t('Vehicle', 'गाड़ी'), p.vehicleNo && fmtVehicle(p.vehicleNo)], [t('Note', 'नोट'), p.note], [t('Deliver to', 'सामान'), p.kind === 'delivery' ? (stays ? t('Keep at the gate', 'गेट पर रखें') : t('Their door', 'दरवाज़े तक')) : null], [t('So far', 'अब तक'), soFar(p, t)]]} />
        {!bad && stays && <Button size="xl" full icon={Package} className="mt-5" busy={admit.busy} onClick={() => void admit.run({ passId: p.id, gate })}>{t('Keep the parcel', 'पार्सल रखें')}</Button>}
        {!bad && !stays && (
          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between"><span className="t-label">{t('How many people', 'कितने लोग')}</span><Stepper value={people} onChange={setPeople} label={t('People', 'लोग')} /></div>
            {!p.vehicleNo && <Field label={t('Vehicle number', 'गाड़ी नंबर')} optional><Input value={vehicle} onChange={(e) => setVehicle(e.target.value)} autoCapitalize="characters" autoComplete="off" /></Field>}
            <Button tone="go" size="xl" full busy={admit.busy} onClick={() => void admit.run({ passId: p.id, people, vehicleNo: vehicle, gate })}>{t('Let in', 'अंदर आने दें')}</Button>
          </div>
        )}
        <Button tone={bad ? 'slab' : 'ghost'} full size="l" className="mt-3" onClick={onAgain}>{t('Try another code', 'दूसरा कोड')}</Button>
      </div>
    )
  }
  if (found.type === 'helper') {
    const h = found.helper
    return (
      <div className="pb-2">
        {banner}
        <div className="flex items-center gap-4">
          <Avatar name={h.name} photoId={h.photoId} size={72} />
          <div className="@container min-w-0 flex-1"><p className="t-title [overflow-wrap:anywhere]" style={fit(h.name, 1.625)}>{h.name}</p><p className="t-label text-ink-2">{pick(helperWords[h.kind])}{!h.verifiedOn && ` · ${t('No police check yet', 'पुलिस जांच बाकी')}`}</p></div>
        </div>
        {!bad && <Button tone="go" size="xl" full icon={Broom} className="mt-6" onClick={() => { onDone(); go(`/guard/helpers?check=${h.id}`) }}>{t('Mark attendance', 'हाज़िरी लगाएं')}</Button>}
        <Button tone={bad ? 'slab' : 'ghost'} full size="l" className="mt-3" onClick={onAgain}>{t('Try another code', 'दूसरा कोड')}</Button>
      </div>
    )
  }
  const m = found.permit
  const until = t(fmtDate(m.toDay), dateHi(fmtDate(m.toDay)))
  return (
    <div className="pb-2">
      {banner}
      <div className="flex items-center gap-4">
        <Tile icon={bad ? CalendarX : Truck} tone={bad ? 'off' : 'enamel'} size={60} />
        <div className="@container min-w-0 flex-1"><p className="t-title [overflow-wrap:anywhere]" style={fit(pick(PERMIT_KINDS[m.kind]), 1.625)}>{pick(PERMIT_KINDS[m.kind])}</p></div>
        <Plate label={m.unit} size="l" />
      </div>
      <Facts className="mt-5" items={[[t('What', 'क्या'), m.detail], [t('Contractor', 'ठेकेदार'), m.contractor], [t('Workers', 'मज़दूर'), m.workers || null], [t('Vehicle', 'गाड़ी'), m.vehicleNo && fmtVehicle(m.vehicleNo)], [t('When', 'कब'), m.fromDay === m.toDay ? day(m.fromDay) : t(`${fmtDate(m.fromDay)} to ${until}`, `${dateHi(fmtDate(m.fromDay))} से ${until} तक`)]]} />
      <Button tone={bad ? 'slab' : 'go'} size="xl" full className="mt-6" onClick={() => { if (!bad) setChecked({ ...checked, [m.id]: now() }); onDone() }}>{bad ? t('Close', 'बंद करें') : t('Checked', 'देख लिया')}</Button>
    </div>
  )
}
