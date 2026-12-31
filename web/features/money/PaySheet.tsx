import { ArrowLeft, Copy, PhoneCall } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { upiLink, type PaymentMethod } from '@shared/billing'
import { rupees, type Paise } from '@shared/money'
import { addDays, istDay } from '@shared/time'
import { useSociety } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useMedia } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Button, buttonClass } from '@/ui/Button'
import { Chips, Choice, Field, Input, MoneyInput } from '@/ui/Form'
import { PhotoPicker } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { Qr } from '@/ui/Qr'
import { Segmented } from '@/ui/Segmented'
import { Sheet } from '@/ui/Sheet'
import { useRound } from './hooks'
import { ReferenceInput, referenceProblem } from './Reference'
import { useDates, type MyBillsData } from './words'

type Way = 'upi' | 'bank' | 'office'
export type PayStep = 'pay' | 'tell'

/**
 * Paying, in two steps that match what people really do: send the money from their own app, then tell the office the reference.
 * Opened again with `start="tell"` by anyone who has paid already.
 */
export function PaySheet({ data, start, onClose }: { data: MyBillsData; start: PayStep | null; onClose: () => void }) {
  return <PayFlow key={useRound(start !== null)} open={start !== null} data={data} start={start ?? 'pay'} onClose={onClose} />
}

function PayFlow({ open, data: d, start, onClose }: { open: boolean; data: MyBillsData; start: PayStep; onClose: () => void }) {
  const { t } = useWords()
  const [step, setStep] = useState<PayStep>(start)
  const due = d.toPayPaise
  const [all, setAll] = useState(due > 0)
  const [other, setOther] = useState<Paise | null>(null)
  const [way, setWay] = useState<Way>(d.upi ? 'upi' : 'bank')
  /** They have gone to their payment app and may be coming back. */
  const [away, setAway] = useState(false)
  const amount = all ? due : (other ?? 0)

  // Back from the payment app: the next thing they need is the place to give the reference.
  useEffect(() => {
    if (!away) return
    const back = () => document.visibilityState === 'visible' && setStep('tell')
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [away])

  const slide = { initial: { opacity: 0, x: step === 'tell' ? 36 : -36 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, transition: { duration: 0.09 } }, transition: spring.calm }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={<span className="flex items-center gap-2.5">{step === 'pay' ? (due > 0 ? t('Pay', 'भुगतान') : t('Pay in advance', 'एडवांस में दें')) : t('I have paid', 'मैंने भुगतान कर दिया')}<Plate label={d.unit} /></span>}
      width={480}
      footer={step === 'pay' ? <Button tone={away ? 'enamel' : 'line'} size="l" full disabled={!amount} onClick={() => setStep('tell')}>{t('I have paid', 'मैंने भुगतान कर दिया')}</Button> : undefined}
    >
      <AnimatePresence mode="wait" initial={false}>
        {step === 'pay' ? (
          <motion.div key="pay" {...slide} className="space-y-5 pb-1">
            <HowMuch due={due} all={all} onAll={setAll} other={other} onOther={setOther} />
            <Segmented<Way> label={t('How', 'कैसे')} value={way} onChange={setWay} options={[{ value: 'upi', label: 'UPI' }, { value: 'bank', label: t('Bank', 'बैंक') }, { value: 'office', label: t('At the office', 'ऑफ़िस में') }]} />
            {way === 'upi' ? <ByUpi data={d} amount={amount} onGone={() => setAway(true)} /> : <ByHand way={way} unit={d.unit} />}
          </motion.div>
        ) : (
          <motion.div key="tell" {...slide}>
            <Tell data={d} amount={amount || due} method={way === 'office' ? 'cheque' : way} onBack={() => setStep('pay')} onSent={onClose} />
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  )
}

function HowMuch({ due, all, onAll, other, onOther }: { due: Paise; all: boolean; onAll: (v: boolean) => void; other: Paise | null; onOther: (v: Paise | null) => void }) {
  const { t } = useWords()
  const left = due - (other ?? 0)
  const after = !other ? undefined : left > 0 ? t(`${rupees(left)} will still be left to pay.`, `इसके बाद ${rupees(left)} बाकी रहेंगे।`) : left < 0 ? t(`${rupees(-left)} stays as your advance and pays the next bill by itself.`, `${rupees(-left)} एडवांस में रहेंगे और अगले बिल में अपने आप लग जाएंगे।`) : undefined
  return (
    <div className="space-y-3">
      {due > 0 && (
        <Choice
          label={t('How much', 'कितना')}
          value={all ? 'all' : 'other'}
          onChange={(v) => onAll(v === 'all')}
          options={[
            { value: 'all', label: <span className="text-xl font-[760] t-num">{rupees(due)}</span>, sub: t('Everything due', 'पूरा बकाया') },
            { value: 'other', label: t('Another amount', 'दूसरी रकम'), sub: t('Part of it, or more', 'थोड़ा कम या ज़्यादा') },
          ]}
        />
      )}
      {!all && (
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
  if (!d.upi) return <Missing>{t('The society has not added its UPI ID yet.', 'सोसाइटी ने अभी अपनी UPI ID नहीं जोड़ी है।')}</Missing>
  if (!link) return <p className="rounded-control bg-slab px-4 py-5 text-center text-ink-2">{t('Enter the amount first.', 'पहले रकम लिखें।')}</p>
  return (
    <div className="space-y-4">
      {phone && (
        <a href={link} onClick={onGone} className={buttonClass('enamel', 'xl', true)}>
          <span className="pt-[0.1em]">{t('Open my UPI app', 'मेरा UPI ऐप खोलें')}<span className="mt-1 block text-[0.875rem] font-[520] text-white/85">{t(`${rupees(amount)} is filled in for you`, `${rupees(amount)} पहले से भरा होगा`)}</span></span>
        </a>
      )}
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

/** Something to be typed elsewhere, with a button that copies it. */
function CopyLine({ text }: { text: string }) {
  const { t } = useWords()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast(t('Copied', 'कॉपी हो गया'), { tone: 'good' })
    } catch {
      toast(t('Press and hold it to copy.', 'कॉपी करने के लिए दबाकर रखें।'))
    }
  }
  return (
    <button type="button" onClick={() => void copy()} className="-ml-2 flex min-h-11 max-w-full items-center gap-2 rounded-xl px-2 text-left font-[640] hover:bg-slab active:bg-slab" aria-label={t(`Copy ${text}`, `${text} कॉपी करें`)}>
      <span className="min-w-0 select-all break-all">{text}</span>
      <Copy size={18} weight="bold" className="shrink-0 text-enamel-text" aria-hidden />
    </button>
  )
}

function ByHand({ way, unit }: { way: Exclude<Way, 'upi'>; unit: string }) {
  const { t } = useWords()
  const { helpdesk } = useSociety()
  return way === 'bank' ? (
    <Missing>
      {t(`Ask the office for the society's account number. Write ${unit} in the remarks, so they can find your payment.`, `सोसाइटी का अकाउंट नंबर ऑफ़िस से लें। रिमार्क में ${unit} लिखें, ताकि भुगतान आसानी से मिल जाए।`)}
    </Missing>
  ) : (
    <Missing>
      {t(`Cash or cheque at the society office${helpdesk.hours ? `, ${helpdesk.hours}` : ''}. You get the receipt in your hand, and here at the same moment.`, `सोसाइटी ऑफ़िस में नकद या चेक${helpdesk.hours ? `, ${helpdesk.hours}` : ''}. रसीद हाथ में मिलेगी और उसी समय यहां भी।`)}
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
          <span className="pt-[0.1em]">{t('Call the office', 'ऑफ़िस को फ़ोन करें')}</span>
        </a>
      )}
    </div>
  )
}

/** The reference and the day. It is checked while it is typed, and the server's own words show under the field if it says no. */
function Tell({ data: d, amount: start, method: first, onBack, onSent }: { data: MyBillsData; amount: Paise; method: PaymentMethod; onBack: () => void; onSent: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const { date } = useDates()
  const today = istDay()
  const [method, setMethod] = useState<PaymentMethod>(first)
  const [amount, setAmount] = useState<Paise | null>(start || null)
  const [edit, setEdit] = useState(!start)
  const [reference, setReference] = useState('')
  const [on, setOn] = useState<string>(today)
  const [pick, setPick] = useState(false)
  const [photo, setPhoto] = useState<string[]>([])
  const claim = useAct(api.billing.claim.mutationOptions(), { touch: ['billing'], feel: 'yes', quiet: true, done: t('Sent. We tell you when the office has found it.', 'भेज दिया। ऑफ़िस को मिलते ही बताएंगे।'), onDone: onSent })
  const ready = Boolean(amount) && !referenceProblem(method, reference, t)
  return (
    <form
      className="space-y-5 pb-1"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready && !claim.busy) void claim.run({ unitId: d.unitId, amountPaise: amount!, method, reference, paidOn: on, photoId: photo[0] })
      }}
    >
      {edit ? (
        <Field label={t('How much did you pay?', 'कितना भुगतान किया?')}><MoneyInput value={amount} onChange={setAmount} autoFocus /></Field>
      ) : (
        <div className="flex items-center justify-between gap-4 rounded-card bg-slab/70 py-3 pl-4 pr-2.5">
          <span className="text-2xl t-figure t-num">{rupees(amount!)}</span>
          <Button tone="ghost" size="s" onClick={() => setEdit(true)}>{t('Change', 'बदलें')}</Button>
        </div>
      )}
      <Chips<PaymentMethod> label={t('How did you pay?', 'कैसे भुगतान किया?')} value={method} onChange={(m) => { setMethod(m); claim.reset() }} options={[{ value: 'upi', label: 'UPI' }, { value: 'bank', label: t('Bank transfer', 'बैंक ट्रांसफ़र') }, { value: 'cheque', label: t('Cheque', 'चेक') }]} />
      <ReferenceInput method={method} value={reference} onChange={(v) => { setReference(v); if (claim.error) claim.reset() }} error={claim.error} autoFocus={!edit} />
      <Field label={t('When', 'कब')}>
        <Chips<string>
          label={t('When', 'कब')}
          value={pick ? 'pick' : on}
          onChange={(v) => { setPick(v === 'pick'); if (v !== 'pick') setOn(v) }}
          options={[{ value: today, label: t('Today', 'आज') }, { value: addDays(today, -1), label: t('Yesterday', 'कल') }, { value: 'pick', label: pick ? date(on) : t('Another day', 'दूसरा दिन') }]}
        />
      </Field>
      {pick && <Field label={t('The day you paid', 'भुगतान का दिन')}><Input type="date" value={on} max={today} min={addDays(today, -365)} onChange={(e) => e.target.value && setOn(e.target.value)} /></Field>}
      <PhotoPicker ids={photo} onChange={setPhoto} kind="payment" max={1} prompt={t('Add a screenshot, if you have one', 'स्क्रीनशॉट हो तो जोड़ें')} />
      <div className="sticky bottom-0 -mx-5 grid grid-cols-[auto_1fr] gap-2.5 bg-paper px-5 pb-1 pt-2">
        <Button tone="slab" size="l" aria-label={t('Back', 'वापस')} onClick={onBack}><ArrowLeft size={22} weight="bold" /></Button>
        <Button type="submit" size="l" full busy={claim.busy} disabled={!ready}>{t('Tell the office', 'ऑफ़िस को बताएं')}</Button>
      </div>
    </form>
  )
}
