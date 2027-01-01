import { Link as LinkIcon, Trash } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { fmtPhone } from '@shared/format'
import { fmtDate } from '@shared/time'
import { useCodes, useMe, useSociety } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Choice, Field, Input, PhoneInput, Switch } from '@/ui/Form'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Facts } from '@/ui/Surface'
import { useKeptFields } from './fields'
import type { MyFlat, MyPerson } from './MyHome'
import { appAddress, SendMessage } from './share'
import { dated, first, relationWords } from './words'

type Age = 'adult' | 'senior' | 'child'
/** Somebody who has just been added. `needsLink` where a number alone opens nothing: then only the office can let them in, and has been told. */
interface Made {
  name: string
  phone: string
  needsLink: boolean
}

/** What the new person gets on WhatsApp. Their own number is the key, so the link works for nobody else. */
function useInvitation() {
  const me = useMe()
  const society = useSociety()
  const { t } = useWords()
  return (p: { name: string; phone: string }, flat: string) =>
    t(
      `${first(p.name)}, I have added you to ${flat} at ${society.name}. Open this link and sign in with your number, ${fmtPhone(p.phone)}. You can then answer the gate, too.\n${appAddress()}\n\n${first(me.user.name)}`,
      `${first(p.name)}, मैंने आपको ${society.name} के ${flat} में जोड़ दिया है। यह लिंक खोलें और अपने नंबर ${fmtPhone(p.phone)} से साइन इन करें। फिर आप भी गेट पर जवाब दे सकेंगे।\n${appAddress()}\n\n${first(me.user.name)}`,
    )
}

export function AddFamily({ open, onClose, flat, person }: { open: boolean; onClose: () => void; flat: MyFlat; person?: MyPerson }) {
  const { t } = useWords()
  const [made, setMade] = useState<Made | null>(null)
  const close = () => {
    onClose()
    setTimeout(() => setMade(null), 300)
  }
  return (
    <Sheet open={open} onClose={close} title={made ? t(`${first(made.name)} is added`, `${first(made.name)} जुड़ गए`) : person ? t(`A number for ${first(person.name)}`, `${first(person.name)} का नंबर`) : t('Add to the family', 'परिवार में जोड़ें')} sub={made ? (made.needsLink ? t('Once they are in, they can answer the gate too.', 'ऐप में आने के बाद वे भी गेट पर जवाब दे सकेंगे।') : t('Send them the link, so they can answer the gate too.', 'उन्हें लिंक भेजें, ताकि वे भी गेट पर जवाब दे सकें।')) : undefined} width={460}>
      <AnimatePresence mode="wait" initial={false}>
        {made ? (
          <motion.div key="made" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={spring.calm} className="pb-2">
            {made.needsLink ? <p className="rounded-control bg-slab p-4 leading-snug" role="status">{t(`The office has been told, and sends ${first(made.name)} a joining link. It opens the app once, on their own phone.`, `ऑफिस को बता दिया गया है। वे ${first(made.name)} को जुड़ने का लिंक भेजेंगे, जो उनके अपने फ़ोन पर एक बार खुलेगा।`)}</p> : <Send person={made} flat={flat.label} />}
            <Button tone="ghost" full className="mt-3" onClick={close}>{t('Done', 'हो गया')}</Button>
          </motion.div>
        ) : (
          <motion.div key="form" exit={{ opacity: 0, transition: { duration: 0.1 } }}>
            <FamilyForm flat={flat} person={person} onDone={(p) => (p.phone ? setMade(p) : close())} />
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  )
}

const Send = ({ person, flat }: { person: { name: string; phone: string }; flat: string }) => {
  const invitation = useInvitation()
  return <SendMessage text={invitation(person, flat)} phone={person.phone} copy={appAddress()} />
}

function FamilyForm({ flat, person, onDone }: { flat: MyFlat; person?: MyPerson; onDone: (p: Made) => void }) {
  const api = useApi()
  const society = useSociety()
  const { t } = useWords()
  const f = useKeptFields(`family-${person?.id ?? flat.id}`, { name: person?.name ?? '', phone: '', age: 'adult' as Age }, Boolean(person))
  const { age } = f.v
  const add = useAct(api.people.addFamily.mutationOptions(), { touch: ['people'], feel: 'yes', quiet: true })
  const child = age === 'child'
  const digits = f.v.phone.replace(/\D/g, '').slice(-10)
  const ready = f.v.name.trim().length > 1 && (!person || digits.length === 10)
  const send = async () => {
    const phone = child ? '' : f.v.phone
    const out = await add.run({ unitId: flat.id, name: f.v.name, phone, child, senior: age === 'senior' })
    if (!out) return
    const made = { name: f.v.name.trim(), phone: child ? '' : digits, needsLink: out.needsLink }
    f.sent()
    if (!add.left()) onDone(made)
  }
  return (
    <form className="space-y-5 pb-2" onSubmit={(e) => { e.preventDefault(); if (ready) void send() }}>
      {!person && (
        <>
          <Choice<Age> label={t('Who are you adding?', 'किसे जोड़ रहे हैं?')} columns={3} value={age} onChange={(a) => f.set('age', a)} options={[{ value: 'adult', label: t('Grown-up', 'बड़े') }, { value: 'senior', label: t('Elder', 'बुज़ुर्ग') }, { value: 'child', label: t('Child', 'बच्चा') }]} />
          <Field label={t('Their name', 'उनका नाम')} error={child ? add.error : undefined}><Input {...f.bind('name')} autoComplete="off" autoCapitalize="words" maxLength={80} autoFocus /></Field>
        </>
      )}
      {!child && (
        <Field label={t('Their mobile number', 'उनका मोबाइल नंबर')} optional={!person} hint={t('With a number they can answer the gate and see the bills.', 'नंबर हो तो वे गेट पर जवाब दे सकते हैं और बिल देख सकते हैं।')} error={add.error}>
          <PhoneInput {...f.bind('phone')} onChange={(e) => { f.set('phone', e.target.value); add.reset() }} autoComplete="off" autoFocus={Boolean(person)} />
        </Field>
      )}
      {age === 'senior' && society.features.wellbeing && <p className="t-small text-ink-3">{t('They get a morning check-in in the app. If they do not tap it, the office calls.', 'उन्हें ऐप पर रोज़ सुबह हालचाल पूछा जाएगा। जवाब न मिले तो ऑफिस फ़ोन करेगा।')}</p>}
      <Button type="submit" size="l" full busy={add.busy} disabled={!ready}>{person ? t('Save the number', 'नंबर सेव करें') : t(`Add to ${flat.label}`, `${flat.label} में जोड़ें`)}</Button>
    </form>
  )
}

/** Where no codes can be texted, whoever has not got in yet needs a link that only the office can make. */
function AskForLink({ person: p }: { person: MyPerson }) {
  const api = useApi()
  const { t } = useWords()
  const [asked, setAsked] = useState(false)
  const ask = useAct(api.people.askForLink.mutationOptions(), { feel: 'yes', onDone: () => setAsked(true) })
  const name = first(p.name)
  return asked ? (
    <p className="rounded-control bg-go-soft p-4 leading-snug text-go-text" role="status">{t(`The office has been told, and sends ${name} a joining link.`, `ऑफिस को बता दिया गया है। वे ${name} को जुड़ने का लिंक भेजेंगे।`)}</p>
  ) : (
    <div>
      <p className="mb-3 leading-snug text-ink-2">{t(`${name} has not been in the app yet. To get in the first time, they need a joining link from the office.`, `${name} अभी ऐप में नहीं आए हैं। पहली बार आने के लिए उन्हें ऑफिस से जुड़ने का लिंक चाहिए।`)}</p>
      <Button full tone="slab" icon={LinkIcon} busy={ask.busy} onClick={() => void ask.run({ residentId: p.id })}>{t('Ask the office for a link', 'ऑफिस से लिंक मांगें')}</Button>
    </div>
  )
}

/** One member of the family: their link, whether neighbours can find them, and taking them off. */
export function FamilySheet({ person, flat, onClose }: { person: MyPerson | null; flat: MyFlat; onClose: () => void }) {
  const { t } = useWords()
  const [kept, setKept] = useState(person)
  if (person && person !== kept) setKept(person)
  return (
    <Sheet open={Boolean(person)} onClose={onClose} title={kept?.name ?? ''} sub={kept ? (kept.child ? t('Child', 'बच्चा') : t(relationWords[kept.relation].en, relationWords[kept.relation].hi)) : undefined} width={460}>
      {kept && <Member key={kept.id} person={kept} flat={flat} onClose={onClose} />}
    </Sheet>
  )
}

function Member({ person: p, flat, onClose }: { person: MyPerson; flat: MyFlat; onClose: () => void }) {
  const api = useApi()
  const society = useSociety()
  const { t } = useWords()
  const [ask, setAsk] = useState(false)
  const [number, setNumber] = useState(false)
  const [want, setWant] = useState<boolean | null>(null)
  const list = useAct(api.people.setListed.mutationOptions(), { touch: ['people'] })
  const remove = useAct(api.people.removeFamily.mutationOptions(), { touch: ['people', 'gate'], done: t(`${first(p.name)} is no longer in ${flat.label}`, `${first(p.name)} अब ${flat.label} में नहीं हैं`), onDone: () => { setAsk(false); onClose() } })
  const grown = !p.child
  const codes = useCodes()
  const may = useMe().can('gate.approve')
  return (
    <div className="space-y-5 pb-2">
      <div className="flex items-center gap-3">
        <Avatar name={p.name} size={56} />
        <Facts className="min-w-0 flex-1 gap-x-3" items={[[t('Mobile', 'मोबाइल'), p.phone ? <span className="whitespace-nowrap">{fmtPhone(p.phone)}</span> : grown ? t('Not added', 'नहीं जोड़ा') : null], [t('App', 'ऐप'), grown ? (p.onApp ? t('Signed in', 'साइन इन है') : t('Not signed in', 'साइन इन नहीं')) : null], [t('Here since', 'कब से'), p.movedInOn && dated(fmtDate(p.movedInOn, { year: true }), t)]]} />
        {!p.isMe && <CallButton phone={p.phone} name={p.name} />}
      </div>
      {may && !p.isMe && p.phone && !p.onApp && (codes ? <Send person={{ name: p.name, phone: p.phone }} flat={flat.label} /> : <AskForLink person={p} />)}
      {may && grown && !p.phone && <Button full onClick={() => setNumber(true)}>{t('Add their mobile number', 'मोबाइल नंबर जोड़ें')}</Button>}
      {may && grown && flat.livesHere && (
        <div className="card px-4 py-2">
          <Switch checked={want ?? p.inDirectory} disabled={list.busy} onChange={(listed) => { setWant(listed); void list.run({ residentId: p.id, listed }).then(() => setWant(null)) }} label={t('In the neighbours’ list', 'पड़ोसियों की सूची में')} sub={t('Name and flat only', 'सिर्फ़ नाम और फ्लैट')} />
        </div>
      )}
      {!may ? (
        <p className="t-small text-ink-3">{t('A grown-up at home can change this.', 'इसे घर का कोई बड़ा बदल सकता है।')}</p>
      ) : p.canRemove ? (
        <Button tone="ghost" full icon={Trash} className="text-stop-text" onClick={() => setAsk(true)}>{t(`Remove from ${flat.label}`, `${flat.label} से हटाएं`)}</Button>
      ) : (
        <p className="t-small text-ink-3">
          {p.isMe ? t('To change your number, or if you are moving out, tell the office.', 'नंबर बदलना हो या घर छोड़ रहे हों, तो ऑफिस को बताएं।') : t('Only the office can remove an owner or a tenant.', 'मालिक या किरायेदार को सिर्फ़ ऑफिस हटा सकता है।')}
          {society.helpdesk.phone && <> <a href={`tel:${society.helpdesk.phone}`} className="font-[650] text-enamel-text underline underline-offset-2">{t('Call the office', 'ऑफिस को फ़ोन करें')}</a></>}
        </p>
      )}
      <Confirm
        open={ask}
        onClose={() => setAsk(false)}
        title={t(`Remove ${first(p.name)}?`, `${first(p.name)} को हटाएं?`)}
        body={p.phone ? t(`The gate stops ringing them for ${flat.label}, passes they made stop working, and they can no longer see this flat. You can add them again.`, `${flat.label} की घंटी उन्हें नहीं जाएगी, उनके बनाए पास बंद हो जाएंगे, और उन्हें यह फ्लैट नहीं दिखेगा। आप उन्हें फिर जोड़ सकते हैं।`) : t('They come off the list the gate and the office see. You can add them again.', 'गेट और ऑफिस की सूची से नाम हट जाएगा। आप उन्हें फिर जोड़ सकते हैं।')}
        yes={t('Remove', 'हटाएं')}
        busy={remove.busy}
        onYes={() => void remove.run({ residentId: p.id })}
      />
      <AddFamily open={number} onClose={() => { setNumber(false); onClose() }} flat={flat} person={p} />
    </div>
  )
}
