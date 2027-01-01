import { Car, Confetti, Copy, HandWaving, Moped, ShareNetwork, WhatsappLogo, Wrench } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { CAB_COMPANIES, DELIVERY_COMPANIES, SERVICE_COMPANIES } from '@shared/catalog'
import { addDays, atTime, fmtDate, fmtTime, HOUR, istDay, istMinutes, present } from '@shared/time'
import type { PassKind } from '@shared/visits'
import { useMe, useSociety } from '@/app/me'
import { passFace, passUntil, soFar } from '@/features/gate/words'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { dateHi, useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Button, buttonClass } from '@/ui/Button'
import { Chips, Choice, Field, Input, PhoneInput, Stepper, useFields } from '@/ui/Form'
import { FlatChoice } from '@/ui/FlatChoice'
import { Plate } from '@/ui/Plate'
import { Qr } from '@/ui/Qr'
import { Sheet } from '@/ui/Sheet'

export interface PassInfo {
  kind: PassKind
  name: string
  company: string
  code: string
  validFrom: Date
  validTo: Date
  maxUses: number
  /** Not there on one that has just been made. */
  uses?: number
  came?: number
  unit: string
}

type When = 'today' | 'tomorrow' | 'week' | 'month' | 'pick'

/** Tell the gate who is coming. Two taps for a delivery, three for a guest. */
export function InviteSheet({ open, onClose, start = 'guest' }: { open: boolean; onClose: () => void; start?: PassKind }) {
  const { t } = useWords()
  const [made, setMade] = useState<PassInfo | null>(null)
  const close = () => {
    onClose()
    setTimeout(() => setMade(null), 300)
  }
  return (
    <Sheet open={open} onClose={close} title={made ? t('Pass ready', 'पास तैयार है') : t('Who is coming?', 'कौन आ रहा है?')} sub={made ? t('Send it now. The guard only needs the six digits.', 'अभी भेजें। गार्ड को बस छह अंक चाहिए।') : undefined}>
      <AnimatePresence mode="wait" initial={false}>
        {made ? (
          <motion.div key="made" initial={{ opacity: 0, y: 40, rotateX: 18 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={spring.lively} style={{ transformPerspective: 900 }}>
            <PassTicket pass={made} />
          </motion.div>
        ) : (
          <motion.div key="form" exit={{ opacity: 0, y: -14, transition: { duration: 0.12 } }}>
            <InviteForm start={start} onMade={setMade} />
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  )
}

function InviteForm({ start, onMade }: { start: PassKind; onMade: (p: PassInfo) => void }) {
  const api = useApi()
  const me = useMe()
  const { t } = useWords()
  const homes = me.homes.filter((h) => h.status === 'active' && h.livesHere)
  const [kind, setKind] = useState<PassKind>(start)
  const [unitId, setUnitId] = useState(homes[0]?.unitId ?? '')
  const [when, setWhen] = useState<When>('today')
  const [people, setPeople] = useState(10)
  const [drop, setDrop] = useState<'door' | 'gate'>('door')
  const today = istDay()
  const f = useFields({ name: '', phone: '', company: '', vehicleNo: '', day: today, from: '18:00', to: '23:00' })
  const create = useAct(api.gate.createPass.mutationOptions(), {
    touch: ['gate'],
    feel: 'yes',
    done: (out, sent, here) => (here ? null : [t(`The pass for ${sent.name || sent.company || 'them'} is ready. Code ${out.code}`, `${sent.name || sent.company || 'मेहमान'} का पास तैयार है। कोड ${out.code}`), { ms: 9000 }]),
  })
  const companies = kind === 'delivery' ? DELIVERY_COMPANIES : kind === 'cab' ? CAB_COMPANIES : kind === 'service' ? SERVICE_COMPANIES : null
  const personal = kind === 'guest' || kind === 'party'
  const late = istMinutes() > 21 * 60

  const span = (): [Date, Date] => {
    const now = new Date(present())
    if (when === 'today') return [now, late ? new Date(now.getTime() + 6 * HOUR) : atTime(today, '23:59')]
    if (when === 'tomorrow') return [atTime(addDays(today, 1), '05:00'), atTime(addDays(today, 1), '23:59')]
    if (when === 'week') return [now, atTime(addDays(today, 7), '23:59')]
    if (when === 'month') return [now, atTime(addDays(today, 30), '23:59')]
    const from = atTime(f.v.day, f.v.from)
    const to = atTime(f.v.day, f.v.to)
    return [from, to <= from ? new Date(to.getTime() + 24 * HOUR) : to]
  }
  const ready = personal ? f.v.name.trim().length > 1 : Boolean(f.v.company)
  const submit = async () => {
    const [validFrom, validTo] = span()
    const many = when === 'week' || when === 'month'
    const maxUses = kind === 'party' ? people : many ? 60 : 1
    const input = { unitId, kind, name: f.v.name, phone: f.v.phone || undefined, company: f.v.company === 'Other' ? '' : f.v.company, vehicleNo: f.v.vehicleNo, validFrom, validTo, maxUses, dropAt: kind === 'delivery' ? drop : ('door' as const) }
    const out = await create.run(input)
    if (out && !create.left()) onMade({ ...input, name: input.name || input.company || t(passFace[kind].en, passFace[kind].hi), code: out.code, unit: homes.find((h) => h.unitId === unitId)?.label ?? '' })
  }

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Chips<PassKind>
        scroll
        className="-mx-5 px-5"
        label={t('Kind of visitor', 'किस तरह का मेहमान')}
        value={kind}
        onChange={(k) => { setKind(k); f.set('company', '') }}
        options={[
          { value: 'guest', label: t('Guest', 'मेहमान'), icon: HandWaving },
          { value: 'delivery', label: t('Delivery', 'डिलीवरी'), icon: Moped },
          { value: 'cab', label: t('Cab', 'कैब'), icon: Car },
          { value: 'service', label: t('Service', 'सर्विस'), icon: Wrench },
          { value: 'party', label: t('Party', 'पार्टी'), icon: Confetti },
        ]}
      />
      {homes.length > 1 && <FlatChoice label={t('Which flat', 'कौन सा फ्लैट')} value={unitId} onChange={setUnitId} flats={homes.map((h) => ({ unitId: h.unitId, unit: h.label }))} />}
      {companies ? (
        <Field label={kind === 'service' ? t('What for', 'किस काम से') : t('Which company', 'कौन सी कंपनी')}>
          <Chips label={t('Company', 'कंपनी')} value={f.v.company} onChange={(c) => f.set('company', c)} options={companies.map((c) => ({ value: c as string, label: c === 'Other' ? t('Other', 'अन्य') : c }))} />
        </Field>
      ) : (
        <Field label={kind === 'party' ? t('What is the occasion?', 'क्या मौका है?') : t('Their name', 'उनका नाम')}>
          <Input {...f.bind('name')} autoComplete="off" placeholder={kind === 'party' ? t("Tara's birthday", 'तारा का जन्मदिन') : ''} autoFocus />
        </Field>
      )}
      {kind === 'party' && (
        <div className="flex items-center justify-between">
          <span className="t-label">{t('How many people', 'कितने लोग')}</span>
          <Stepper value={people} onChange={setPeople} min={2} max={200} label={t('People', 'लोग')} />
        </div>
      )}
      {kind === 'cab' && <Field label={t('Vehicle number', 'गाड़ी नंबर')} optional hint={t('The last four digits are enough.', 'आखिरी चार अंक काफ़ी हैं।')}><Input {...f.bind('vehicleNo')} autoCapitalize="characters" autoComplete="off" /></Field>}
      <Field label={t('When', 'कब')}>
        <Chips<When>
          label={t('When', 'कब')}
          value={when}
          onChange={setWhen}
          options={[
            { value: 'today', label: late ? t('Next 6 hours', 'अगले 6 घंटे') : t('Today', 'आज') },
            { value: 'tomorrow', label: t('Tomorrow', 'कल') },
            { value: 'week', label: t('All week', 'पूरे हफ़्ते') },
            { value: 'month', label: t('All month', 'पूरे महीने') },
            { value: 'pick', label: t('Choose', 'चुनें') },
          ]}
        />
      </Field>
      <AnimatePresence initial={false}>
        {when === 'pick' && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.calm} className="grid grid-cols-3 gap-2 overflow-hidden">
            <Field label={t('Day', 'दिन')}><Input type="date" min={today} {...f.bind('day')} className="px-2.5" /></Field>
            <Field label={t('From', 'से')}><Input type="time" {...f.bind('from')} className="px-2.5" /></Field>
            <Field label={t('To', 'तक')}><Input type="time" {...f.bind('to')} className="px-2.5" /></Field>
          </motion.div>
        )}
      </AnimatePresence>
      {kind === 'delivery' && <Choice label={t('Where should it go', 'सामान कहां')} value={drop} onChange={setDrop} options={[{ value: 'door', label: t('To my door', 'मेरे दरवाज़े तक') }, { value: 'gate', label: t('Keep at the gate', 'गेट पर रखें') }]} />}
      {kind === 'guest' && <Field label={t('Their mobile', 'उनका मोबाइल')} optional><PhoneInput {...f.bind('phone')} /></Field>}
      <Button type="submit" size="l" full busy={create.busy} disabled={!ready || !unitId}>
        {t('Make the pass', 'पास बनाएं')}
      </Button>
    </form>
  )
}

/** A gate pass, torn along its perforation: who and when above, the code below. */
export function PassTicket({ pass, dead }: { pass: PassInfo; dead?: boolean }) {
  const words = useWords()
  const { t, day, time } = words
  const society = useSociety()
  const host = useMe().user.name
  const face = passFace[pass.kind]
  const sameDay = istDay(pass.validFrom) === istDay(pass.validTo)
  const when = sameDay ? `${day(pass.validFrom)}, ${time(pass.validFrom)} ${t('to', 'से')} ${time(pass.validTo)}` : passUntil(pass.validTo, words)
  // It is read on another phone, perhaps on another day: a date and never "tomorrow", and the hour it stops working.
  const text = useMemo(() => {
    const place = `${pass.unit}, ${society.name}, ${society.city}`
    const [from, to, till] = [fmtTime(pass.validFrom), fmtTime(pass.validTo), fmtDate(sameDay ? pass.validFrom : pass.validTo, { weekday: true })]
    const guest = pass.kind === 'guest' || pass.kind === 'party'
    return t(
      `${guest ? `${host} has invited you to ${place}` : `You are expected at ${place}`}.\n${sameDay ? `${till}, ${from} to ${to}` : `Valid until ${till}, ${to}`}\n\nShow this code at the gate: *${pass.code}*`,
      `${guest ? `${host} ने आपको ${place} बुलाया है` : `${place} में आपका इंतज़ार है`}।\n${dateHi(till)}, ${sameDay ? `${from} से ${to}` : `${to} तक`}\n\nगेट पर यह कोड दिखाएं: *${pass.code}*`,
    )
  }, [pass, society, sameDay, host, t])
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text })
        return
      } catch {
        /* closed without sharing */
      }
    }
    await copy()
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast(t('Copied', 'कॉपी हो गया'), { tone: 'good' })
    } catch {
      toast(t('Press and hold the code to copy it.', 'कॉपी करने के लिए कोड को दबाकर रखें।'))
    }
  }
  return (
    <div>
      <div className={dead ? 'opacity-80 grayscale' : undefined} style={{ filter: 'drop-shadow(0 8px 18px rgb(10 18 14 / 0.14))' }}>
        <div className="rounded-t-[1.5rem] bg-[#1d3ba8] px-5 pb-6 pt-5 text-white [mask:radial-gradient(circle_11px_at_0_100%,#0000_98%,#000)_left/51%_100%_no-repeat,radial-gradient(circle_11px_at_100%_100%,#0000_98%,#000)_right/51%_100%_no-repeat]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 t-label text-white/80"><face.icon size={18} weight="fill" aria-hidden />{t(face.en, face.hi)}</p>
              <p className="mt-1 text-2xl font-[780] leading-tight [font-stretch:108%] [overflow-wrap:anywhere]">{pass.name}</p>
            </div>
            <Plate label={pass.unit} size="m" className="mt-1" />
          </div>
          <p className="mt-4 font-[600]">{when}</p>
          <p className="t-small text-white/75">{society.name}, {society.city}{pass.maxUses > 1 ? ` · ${pass.kind === 'party' ? t(`${pass.maxUses} people`, `${pass.maxUses} लोग`) : t('Can be used more than once', 'कई बार इस्तेमाल हो सकता है')}` : ''}</p>
        </div>
        <div className="scheme-light flex items-center justify-between gap-4 rounded-b-[1.5rem] border-t-2 border-dashed border-[#c9d2c7] bg-white px-5 pb-5 pt-5 [mask:radial-gradient(circle_11px_at_0_0,#0000_98%,#000)_left/51%_100%_no-repeat,radial-gradient(circle_11px_at_100%_0,#0000_98%,#000)_right/51%_100%_no-repeat]">
          <div>
            <p className="t-small text-ink-2">{t('Code for the guard', 'गार्ड के लिए कोड')}</p>
            <p className="mt-1 select-all whitespace-nowrap text-[clamp(1.75rem,9.6vw,2.35rem)] font-[800] leading-none tracking-[0.02em] [font-stretch:90%] t-num">{pass.code.slice(0, 3)} {pass.code.slice(3)}</p>
            {pass.uses !== undefined && pass.maxUses > 1 && <p className="mt-2 t-small text-ink-3">{soFar({ ...pass, uses: pass.uses, came: pass.came ?? 0 }, t)}</p>}
          </div>
          <Qr text={pass.code} size={92} label={t('Pass as a QR code', 'पास का QR कोड')} />
        </div>
      </div>
      {!dead && (
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className={cx(buttonClass('go', 'l', true), 'col-span-2')}>
            <WhatsappLogo size={24} weight="bold" className="shrink-0" aria-hidden />
            {t('Send on WhatsApp', 'व्हाट्सऐप पर भेजें')}
          </a>
          {'share' in navigator && <Button tone="slab" icon={ShareNetwork} onClick={() => void share()}>{t('Share', 'शेयर करें')}</Button>}
          <Button tone="slab" icon={Copy} className={'share' in navigator ? undefined : 'col-span-2'} onClick={() => void copy()}>{t('Copy', 'कॉपी करें')}</Button>
        </div>
      )}
    </div>
  )
}
