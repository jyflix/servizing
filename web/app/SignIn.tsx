import { ArrowRight, Buildings, House, Key, LockKey, MagnifyingGlass, Phone, Siren, UserCircle, UserPlus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { brand } from '@shared/brand'
import type { TreeId } from '@shared/catalog'
import { fmtPhone } from '@shared/format'
import { Wordmark } from '@/art/Logo'
import { SocietyPortrait } from '@/art/Skyline'
import { useMissed } from '@/features/care/calling'
import { KeptNumbers } from '@/features/care/NotSent'
import { useAct, useApi, type Out } from '@/lib/api'
import { now as clock } from '@/lib/clock'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useNow, useSettled, useStored } from '@/lib/hooks'
import { tapLang, useWords, type Lang } from '@/lib/i18n'
import { session } from '@/lib/session'
import { spring } from '@/motion/tokens'
import { Button, ButtonLink } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Choice, Field, Input, PhoneInput, SearchInput, useFields } from '@/ui/Form'
import { CodeInput } from '@/ui/Keypad'
import { Tick } from '@/ui/Moments'
import { Row, Rows } from '@/ui/Surface'
import { AccountSheet } from './Account'
import { LeaveAnyway, useSignOut } from './SignOut'

/** After any kind of sign-in: keep the session and load the app afresh in the right role. */
export function enter(token: string) {
  session.keep(token)
  window.location.assign('/')
}

const LANGS: { lang: Lang; name: string }[] = [
  { lang: 'en', name: 'English' },
  { lang: 'hi', name: 'हिन्दी' },
]
/** Each language by its own name, so that it can be found by somebody who reads no other. */
function LangSwitch({ className }: { className?: string }) {
  const { lang, t } = useWords()
  return (
    <div role="group" aria-label={t('Language', 'भाषा')} className={cx('scheme-light flex rounded-2xl bg-white/90 p-1 shadow-[0_2px_10px_rgb(0_0_0/0.18)]', className)}>
      {LANGS.map((l) => (
        <button key={l.lang} type="button" lang={l.lang} aria-pressed={l.lang === lang} onClick={() => { haptic('tap'); tapLang(l.lang) }} className={cx('min-h-11 rounded-xl px-4 pt-[0.1em] font-[640] transition-colors duration-150', l.lang === lang ? 'bg-enamel text-white' : 'text-ink-2 hover:text-ink')}>
          {l.name}
        </button>
      ))}
    </div>
  )
}

/** The picture on one side, one question at a time on the other. */
export function Door({ children, tree = 'gulmohar', towers = [9, 12, 11, 8], note }: { children: ReactNode; tree?: TreeId; towers?: number[]; note?: ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1.1fr)_minmax(26rem,1fr)] lg:grid-rows-1">
      <div className="relative h-[34dvh] min-h-56 overflow-hidden lg:h-auto">
        <SocietyPortrait className="absolute inset-0 size-full" tree={tree} seed="door" sun={[0.1, 0.5]} towers={towers.map((floors, i) => ({ name: 'ABCDEF'[i]!, floors, perFloor: 4 }))} />
        <LangSwitch className="absolute right-4 top-[calc(1rem+var(--safe-top))] lg:left-6 lg:right-auto lg:top-6" />
      </div>
      <div className="relative z-10 -mt-7 flex flex-col rounded-t-sheet bg-paper px-6 pb-[calc(1.5rem+var(--safe-bottom))] pt-8 lg:mt-0 lg:justify-center lg:rounded-none lg:px-14">
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col lg:flex-none">
          <Wordmark size={26} animated />
          <div className="mt-8">{children}</div>
          {note && <div className="mt-auto pt-10 t-small text-ink-3">{note}</div>}
        </div>
      </div>
    </div>
  )
}

export function Login() {
  const api = useApi()
  const { t } = useWords()
  const [last, setLast] = useStored<string>('last-phone', '')
  const [phone, setPhone] = useState(last)
  // Kept on the device, so leaving to read the SMS does not start this over.
  const [sent, setSent] = useStored<{ phone: string; at: number } | null>('code-sent', null)
  const waiting = sent && clock() - sent.at < 10 * 60_000 ? sent : null
  const [step, setStep] = useState<'phone' | 'code' | 'pin'>(waiting ? 'code' : 'phone')
  const [code, setCode] = useState('')
  const [shown, setShown] = useState<string | null>(null)
  const [shake, setShake] = useState(0)
  const second = useNow(1000)
  // Without a text service people sign in with a PIN, so that is the first button and not the second.
  const byCode = useQuery(api.auth.status.queryOptions(undefined, { staleTime: 60_000 })).data?.canSendCodes ?? true
  const askPin = () => {
    setCode('')
    setStep('pin')
  }
  // Whoever waits for a code that is long on its way may be typing their PIN by then.
  const now = useRef(step)
  now.current = step
  const askedOn = useRef(step)
  const ask = useAct(api.auth.requestCode.mutationOptions(), {
    quiet: true,
    always: (r, { phone: to }) => {
      setLast(to)
      setSent({ phone: to, at: clock() })
      setShown(r.shown)
    },
    onDone: () => {
      if (now.current !== askedOn.current) return
      setCode('')
      setStep('code')
    },
  })
  const sendCode = (to: string) => {
    askedOn.current = step
    void ask.run({ phone: to })
  }
  const verify = useAct(api.auth.verifyCode.mutationOptions(), { quiet: true, always: (r) => { setSent(null); enter(r.token) } })
  const pin = useAct(api.auth.pinLogin.mutationOptions(), { quiet: true, always: (r, { phone: of }) => { setLast(of); enter(r.token) } })
  const target = step === 'code' && waiting ? waiting.phone : phone
  const digits = phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '')
  // Whoever has been signed out from elsewhere may be opening the app because they need help, and there is no button for that here.
  const urgent = useMissed() !== null
  const again = waiting ? Math.min(30, Math.max(0, 30 - Math.floor((second - waiting.at) / 1000))) : 0
  const bad = (typed: string) => {
    setShake((n) => n + 1)
    setCode((is) => (is === typed ? '' : is))
  }
  // It stands below the button that was tapped. Without it people wait for a code that nobody has sent.
  const notSent = ask.error && <p role="alert" className="mt-4 text-center t-label text-stop-text">{ask.error}</p>

  return (
    <Door note={byCode ? t('New here? Sign in with your mobile number and ask to join your flat, or use the joining link from your society office.', 'पहली बार आए हैं? अपने मोबाइल नंबर से साइन इन करके अपना फ्लैट जोड़ें, या सोसाइटी ऑफिस से मिला लिंक खोलें।') : t('New here, or forgot your PIN? Ask your society office for a joining link.', 'पहली बार आए हैं, या PIN भूल गए? सोसाइटी ऑफिस से जुड़ने का लिंक मांगें।')}>
      {urgent && <KeptNumbers className="mb-9" />}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16, transition: { duration: 0.1 } }} transition={spring.calm}>
          {step === 'phone' && (
            <form onSubmit={(e) => { e.preventDefault(); if (byCode) sendCode(phone); else askPin() }}>
              <h1 className="t-display">{t('Come on in', 'अंदर आइए')}</h1>
              <p className="mt-2 text-ink-2">{t(brand.tagline, brand.taglineHi)}</p>
              <Field label={t('Mobile number', 'मोबाइल नंबर')} error={ask.error} className="mt-7">
                <PhoneInput value={phone} onChange={(e) => { setPhone(e.target.value); ask.reset() }} autoFocus={!last} />
              </Field>
              <Button type="submit" size="l" full busy={ask.busy} disabled={digits.length !== 10} after={ArrowRight} className="mt-4">
                {byCode ? t('Send me a code', 'मुझे कोड भेजें') : t('Enter my PIN', 'अपना PIN डालें')}
              </Button>
              {byCode && (
                <Button tone="ghost" full icon={LockKey} className="mt-2" disabled={digits.length !== 10} onClick={askPin}>
                  {t('Use my PIN instead', 'PIN से साइन इन करें')}
                </Button>
              )}
            </form>
          )}
          {step === 'code' && (
            <div>
              <h1 className="t-display">{t('Check your messages', 'अपने मैसेज देखें')}</h1>
              <p className="mb-7 mt-2 text-ink-2">
                {t('Six digits, sent to', 'छह अंकों का कोड भेजा है:')} <span className="font-[650] text-ink t-num">+91 {fmtPhone(target)}</span>
              </p>
              <CodeInput label={t('Code', 'कोड')} length={6} value={code} onChange={(v) => { setCode(v); verify.reset() }} autoFocus shake={shake} error={verify.error} onFull={(v) => void verify.run({ phone: target, code: v }).then((ok) => ok || bad(v))} />
              {shown && (
                <button type="button" onClick={() => { setCode(shown); void verify.run({ phone: target, code: shown }) }} className="mx-auto mt-5 block rounded-xl bg-bay-soft px-4 py-2.5 text-bay-text t-label">
                  {t('No SMS service yet. Your code is', 'अभी SMS सेवा नहीं है। आपका कोड:')} <span className="font-[750] t-num">{shown}</span>. {t('Tap to use it.', 'लगाने के लिए दबाएं।')}
                </button>
              )}
              <div className="mt-7 grid grid-cols-2 gap-2.5">
                <Button tone="slab" onClick={() => { setSent(null); ask.reset(); setStep('phone') }}>{t('Change number', 'नंबर बदलें')}</Button>
                <Button tone="slab" busy={ask.busy} disabled={again > 0} onClick={() => { setPhone(target); sendCode(target) }}>
                  {again > 0 ? t(`Send again in ${again}`, `फिर भेजें (${again})`) : t('Send again', 'फिर भेजें')}
                </Button>
              </div>
              {notSent}
            </div>
          )}
          {step === 'pin' && (
            <div>
              <h1 className="t-display">{t('Your PIN', 'आपका PIN')}</h1>
              <p className="mb-7 mt-2 text-ink-2">
                {t('For', 'नंबर')} <span className="font-[650] text-ink t-num">+91 {fmtPhone(digits)}</span>
              </p>
              <CodeInput label={t('Four digits', 'चार अंक')} length={4} value={code} onChange={(v) => { setCode(v); pin.reset() }} autoFocus shake={shake} error={pin.error} onFull={(v) => void pin.run({ phone, pin: v }).then((ok) => ok || bad(v))} />
              <div className="mt-7 grid grid-cols-2 gap-2.5">
                <Button tone="slab" onClick={() => { ask.reset(); setStep('phone') }}>{t('Go back', 'वापस')}</Button>
                {byCode && <Button tone="slab" busy={ask.busy} onClick={() => sendCode(phone)}>{t('Send a code', 'कोड भेजें')}</Button>}
              </div>
              {notSent}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      {!urgent && <KeptNumbers className="mt-10" />}
    </Door>
  )
}

/** `/join/<token>`: the link the office shares over WhatsApp. */
export function JoinLink() {
  const { token = '' } = useParams()
  const api = useApi()
  const { t } = useWords()
  const invite = useQuery(api.auth.invite.queryOptions({ token }, { retry: 0 }))
  const [sent, setSent] = useState<{ to: string; shown: string | null } | null>(null)
  const [code, setCode] = useState('')
  const [shake, setShake] = useState(0)
  const accept = useAct(api.auth.acceptInvite.mutationOptions(), {
    quiet: true,
    always: (r) => {
      if (r.token) enter(r.token)
      else setSent({ to: r.sentTo!, shown: r.shown })
    },
  })
  const prove = (value: string) =>
    void accept.run({ token, code: value }).then((ok) => {
      if (ok) return
      setShake((n) => n + 1)
      setCode('')
    })
  const navigate = useNavigate()
  return (
    <Door>
      <Await query={invite}>
        {(i) =>
          sent ? (
            <div>
              <h1 className="t-display">{t('Check your messages', 'अपने मैसेज देखें')}</h1>
              <p className="mb-7 mt-2 text-ink-2">
                {t('To make sure it is you, we sent six digits to', 'यह आप ही हैं, यह पक्का करने के लिए छह अंकों का कोड भेजा है:')} <span className="font-[650] text-ink t-num">+91 {sent.to}</span>
              </p>
              <CodeInput label={t('Code', 'कोड')} length={6} value={code} onChange={(v) => { setCode(v); accept.reset() }} autoFocus shake={shake} error={accept.error} onFull={prove} />
              {sent.shown && <p className="mt-5 text-center t-label text-bay-text">{t(`No SMS service yet. Your code is ${sent.shown}.`, `अभी SMS सेवा नहीं है। आपका कोड: ${sent.shown}`)}</p>}
              <Button tone="ghost" full className="mt-6" busy={accept.busy} onClick={() => { setCode(''); void accept.run({ token }) }}>
                {t('Send another code', 'दूसरा कोड भेजें')}
              </Button>
            </div>
          ) : i.state === 'open' ? (
            <div>
              <p className="t-label text-ink-2">{i.city}</p>
              <h1 className="mt-1 t-display">{i.society}</h1>
              <p className="mt-3 text-lg text-ink-2">
                {t('Hello', 'नमस्ते')} <span className="font-[700] text-ink">{i.name}</span>. {t('You are being added as', 'आपको इस काम के लिए जोड़ा जा रहा है:')} <span className="font-[700] text-ink">{t(i.role.toLowerCase(), i.roleHi)}</span>.
              </p>
              <Button size="l" full busy={accept.busy} after={ArrowRight} className="mt-7" onClick={() => void accept.run({ token })}>
                {t('Yes, that is me', 'हां, यह मैं हूं')}
              </Button>
              {accept.error && <p role="alert" className="mt-3 text-center t-label text-stop-text">{accept.error}</p>}
              <p className="mt-3 text-center t-small text-ink-3">{t('Not you? Close this page. The link works once, for one person.', 'आप नहीं हैं? यह पेज बंद कर दें। लिंक एक बार, एक ही व्यक्ति के लिए चलता है।')}</p>
            </div>
          ) : (
            <Empty icon={Key} title={i.state === 'used' ? t('This link has been used', 'यह लिंक इस्तेमाल हो चुका है') : t('This link has expired', 'यह लिंक पुराना हो गया है')} action={<Button onClick={() => void navigate('/login')}>{t('Sign in with my number', 'अपने नंबर से साइन इन करें')}</Button>}>
              {t('If you have joined before, sign in with your mobile number. Otherwise ask the office for a new link.', 'पहले जुड़ चुके हैं तो अपने मोबाइल नंबर से साइन इन करें। नहीं तो ऑफिस से नया लिंक मांगें।')}
            </Empty>
          )
        }
      </Await>
    </Door>
  )
}

/** First start of a new installation. */
export function Setup() {
  const api = useApi()
  const { t } = useWords()
  const f = useFields({ setupKey: '', orgName: '', name: '', phone: '', pin: '' })
  const setup = useAct(api.auth.setup.mutationOptions(), { quiet: true, always: (r) => enter(r.token) })
  // What the server says goes under the line it is about. What is about none of them stands beside the button.
  const at = setup.wrong?.field ?? (setup.wrong?.code === 'FORBIDDEN' ? 'setupKey' : 'pin')
  const error = (field: string) => (at === field ? setup.error : null)
  return (
    <Door tree="jacaranda" towers={[14, 16, 12, 15]}>
      <h1 className="t-display">{t('Set up your company', 'अपनी कंपनी जोड़ें')}</h1>
      <p className="mt-2 text-ink-2">{t('This creates the head office. You add societies next.', 'इससे मुख्यालय बनता है। इसके बाद आप सोसाइटियां जोड़ेंगे।')}</p>
      <form className="mt-7 space-y-4" onSubmit={(e) => { e.preventDefault(); void setup.run(f.v) }}>
        <Field label={t('Setup key', 'सेटअप की')} hint={t('Printed in the server log when it first started.', 'सर्वर पहली बार चालू होने पर उसके लॉग में छपी है।')} error={error('setupKey')}><Input icon={Key} autoComplete="off" autoCapitalize="none" spellCheck={false} {...f.bind('setupKey')} /></Field>
        <Field label={t('Company name', 'कंपनी का नाम')} error={error('orgName')}><Input icon={Buildings} autoComplete="organization" {...f.bind('orgName')} /></Field>
        <Field label={t('Your name', 'आपका नाम')} error={error('name')}><Input autoComplete="name" {...f.bind('name')} /></Field>
        <Field label={t('Your mobile number', 'आपका मोबाइल नंबर')} error={error('phone')}><PhoneInput {...f.bind('phone')} /></Field>
        <Field label={t('Choose a 4-digit PIN', '4 अंकों का PIN चुनें')} hint={t('So you can sign in before SMS is set up.', 'ताकि SMS चालू होने से पहले भी आप साइन इन कर सकें।')} error={error('pin')}><Input type="password" inputMode="numeric" maxLength={4} autoComplete="new-password" {...f.bind('pin')} /></Field>
        <Button type="submit" size="l" full busy={setup.busy} after={ArrowRight}>{t('Create head office', 'मुख्यालय बनाएं')}</Button>
      </form>
    </Door>
  )
}

type Found = Out['auth']['findSociety'][number]
/** For someone signed in but not linked to a flat: find the society, name the flat, ask the office. */
export function FindFlat({ name, phone }: { name: string; phone: string }) {
  const api = useApi()
  const { t } = useWords()
  const [query, setQuery] = useState('')
  const settled = useSettled(query.trim())
  const [society, setSociety] = useState<Found | null>(null)
  const f = useFields({ unitLabel: '', name, relation: 'owner' as 'owner' | 'tenant' | 'family' })
  const found = useQuery(api.auth.findSociety.queryOptions({ query: settled }, { enabled: settled.length >= 3 }))
  const towers = useQuery(api.auth.societyTowers.queryOptions({ societyId: society?.id ?? '' }, { enabled: Boolean(society) }))
  const first = towers.data?.[0]
  const example = first && `${first.name}-${Math.min(3, first.floors)}02`
  const join = useAct(api.auth.joinFlat.mutationOptions(), { quiet: true, always: () => window.location.assign('/') })
  const signOut = useSignOut()
  return (
    <Door tree={(society?.tree as TreeId | undefined) ?? 'amaltas'} towers={towers.data?.length ? towers.data.slice(0, 6).map((t) => t.floors) : undefined} note={<span>{t('Signed in as', 'साइन इन नंबर')} +91 {fmtPhone(phone)}. <button type="button" className="font-[650] text-enamel-text underline" onClick={signOut.run}>{t('Use another number', 'दूसरा नंबर इस्तेमाल करें')}</button></span>}>
      <LeaveAnyway {...signOut.sure} />
      <AnimatePresence mode="wait" initial={false}>
        {society ? (
          <motion.form key="flat" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={spring.calm} className="space-y-4" onSubmit={(e) => { e.preventDefault(); void join.run({ societyId: society.id, ...f.v }) }}>
            <div><h1 className="t-display">{t('Your flat', 'आपका फ्लैट')}</h1><p className="mt-2 text-ink-2">{t(`In ${society.name}. The office checks each request, usually the same day.`, `${society.name} में। ऑफिस हर अनुरोध देखता है, अक्सर उसी दिन।`)}</p></div>
            <Field label={t('Flat number', 'फ्लैट नंबर')} hint={example ? t(`For example ${example}`, `जैसे ${example}`) : undefined}><Input icon={House} autoCapitalize="characters" autoFocus {...f.bind('unitLabel')} /></Field>
            <Field label={t('Your name', 'आपका नाम')}><Input autoComplete="name" {...f.bind('name')} /></Field>
            <Choice label={t('You are', 'आप हैं')} value={f.v.relation} onChange={(v) => f.set('relation', v)} columns={3} options={[{ value: 'owner', label: t('Owner', 'मालिक') }, { value: 'tenant', label: t('Tenant', 'किरायेदार') }, { value: 'family', label: t('Family', 'परिवार') }]} />
            {join.error && <p role="alert" className="text-stop-text t-label">{join.error}</p>}
            <Button type="submit" size="l" full icon={UserPlus} busy={join.busy} disabled={!f.v.unitLabel || f.v.name.trim().length < 2}>{t('Ask to join', 'जुड़ने का अनुरोध भेजें')}</Button>
            <Button tone="ghost" full onClick={() => setSociety(null)}>{t('Choose another society', 'दूसरी सोसाइटी चुनें')}</Button>
          </motion.form>
        ) : (
          <motion.div key="find" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={spring.calm}>
            <h1 className="t-display">{t('Where do you live?', 'आप कहां रहते हैं?')}</h1>
            <p className="mb-5 mt-2 text-ink-2">{t("Search by the society's name or its three-letter code.", 'सोसाइटी का नाम या उसका तीन अक्षरों का कोड लिखें।')}</p>
            <SearchInput value={query} onChange={setQuery} placeholder={t('Society name', 'सोसाइटी का नाम')} autoFocus />
            <div className="mt-4 min-h-40">
              {settled.length >= 3 && (
                <Await query={found} empty={<Empty compact icon={MagnifyingGlass} title={t('No society with that name', 'इस नाम की कोई सोसाइटी नहीं')}>{t(`Check the spelling, or ask your office whether they use ${brand.name}.`, `स्पेलिंग देखें, या ऑफिस से पूछें कि वे ${brand.nameHi} इस्तेमाल करते हैं या नहीं।`)}</Empty>}>
                  {(list) => <Rows>{list.map((s) => <Row key={s.id} title={s.name} sub={s.city} chevron onClick={() => setSociety(s)} />)}</Rows>}
                </Await>
              )}
            </div>
            <p className="flex items-center gap-2 t-small text-ink-3"><Phone size={16} weight="duotone" className="shrink-0" /> {t('Staff are added by the office. Ask your supervisor for a joining link.', 'स्टाफ़ को ऑफिस जोड़ता है। अपने सुपरवाइज़र से जुड़ने का लिंक मांगें।')}</p>
            <KeptNumbers className="mt-10" />
          </motion.div>
        )}
      </AnimatePresence>
    </Door>
  )
}

/** A resident whose request is with the office. */
export function Waiting({ society, flat, helpdesk }: { society: string; flat: string; helpdesk: string }) {
  const { t } = useWords()
  const [account, setAccount] = useState(false)
  return (
    <Door>
      <Tick size={64} />
      <h1 className="mt-5 t-display">{t('You are in the queue', 'आपका अनुरोध पहुंच गया')}</h1>
      <p className="mt-3 text-lg text-ink-2">{t(`The office at ${society} is checking your link to`, `${society} का ऑफिस देख रहा है कि आप इस फ्लैट में रहते हैं:`)} <span className="font-[700] text-ink">{flat}</span>. {t('This page opens by itself when they approve it.', 'मंज़ूरी मिलते ही यह पेज अपने आप खुल जाएगा।')}</p>
      <div className="mt-6 grid gap-2.5">
        {/* Without the role in it: the pages of a resident would have to be fetched first, and the signal may have gone since. */}
        <ButtonLink to="/sos" tone="stop" size="l" full icon={Siren}>{t('SOS: call for help', 'SOS: मदद बुलाएं')}</ButtonLink>
        {helpdesk && <a className="flex min-h-12 items-center justify-center gap-2 rounded-control bg-slab px-5 font-[640]" href={`tel:${helpdesk}`}><Phone size={20} weight="bold" /> {t('Call the helpdesk', 'हेल्पडेस्क को फ़ोन करें')}, {helpdesk}</a>}
        <Button tone="ghost" full icon={UserCircle} onClick={() => setAccount(true)}>{t('Your account', 'आपका अकाउंट')}</Button>
      </div>
      <AccountSheet open={account} onClose={() => setAccount(false)} />
    </Door>
  )
}
