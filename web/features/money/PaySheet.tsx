import { ArrowLeft, Copy, PhoneCall } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { upiLink, type PaymentMethod } from '@shared/billing'
import { rupees, type Paise } from '@shared/money'
import { addDays, istDay } from '@shared/time'
import { useSociety } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useDraft } from '@/lib/draft'
import { useMedia } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { fade, spring } from '@/motion/tokens'
import { Button, buttonClass } from '@/ui/Button'
import { Chips, Choice, Field, Input, MoneyInput } from '@/ui/Form'
import { PhotoPicker } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { Qr } from '@/ui/Qr'
import { Segmented } from '@/ui/Segmented'
import { Sheet } from '@/ui/Sheet'
import { useRound } from './hooks'
import { refusalOf, Refused, type Refusal } from './Refusal'
import { ReferenceInput, referenceProblem } from './Reference'
import { toPayBy, type Part } from './toPay'
import { useDates, whole, type MyBillsData } from './words'

type Way = 'upi' | 'bank' | 'office'
/** What is wanted first, everything, or a sum of their own. */
type Much = 'first' | 'all' | 'other'
export type PayStep = 'pay' | 'tell'

/** What has been typed about a payment already made. It outlives the sheet, so closing it by accident costs nobody twelve digits. */
interface Telling {
  method: PaymentMethod
  reference: string
  on: string
  photo: string[]
}

/**
 * Paying, in two steps that match what people really do: send the money from their own app, then tell the office the reference.
 * Opened again with `start="tell"` by anyone who has paid already. `settle` is the bill they came to pay. `onAway` says they have left for their payment app: a phone short
 * of memory throws this page away meanwhile, and it must come back at the second step.
 */
export function PaySheet({ data, start, settle, onClose, onAway }: { data: MyBillsData; start: PayStep | null; settle: string | null; onClose: () => void; onAway: () => void }) {
  return <PayFlow key={useRound(start !== null)} open={start !== null} data={data} start={start ?? 'pay'} settle={settle} onClose={onClose} onAway={onAway} />
}

function PayFlow({ open, data: d, start, settle, onClose, onAway }: { open: boolean; data: MyBillsData; start: PayStep; settle: string | null; onClose: () => void; onAway: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const [step, setStep] = useState<PayStep>(start)
  const due = d.toPayPaise
  // With two bills open, only the first may be wanted yet, and it is what most people come to pay.
  const parts = toPayBy(d)
  const first = parts.length > 1 ? parts[0]! : null
  // A later bill is only settled together with the ones before it: money goes to the oldest first.
  const later = first && (d.bills.find((b) => b.id === settle)?.dueOn ?? '') > first.dueOn
  const [much, setMuch] = useState<Much>(first && !later ? 'first' : 'all')
  const [other, setOther] = useState<Paise | null>(null)
  const [way, setWay] = useState<Way>(d.upi ? 'upi' : 'bank')
  /** They have gone to their payment app and may be coming back. */
  const [away, setAway] = useState(false)
  const amount = due === 0 || much === 'other' ? (other ?? 0) : much === 'first' && first ? first.paise : due
  /** What they say they paid. It starts as what they were about to pay, and stays put if the bill changes meanwhile. */
  const [paid, setPaid] = useState<Paise | null>(start === 'tell' ? amount || null : null)
  const [said, setSaid, clear] = useDraft<Telling>(`paid ${d.unitId}`, { method: d.upi ? 'upi' : 'bank', reference: '', on: istDay(), photo: [] })
  const [no, setNo] = useState<Refusal | null>(null)
  const claim = useAct(api.billing.claim.mutationOptions({ onMutate: () => setNo(null), onError: (e) => setNo(refusalOf(e, t)) }), {
    touch: ['billing'], feel: 'yes', quiet: true,
    done: t('Sent. We tell you when the office has found it.', 'भेज दिया। ऑफिस को मिलते ही बताएंगे।'),
    onDone: () => {
      clear(said)
      onClose()
    },
  })
  const say = (more: Partial<Telling>) => {
    setNo(null)
    setSaid(more)
  }
  const tell = () => {
    setPaid(amount || due || null)
    if (!said.reference) setSaid({ method: way === 'office' ? 'cheque' : way })
    setStep('tell')
  }

  // Back from the payment app: the next thing they need is the place to give the reference.
  const latest = useRef(tell)
  latest.current = tell
  useEffect(() => {
    if (!away) return
    const back = () => document.visibilityState === 'visible' && latest.current()
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [away])

  // The second step slides in, and starts at its top however far down the first one was.
  const box = useRef<HTMLDivElement>(null)
  const opening = useRef(true)
  useLayoutEffect(() => {
    if (!opening.current && box.current) box.current.parentElement!.scrollTop = 0
    opening.current = false
  }, [step])

  const id = useId()
  const [going, setGoing] = useState(false)
  const ready = Boolean(paid) && !going && !referenceProblem(said.method, said.reference, t)
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={<>{step === 'tell' ? t('I have paid', 'मैंने भुगतान कर दिया') : due > 0 ? t('Pay', 'भुगतान') : t('Pay in advance', 'एडवांस में दें')}<Plate label={d.unit} className="ml-2.5 align-middle" /></>}
      width={480}
      footer={
        step === 'pay' ? (
          <Button tone={away ? 'enamel' : 'line'} size="l" full disabled={!amount} onClick={tell}>{t('I have paid', 'मैंने भुगतान कर दिया')}</Button>
        ) : (
          <div className="grid grid-cols-[auto_1fr] gap-2.5">
            {no && !no.number && <Refused words={no.words} className="col-span-2" />}
            <Button tone="slab" size="l" aria-label={t('Back', 'वापस')} disabled={claim.busy} onClick={() => setStep('pay')}><ArrowLeft size={22} weight="bold" /></Button>
            <Button type="submit" form={id} size="l" full busy={claim.busy} disabled={!ready}>{t('Tell the office', 'ऑफिस को बताएं')}</Button>
          </div>
        )
      }
    >
      <motion.div ref={box} key={step} initial={opening.current ? false : { opacity: 0, x: step === 'tell' ? 36 : -36 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring.calm, opacity: fade }}>
        {step === 'pay' ? (
          <div className="space-y-5 pb-1">
            <HowMuch due={due} first={first} bills={parts.reduce((n, p) => n + p.bills, 0)} much={due > 0 ? much : 'other'} onMuch={setMuch} other={other} onOther={setOther} />
            <Segmented<Way> label={t('How', 'कैसे')} value={way} onChange={setWay} options={[{ value: 'upi', label: 'UPI' }, { value: 'bank', label: t('Bank', 'बैंक') }, { value: 'office', label: t('At the office', 'ऑफिस में') }]} />
            {way === 'upi' ? <ByUpi data={d} amount={amount} onGone={() => { setAway(true); onAway() }} /> : way === 'bank' && d.bank ? <ByBank bank={d.bank} amount={amount} unit={d.unit} /> : <ByHand way={way} unit={d.unit} />}
          </div>
        ) : (
          <form
            id={id}
            className="space-y-5 pb-1"
            onSubmit={(e) => {
              e.preventDefault()
              if (ready && !claim.busy) void claim.run({ unitId: d.unitId, amountPaise: paid!, method: said.method, reference: said.reference, paidOn: said.on, photoId: said.photo[0] })
            }}
          >
            <Tell amount={paid} onAmount={setPaid} said={said} say={say} error={no?.number ? no.words : null} onGoing={setGoing} />
          </form>
        )}
      </motion.div>
    </Sheet>
  )
}

function HowMuch({ due, first, bills, much, onMuch, other, onOther }: { due: Paise; first: Part | null; bills: number; much: Much; onMuch: (v: Much) => void; other: Paise | null; onOther: (v: Paise | null) => void }) {
  const { t } = useWords()
  const { date } = useDates()
  const left = due - (other ?? 0)
  const after = !other ? undefined : left > 0 ? t(`${rupees(left)} will still be left to pay.`, `इसके बाद ${rupees(left)} बाकी रहेंगे।`) : left < 0 ? t(`${rupees(-left)} stays as your advance and pays the next bill by itself.`, `${rupees(-left)} एडवांस में रहेंगे और अगले बिल में अपने आप लग जाएंगे।`) : undefined
  const sum = (paise: Paise) => <span className="text-xl font-[760] t-num">{rupees(paise)}</span>
  return (
    <div className="space-y-3">
      {due > 0 && (
        <Choice<Much>
          label={t('How much', 'कितना')}
          columns={first ? 1 : 2}
          value={much}
          onChange={onMuch}
          options={[
            ...(first ? [{ value: 'first' as const, label: sum(first.paise), sub: first.daysLate > 0 ? t('What is late', 'जिसमें देरी हो चुकी है') : t(`To pay by ${date(first.dueOn)}`, `${date(first.dueOn)} तक`) }] : []),
            { value: 'all', label: sum(due), sub: !first ? t('Everything due', 'पूरा बकाया') : bills === 2 ? t('Both bills', 'दोनों बिल') : t(`All ${bills} bills`, `सभी ${bills} बिल`) },
            { value: 'other', label: t('Another amount', 'दूसरी रकम'), sub: t('Part of it, or more', 'थोड़ा कम या ज़्यादा') },
          ]}
        />
      )}
      {much === 'other' && (
        <Field label={t('Amount', 'रकम')} hint={due > 0 ? after : t('It stays with the society and pays your next bills by itself.', 'यह सोसाइटी के पास रहेगा और अगले बिलों में अपने आप लग जाएगा।')}>
          <MoneyInput value={other} onChange={onOther} autoFocus />
        </Field>
      )}
    </div>
  )
}

/** The server builds the link with the flat and bill number in its note; a different amount changes nothing else in it. */
function linkFor(d: MyBillsData, amount: Paise): string | null {
  if (!d.upi || amount <= 0) return null
  return d.upi.link ? d.upi.link.replace(/([?&]am=)[\d.]+/, `$1${(amount / 100).toFixed(2)}`) : upiLink(d.upi, amount, d.unit, d.unit)
}

function ByUpi({ data: d, amount, onGone }: { data: MyBillsData; amount: Paise; onGone: () => void }) {
  const { t } = useWords()
  const society = useSociety()
  // A computer has no payment app to open, so there the code is the way in.
  const phone = useMedia('(pointer: coarse)')
  const link = linkFor(d, amount)
  // No browser says whether an app was there to open. If this page is still in front a moment later, nothing did.
  const [stuck, setStuck] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const leave = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setStuck(document.visibilityState === 'visible' && document.hasFocus()), 1800)
    onGone()
  }
  if (!d.upi) return <Missing>{t('The society has not added its UPI ID yet.', 'सोसाइटी ने अभी अपनी UPI ID नहीं जोड़ी है।')}</Missing>
  if (!link) return <p className="rounded-control bg-slab px-4 py-5 text-center text-ink-2">{t('Enter the amount first.', 'पहले रकम लिखें।')}</p>
  return (
    <div className="space-y-4">
      {phone && (
        <a href={link} onClick={leave} className={buttonClass('enamel', 'xl', true)}>
          <span className="pt-[0.1em]">{t('Open my UPI app', 'मेरा UPI ऐप खोलें')}<span className="mt-1 block text-[0.875rem] font-[520] text-white/85">{t(`${rupees(amount)} is filled in for you`, `${rupees(amount)} पहले से भरा होगा`)}</span></span>
        </a>
      )}
      {phone && stuck && <p role="status" className="rounded-control bg-bay-soft px-4 py-3 t-label text-bay-text">{t('Did no app open? Copy the UPI ID below and pay to it from your app.', 'कोई ऐप नहीं खुला? नीचे की UPI ID कॉपी करें और अपने ऐप से उस पर भुगतान करें।')}</p>}
      <div className="flex items-center gap-4">
        <Qr text={link} size={phone ? 104 : 168} label={t(`UPI code for ${rupees(amount)}`, `${rupees(amount)} का UPI कोड`)} />
        <div className="min-w-0 flex-1">
          <p className="font-[640] leading-snug">{phone ? t('Or scan from another phone', 'या दूसरे फ़ोन से स्कैन करें') : t('Scan with any UPI app', 'किसी भी UPI ऐप से स्कैन करें')}</p>
          {!phone && <p className="mt-1 t-label text-ink-2">{t(`${rupees(amount)} and your flat number are filled in.`, `${rupees(amount)} और फ्लैट नंबर पहले से भरे होंगे।`)}</p>}
          <p className="mt-2 t-small text-ink-3">{d.upi.payee || society.name}</p>
          <CopyLine text={d.upi.upiId} />
        </div>
      </div>
    </div>
  )
}

function useCopy(text: string) {
  const { t } = useWords()
  return async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast(t('Copied', 'कॉपी हो गया'), { tone: 'good' })
    } catch {
      toast(t('Press and hold it to copy.', 'कॉपी करने के लिए दबाकर रखें।'))
    }
  }
}

/** Something to be typed elsewhere, with a button that copies it. A UPI ID too long for the line breaks at its @. */
function CopyLine({ text }: { text: string }) {
  const { t } = useWords()
  const copy = useCopy(text)
  return (
    <button type="button" onClick={() => void copy()} className="-ml-2 flex min-h-11 max-w-full items-center gap-2 rounded-xl px-2 text-left font-[640] hover:bg-slab active:bg-slab" aria-label={t(`Copy ${text}`, `${text} कॉपी करें`)}>
      <span className="min-w-0 select-all [overflow-wrap:anywhere]">{text.split('@').map((part, i) => (i ? <Fragment key={i}><wbr />@{part}</Fragment> : part))}</span>
      <Copy size={18} weight="bold" className="shrink-0 text-enamel-text" aria-hidden />
    </button>
  )
}

/** What a bank asks for when somebody new is to be paid, each to be copied by itself. */
function ByBank({ bank, amount, unit }: { bank: NonNullable<MyBillsData['bank']>; amount: Paise; unit: string }) {
  const { t } = useWords()
  const lines = [
    [t('Name', 'नाम'), bank.payee],
    [t('Account number', 'अकाउंट नंबर'), bank.account],
    ['IFSC', bank.ifsc],
    [t('Write in the remarks', 'रिमार्क में लिखें'), unit],
  ] as const
  return (
    <div className="rounded-card bg-slab/70 px-4 pb-2 pt-3">
      <p className="t-label text-ink-2">{t('A transfer from your bank, by NEFT, IMPS or RTGS', 'आपके बैंक से ट्रांसफ़र, NEFT, IMPS या RTGS से')}{amount > 0 && `: ${rupees(amount)}`}</p>
      <div className="mt-1 ruled">{lines.map(([label, value]) => <CopyRow key={label} label={label} value={value} />)}</div>
    </div>
  )
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const { t } = useWords()
  const copy = useCopy(value)
  return (
    <button type="button" onClick={() => void copy()} aria-label={t(`Copy ${label}: ${value}`, `${label} कॉपी करें: ${value}`)} className="flex min-h-12 w-full items-center gap-3 py-2 text-left active:opacity-60">
      <span className="shrink-0 t-label text-ink-2">{label}</span>
      <span className="min-w-0 flex-1 select-all text-right font-[660] [overflow-wrap:anywhere] t-num">{value}</span>
      <Copy size={18} weight="bold" className="shrink-0 text-enamel-text" aria-hidden />
    </button>
  )
}

function ByHand({ way, unit }: { way: Exclude<Way, 'upi'>; unit: string }) {
  const { t } = useWords()
  const { helpdesk } = useSociety()
  return way === 'bank' ? (
    <Missing>
      {t(`Ask the office for the society's account number. Write ${whole(unit)} in the remarks, so they can find your payment.`, `सोसाइटी का अकाउंट नंबर ऑफिस से लें। रिमार्क में ${whole(unit)} लिखें, ताकि भुगतान आसानी से मिल जाए।`)}
    </Missing>
  ) : (
    <Missing>
      {t(`Cash or cheque at the society office${helpdesk.hours ? `, ${helpdesk.hours}` : ''}. You get the receipt in your hand, and here at the same moment.`, `सोसाइटी ऑफिस में नकद या चेक${helpdesk.hours ? `, ${helpdesk.hours.replace(' to ', ' से ')}` : ''}। रसीद हाथ में मिलेगी और उसी समय यहां भी।`)}
      <span className="mt-2 block">{t('Left a cheque in the box? Tell us its number with the button below.', 'चेक बॉक्स में डाला है? नीचे के बटन से उसका नंबर बताएं।')}</span>
    </Missing>
  )
}
/** Words that say where to go instead, with the office one tap away. */
function Missing({ children }: { children: ReactNode }) {
  const { t } = useWords()
  const { helpdesk } = useSociety()
  return (
    <div className="rounded-card bg-slab/70 p-4">
      <p className="leading-snug">{children}</p>
      {helpdesk.phone && (
        <a href={`tel:+91${helpdesk.phone}`} className={`mt-3.5 ${buttonClass('line', 'm', true)}`}>
          <PhoneCall size={20} weight="bold" aria-hidden />
          <span className="pt-[0.1em]">{t('Call the office', 'ऑफिस को फ़ोन करें')}</span>
        </a>
      )}
    </div>
  )
}

/** The reference and the day. It is checked while it is typed, and the server's own words show under the field if it says no. */
function Tell({ amount, onAmount, said, say, error, onGoing }: { amount: Paise | null; onAmount: (v: Paise | null) => void; said: Telling; say: (more: Partial<Telling>) => void; error: string | null; onGoing: (busy: boolean) => void }) {
  const { t } = useWords()
  const { date } = useDates()
  const today = istDay()
  const yesterday = addDays(today, -1)
  const [edit, setEdit] = useState(!amount)
  const [pick, setPick] = useState(said.on !== today && said.on !== yesterday)
  return (
    <>
      {edit ? (
        <Field label={t('How much did you pay?', 'कितना भुगतान किया?')}><MoneyInput value={amount} onChange={onAmount} autoFocus /></Field>
      ) : (
        <div className="flex items-center justify-between gap-4 rounded-card bg-slab/70 py-3 pl-4 pr-2.5">
          <span className="text-2xl t-figure t-num">{rupees(amount ?? 0)}</span>
          <Button tone="ghost" size="s" onClick={() => setEdit(true)}>{t('Change', 'बदलें')}</Button>
        </div>
      )}
      <Chips<PaymentMethod> label={t('How did you pay?', 'कैसे भुगतान किया?')} value={said.method} onChange={(method) => say({ method })} options={[{ value: 'upi', label: 'UPI' }, { value: 'bank', label: t('Bank transfer', 'बैंक ट्रांसफ़र') }, { value: 'cheque', label: t('Cheque', 'चेक') }]} />
      <ReferenceInput method={said.method} value={said.reference} onChange={(reference) => say({ reference })} error={error} autoFocus={!edit} />
      <Field label={t('When', 'कब')}>
        <Chips<string>
          label={t('When', 'कब')}
          value={pick ? 'pick' : said.on}
          onChange={(v) => { setPick(v === 'pick'); if (v !== 'pick') say({ on: v }) }}
          options={[{ value: today, label: t('Today', 'आज') }, { value: yesterday, label: t('Yesterday', 'कल') }, { value: 'pick', label: pick ? date(said.on) : t('Another day', 'दूसरा दिन') }]}
        />
      </Field>
      {pick && <Field label={t('The day you paid', 'भुगतान का दिन')}><Input type="date" value={said.on} max={today} min={addDays(today, -365)} onChange={(e) => e.target.value && say({ on: e.target.value })} /></Field>}
      <PhotoPicker ids={said.photo} onChange={(photo) => say({ photo })} onBusy={onGoing} kind="payment" max={1} prompt={said.method === 'cheque' ? t('Add a photo of the cheque, if you have one', 'चेक की फ़ोटो हो तो जोड़ें') : t('Add a screenshot, if you have one', 'स्क्रीनशॉट हो तो जोड़ें')} />
    </>
  )
}
