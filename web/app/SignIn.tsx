import { ArrowRight, Buildings, House, Key, LockKey, MagnifyingGlass, Phone, UserPlus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { brand } from '@shared/brand'
import type { TreeId } from '@shared/catalog'
import { fmtPhone } from '@shared/format'
import { Wordmark } from '@/art/Logo'
import { SocietyPortrait } from '@/art/Skyline'
import { useAct, useApi, type Out } from '@/lib/api'
import { useNow, useSettled, useStored } from '@/lib/hooks'
import { session } from '@/lib/session'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Choice, Field, Input, PhoneInput, SearchInput, useFields } from '@/ui/Form'
import { CodeInput } from '@/ui/Keypad'
import { Tick } from '@/ui/Moments'
import { Row, Rows } from '@/ui/Surface'

/** After any kind of sign-in: keep the session and load the app afresh in the right role. */
export function enter(token: string) {
  session.keep(token)
  window.location.assign('/')
}

/** The picture on one side, one question at a time on the other. */
export function Door({ children, tree = 'gulmohar', towers = [9, 12, 11, 8], note }: { children: ReactNode; tree?: TreeId; towers?: number[]; note?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.1fr)_minmax(26rem,1fr)]">
      <div className="relative h-[34dvh] min-h-56 overflow-hidden lg:h-auto">
        <SocietyPortrait className="absolute inset-0 size-full" tree={tree} seed="door" towers={towers.map((floors, i) => ({ name: 'ABCDEF'[i]!, floors, perFloor: 4 }))} />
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
  const [last, setLast] = useStored<string>('last-phone', '')
  const [phone, setPhone] = useState(last)
  // Kept on the device, so leaving to read the SMS does not start this over.
  const [sent, setSent] = useStored<{ phone: string; at: number } | null>('code-sent', null)
  const waiting = sent && Date.now() - sent.at < 10 * 60_000 ? sent : null
  const [step, setStep] = useState<'phone' | 'code' | 'pin'>(waiting ? 'code' : 'phone')
  const [code, setCode] = useState('')
  const [shown, setShown] = useState<string | null>(null)
  const [shake, setShake] = useState(0)
  const now = useNow(1000)
  // Without a text service people sign in with a PIN, so that is the first button and not the second.
  const byCode = useQuery(api.auth.status.queryOptions(undefined, { staleTime: 60_000 })).data?.canSendCodes ?? true
  const askPin = () => {
    setCode('')
    setStep('pin')
  }
  const ask = useAct(api.auth.requestCode.mutationOptions(), {
    quiet: true,
    onDone: (r) => {
      setLast(phone)
      setSent({ phone, at: Date.now() })
      setShown(r.shown)
      setCode('')
      setStep('code')
    },
  })
  const verify = useAct(api.auth.verifyCode.mutationOptions(), { quiet: true, onDone: (r) => { setSent(null); enter(r.token) } })
  const pin = useAct(api.auth.pinLogin.mutationOptions(), { quiet: true, onDone: (r) => { setLast(phone); enter(r.token) } })
  const target = step === 'code' && waiting ? waiting.phone : phone
  const digits = phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '')
  const again = waiting ? Math.max(0, 30 - Math.floor((now - waiting.at) / 1000)) : 0
  const bad = () => {
    setShake((n) => n + 1)
    setCode('')
  }

  return (
    <Door note={byCode ? 'New here? Sign in with your mobile number and ask to join your flat, or use the joining link from your society office.' : 'New here, or forgot your PIN? Ask your society office for a joining link.'}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16, transition: { duration: 0.1 } }} transition={spring.calm}>
          {step === 'phone' && (
            <form onSubmit={(e) => { e.preventDefault(); if (byCode) void ask.run({ phone }); else askPin() }}>
              <h1 className="t-display">Come on in</h1>
              <p className="mt-2 text-ink-2">{brand.tagline}</p>
              <Field label="Mobile number" error={ask.error} className="mt-7">
                <PhoneInput value={phone} onChange={(e) => { setPhone(e.target.value); ask.reset() }} autoFocus={!last} />
              </Field>
              <Button type="submit" size="l" full busy={ask.busy} disabled={digits.length !== 10} after={ArrowRight} className="mt-4">
                {byCode ? 'Send me a code' : 'Enter my PIN'}
              </Button>
              {byCode && (
                <Button tone="ghost" full icon={LockKey} className="mt-2" disabled={digits.length !== 10} onClick={askPin}>
                  Use my PIN instead
                </Button>
              )}
            </form>
          )}
          {step === 'code' && (
            <div>
              <h1 className="t-display">Check your messages</h1>
              <p className="mb-7 mt-2 text-ink-2">
                Six digits, sent to <span className="font-[650] text-ink t-num">+91 {fmtPhone(target)}</span>
              </p>
              <CodeInput label="Code" length={6} value={code} onChange={(v) => { setCode(v); verify.reset() }} autoFocus shake={shake} error={verify.error} onFull={(v) => void verify.run({ phone: target, code: v }).then((ok) => ok || bad())} />
              {shown && (
                <button type="button" onClick={() => { setCode(shown); void verify.run({ phone: target, code: shown }) }} className="mx-auto mt-5 block rounded-xl bg-bay-soft px-4 py-2.5 text-bay-text t-label">
                  No SMS service yet. Your code is <span className="font-[750] t-num">{shown}</span>. Tap to use it.
                </button>
              )}
              <div className="mt-7 grid grid-cols-2 gap-2.5">
                <Button tone="slab" onClick={() => { setSent(null); setStep('phone') }}>Change number</Button>
                <Button tone="slab" busy={ask.busy} disabled={again > 0} onClick={() => { setPhone(target); void ask.run({ phone: target }) }}>
                  {again > 0 ? `Send again in ${again}` : 'Send again'}
                </Button>
              </div>
            </div>
          )}
          {step === 'pin' && (
            <div>
              <h1 className="t-display">Your PIN</h1>
              <p className="mb-7 mt-2 text-ink-2">
                For <span className="font-[650] text-ink t-num">+91 {fmtPhone(digits)}</span>
              </p>
              <CodeInput label="Four digits" length={4} value={code} onChange={(v) => { setCode(v); pin.reset() }} autoFocus shake={shake} error={pin.error} onFull={(v) => void pin.run({ phone, pin: v }).then((ok) => ok || bad())} />
              <div className="mt-7 grid grid-cols-2 gap-2.5">
                <Button tone="slab" onClick={() => setStep('phone')}>Go back</Button>
                {byCode && <Button tone="slab" busy={ask.busy} onClick={() => void ask.run({ phone })}>Send a code</Button>}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </Door>
  )
}

/** `/join/<token>`: the link the office shares over WhatsApp. */
export function JoinLink() {
  const { token = '' } = useParams()
  const api = useApi()
  const invite = useQuery(api.auth.invite.queryOptions({ token }, { retry: 0 }))
  const [sent, setSent] = useState<{ to: string; shown: string | null } | null>(null)
  const [code, setCode] = useState('')
  const [shake, setShake] = useState(0)
  const accept = useAct(api.auth.acceptInvite.mutationOptions(), {
    quiet: true,
    onDone: (r) => {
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
              <h1 className="t-display">Check your messages</h1>
              <p className="mb-7 mt-2 text-ink-2">
                To make sure it is you, we sent six digits to <span className="font-[650] text-ink t-num">+91 {sent.to}</span>
              </p>
              <CodeInput label="Code" length={6} value={code} onChange={(v) => { setCode(v); accept.reset() }} autoFocus shake={shake} error={accept.error} onFull={prove} />
              {sent.shown && <p className="mt-5 text-center t-label text-bay-text">No SMS service yet. Your code is {sent.shown}.</p>}
              <Button tone="ghost" full className="mt-6" busy={accept.busy} onClick={() => { setCode(''); void accept.run({ token }) }}>
                Send another code
              </Button>
            </div>
          ) : i.state === 'open' ? (
            <div>
              <p className="t-label text-ink-2">{i.city}</p>
              <h1 className="mt-1 t-display">{i.society}</h1>
              <p className="mt-3 text-lg text-ink-2">
                Hello <span className="font-[700] text-ink">{i.name}</span>. You are being added as <span className="font-[700] text-ink">{i.role.toLowerCase()}</span>.
              </p>
              <Button size="l" full busy={accept.busy} after={ArrowRight} className="mt-7" onClick={() => void accept.run({ token })}>
                Yes, that is me
              </Button>
              {accept.error && <p role="alert" className="mt-3 text-center t-label text-stop-text">{accept.error}</p>}
              <p className="mt-3 text-center t-small text-ink-3">Not you? Close this page. The link works once, for one person.</p>
            </div>
          ) : (
            <Empty icon={Key} title={i.state === 'used' ? 'This link has been used' : 'This link has expired'} action={<Button onClick={() => void navigate('/login')}>Sign in with my number</Button>}>
              If you have joined before, sign in with your mobile number. Otherwise ask the office for a new link.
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
  const f = useFields({ setupKey: '', orgName: '', name: '', phone: '', pin: '' })
  const setup = useAct(api.auth.setup.mutationOptions(), { quiet: true, onDone: (r) => enter(r.token) })
  return (
    <Door tree="jacaranda" towers={[14, 16, 12, 15]}>
      <h1 className="t-display">Set up your company</h1>
      <p className="mt-2 text-ink-2">This creates the head office. You add societies next.</p>
      <form className="mt-7 space-y-4" onSubmit={(e) => { e.preventDefault(); void setup.run(f.v) }}>
        <Field label="Setup key" hint="Printed in the server log when it first started."><Input icon={Key} autoComplete="off" {...f.bind('setupKey')} /></Field>
        <Field label="Company name"><Input icon={Buildings} autoComplete="organization" {...f.bind('orgName')} /></Field>
        <Field label="Your name"><Input autoComplete="name" {...f.bind('name')} /></Field>
        <Field label="Your mobile number"><PhoneInput {...f.bind('phone')} /></Field>
        <Field label="Choose a 4-digit PIN" hint="So you can sign in before SMS is set up." error={setup.error}><Input type="password" inputMode="numeric" maxLength={4} autoComplete="new-password" {...f.bind('pin')} /></Field>
        <Button type="submit" size="l" full busy={setup.busy} after={ArrowRight}>Create head office</Button>
      </form>
    </Door>
  )
}

type Found = Out['auth']['findSociety'][number]
/** For someone signed in but not linked to a flat: find the society, name the flat, ask the office. */
export function FindFlat({ name, phone }: { name: string; phone: string }) {
  const api = useApi()
  const [query, setQuery] = useState('')
  const settled = useSettled(query.trim())
  const [society, setSociety] = useState<Found | null>(null)
  const f = useFields({ unitLabel: '', name, relation: 'owner' as 'owner' | 'tenant' | 'family' })
  const found = useQuery(api.auth.findSociety.queryOptions({ query: settled }, { enabled: settled.length >= 3 }))
  const towers = useQuery(api.auth.societyTowers.queryOptions({ societyId: society?.id ?? '' }, { enabled: Boolean(society) }))
  const join = useAct(api.auth.joinFlat.mutationOptions(), { quiet: true, onDone: () => window.location.assign('/') })
  const logout = useAct(api.auth.logout.mutationOptions(), { onDone: () => { session.keep(null); window.location.assign('/login') } })
  return (
    <Door tree={(society?.tree as TreeId | undefined) ?? 'amaltas'} towers={towers.data?.length ? towers.data.slice(0, 6).map((t) => t.floors) : undefined} note={<span>Signed in as +91 {fmtPhone(phone)}. <button type="button" className="font-[650] text-enamel-text underline" onClick={() => void logout.run()}>Use another number</button></span>}>
      <AnimatePresence mode="wait" initial={false}>
        {society ? (
          <motion.form key="flat" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={spring.calm} className="space-y-4" onSubmit={(e) => { e.preventDefault(); void join.run({ societyId: society.id, ...f.v }) }}>
            <div><h1 className="t-display">Your flat</h1><p className="mt-2 text-ink-2">In {society.name}. The office checks each request, usually the same day.</p></div>
            <Field label="Flat number" hint={towers.data?.[0] ? `For example ${towers.data[0].name}-${Math.min(3, towers.data[0].floors)}02` : undefined}><Input icon={House} autoCapitalize="characters" autoFocus {...f.bind('unitLabel')} /></Field>
            <Field label="Your name"><Input autoComplete="name" {...f.bind('name')} /></Field>
            <Choice label="You are" value={f.v.relation} onChange={(v) => f.set('relation', v)} columns={3} options={[{ value: 'owner', label: 'Owner' }, { value: 'tenant', label: 'Tenant' }, { value: 'family', label: 'Family' }]} />
            {join.error && <p role="alert" className="text-stop-text t-label">{join.error}</p>}
            <Button type="submit" size="l" full icon={UserPlus} busy={join.busy} disabled={!f.v.unitLabel || f.v.name.trim().length < 2}>Ask to join</Button>
            <Button tone="ghost" full onClick={() => setSociety(null)}>Choose another society</Button>
          </motion.form>
        ) : (
          <motion.div key="find" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={spring.calm}>
            <h1 className="t-display">Where do you live?</h1>
            <p className="mb-5 mt-2 text-ink-2">Search by the society's name or its three-letter code.</p>
            <SearchInput value={query} onChange={setQuery} placeholder="Society name" autoFocus />
            <div className="mt-4 min-h-40">
              {settled.length >= 3 && (
                <Await query={found} empty={<Empty compact icon={MagnifyingGlass} title="No society with that name">Check the spelling, or ask your office whether they use {brand.name}.</Empty>}>
                  {(list) => <Rows>{list.map((s) => <Row key={s.id} title={s.name} sub={s.city} chevron onClick={() => setSociety(s)} />)}</Rows>}
                </Await>
              )}
            </div>
            <p className="flex items-center gap-2 t-small text-ink-3"><Phone size={16} weight="duotone" /> Staff are added by the office. Ask your supervisor for a joining link.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </Door>
  )
}

/** A resident whose request is with the office. */
export function Waiting({ society, flat, helpdesk }: { society: string; flat: string; helpdesk: string }) {
  return (
    <Door>
      <Tick size={64} />
      <h1 className="mt-5 t-display">You are in the queue</h1>
      <p className="mt-3 text-lg text-ink-2">The office at {society} is checking your link to <span className="font-[700] text-ink">{flat}</span>. This page opens by itself when they approve it.</p>
      {helpdesk && <a className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-control bg-slab px-5 font-[640]" href={`tel:${helpdesk}`}><Phone size={20} weight="bold" /> Call the helpdesk, {helpdesk}</a>}
    </Door>
  )
}
