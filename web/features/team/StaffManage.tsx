import { ArrowUUpLeft, LinkSimple, PencilSimple, Prohibit } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Skill } from '@shared/catalog'
import { fmtPhone } from '@shared/format'
import { plural } from '@shared/money'
import { can, isStaff, roleInfo } from '@shared/roles'
import { useMe } from '@/app/me'
import { useOnce } from '@/features/security/once'
import { useApi, type Out } from '@/lib/api'
import { Button } from '@/ui/Button'
import { Field, Input, PhoneInput, useFields } from '@/ui/Form'
import { Menu } from '@/ui/Menu'
import { Confirm, Sheet } from '@/ui/Sheet'
import { JoinLink, type Made } from './Invite'
import type { Staff } from './ShiftRibbon'
import { SheetFoot } from './SheetFoot'
import { HatFields, type Hat } from './StaffFields'
import { first, useDays } from './words'

export type Person = Out['team']['person']

/** What an admin can do about one person. Everybody else sees nothing here. */
export function StaffMenu({ person: p, staff }: { person: Person; staff: Staff[] }) {
  const api = useApi()
  const me = useMe()
  const { t } = useDays()
  const [open, setOpen] = useState<'change' | 'suspend' | 'restore' | null>(null)
  const [made, setMade] = useState<Made | null>(null)
  const link = useOnce(api.team.reinvite.mutationOptions(), { touch: ['team'], onDone: setMade })
  const close = () => setOpen(null)
  if (!me.can('staff.manage')) return null
  const gone = p.status === 'suspended'
  const isMe = p.userId === me.user.id
  return (
    <>
      <Menu
        label={t('Change something', 'कुछ बदलें')}
        items={[
          { label: t('Change role, shift or details', 'भूमिका, शिफ्ट या जानकारी बदलें'), icon: PencilSimple, onClick: () => setOpen('change') },
          { label: p.joined ? t('Link for a new phone', 'नए फ़ोन के लिए लिंक') : t('Send the joining link again', 'जुड़ने का लिंक फिर भेजें'), icon: LinkSimple, hidden: gone, onClick: () => void link.run({ id: p.id }) },
          { label: t(`Suspend ${first(p.name)}`, `${first(p.name)} को निलंबित करें`), icon: Prohibit, tone: 'stop', hidden: gone || isMe, onClick: () => setOpen('suspend') },
          { label: t(`Bring ${first(p.name)} back`, `${first(p.name)} को वापस लाएं`), icon: ArrowUUpLeft, hidden: !gone, onClick: () => setOpen('restore') },
        ]}
      />
      <Sheet careful open={open === 'change'} onClose={close} kind="side" title={t(`Change ${first(p.name)}`, `${first(p.name)} की जानकारी`)}>
        <ChangeForm person={p} staff={staff} onDone={close} />
      </Sheet>
      <SuspendSheet person={p} open={open === 'suspend'} onClose={close} />
      <RestoreSheet person={p} open={open === 'restore'} onClose={close} />
      <Sheet open={Boolean(made)} onClose={() => setMade(null)} title={t('Joining link', 'जुड़ने का लिंक')} sub={t('Any earlier link has stopped working.', 'पहले का लिंक अब काम नहीं करेगा।')}>
        {made && <JoinLink made={made} onDone={() => setMade(null)} />}
      </Sheet>
    </>
  )
}

function ChangeForm({ person: p, staff, onDone }: { person: Person; staff: Staff[]; onDone: () => void }) {
  const api = useApi()
  const me = useMe()
  const { t, lang } = useDays()
  const f = useFields({ name: p.name, phone: p.phone })
  const [hat, setHat] = useState<Hat>({ role: isStaff(p.role) ? p.role : 'guard', title: p.title, skills: p.skills as Skill[], shift: p.shift, post: p.post })
  const save = useOnce(api.team.update.mutationOptions(), {
    touch: ['team'], feel: 'yes', onDone,
    done: (r) => (r.jobsReturned ? t(`Saved. ${plural(r.jobsReturned, 'job')} went back to be assigned.`, `सेव हो गया। ${r.jobsReturned} काम वापस गए।`) : t('Saved', 'सेव हो गया')),
  })
  const isMe = p.userId === me.user.id
  // A number that was wrong may have been somebody else's all along, so whoever came in with it is out.
  const newNumber = !isMe && f.v.phone.replace(/\D/g, '').slice(-10) !== p.phone
  const newRole = hat.role !== p.role
  const loses = newRole && !can(hat.role, 'ticket.work') && p.openJobs > 0
  const same = !newRole && hat.title === p.title && hat.shift === p.shift && hat.post === p.post && hat.skills.join() === p.skills.join() && f.v.name.trim() === p.name && f.v.phone.replace(/\D/g, '') === p.phone
  const noSkill = hat.role === 'technician' && !hat.skills.length
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); void save.run({ id: p.id, name: f.v.name, phone: f.v.phone, ...hat }) }}>
      <HatFields value={hat} onChange={setHat} staff={staff} fixedRole={isMe} />
      {isMe && <p className="-mt-3 t-small text-ink-3">{t('Your own role can only be changed by another admin or head office.', 'आपकी भूमिका कोई और एडमिन या मुख्यालय ही बदल सकता है।')}</p>}
      <Field label={t('Full name', 'पूरा नाम')}><Input {...f.bind('name')} autoComplete="off" /></Field>
      <Field label={t('Mobile number', 'मोबाइल नंबर')} hint={newNumber ? t('Saving signs them out. They sign in again with the new number, or a new joining link.', 'सेव करते ही वे साइन आउट हो जाएंगे। फिर नए नंबर या नए जॉइनिंग लिंक से साइन इन करेंगे।') : t('They sign in with this number.', 'वे इसी नंबर से साइन इन करेंगे।')}><PhoneInput {...f.bind('phone')} autoComplete="off" /></Field>
      {loses && <p className="rounded-control bg-bay-soft p-3.5 text-bay-text t-label" role="status">{t(`As ${roleInfo[hat.role].label.toLowerCase()} they do not take jobs. ${plural(p.openJobs, 'open job')} will go back to be assigned to someone else.`, `इस भूमिका में वे काम नहीं लेते। ${p.openJobs} बाकी काम किसी और को दिए जाएंगे।`)}</p>}
      <SheetFoot>
        <Button type="submit" size="l" full busy={save.busy} disabled={same || noSkill}>{noSkill ? t('Choose at least one skill', 'कम से कम एक हुनर चुनें') : newRole ? t(`Change to ${roleInfo[hat.role].label.toLowerCase()}`, `${roleInfo[hat.role][lang === 'hi' ? 'labelHi' : 'label']} बनाएं`) : t('Save', 'सेव करें')}</Button>
      </SheetFoot>
    </form>
  )
}

function SuspendSheet({ person: p, open, onClose }: { person: Person; open: boolean; onClose: () => void }) {
  const api = useApi()
  const { t } = useDays()
  const [why, setWhy] = useState('')
  const name = first(p.name)
  const go = useOnce(api.team.suspend.mutationOptions(), {
    touch: ['team', 'tickets'], onDone: onClose,
    done: (r) => (r.jobsReturned ? t(`${name} is suspended. ${plural(r.jobsReturned, 'job')} went back to be assigned.`, `${name} निलंबित हैं। ${r.jobsReturned} काम वापस गए।`) : t(`${name} is suspended`, `${name} निलंबित हैं`)),
  })
  const works = can(p.role, 'ticket.work')
  return (
    <Confirm open={open} onClose={onClose} title={t(`Suspend ${name}?`, `${name} को निलंबित करें?`)} yes={t('Suspend', 'निलंबित करें')} busy={go.busy} onYes={() => void go.run({ id: p.id, reason: why })}>
      <ul className="space-y-2.5 text-ink-2">
        <li>{t(`${name} is signed out at once and cannot open the app.`, `${name} तुरंत साइन आउट हो जाएंगे और ऐप नहीं खोल पाएंगे।`)}</li>
        {works && <li className={p.openJobs ? 'font-[600] text-ink' : undefined}>{p.openJobs ? t(`${plural(p.openJobs, 'open job')} ${p.openJobs === 1 ? 'goes' : 'go'} back to be assigned to someone else. The residents can see that.`, `${p.openJobs} बाकी काम किसी और को दिए जाएंगे। निवासियों को यह दिखेगा।`) : t('There are no open jobs to hand over.', 'कोई बाकी काम नहीं है।')}</li>}
        {works && <li>{t('Regular upkeep in their name is left for others to pick up.', 'उनके नाम की नियमित देखरेख दूसरे ले सकेंगे।')}</li>}
        <li>{t('Their attendance and past work stay on record. You can bring them back at any time.', 'उनकी हाज़िरी और पुराना काम रिकॉर्ड में रहेगा। आप उन्हें कभी भी वापस ला सकते हैं।')}</li>
      </ul>
      <Field label={t('Why', 'क्यों')} optional hint={t('Kept in the history, for the office only.', 'सिर्फ़ ऑफिस के रिकॉर्ड के लिए।')} className="mt-5"><Input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={160} autoComplete="off" /></Field>
    </Confirm>
  )
}

export function RestoreSheet({ person: p, open, onClose }: { person: Person; open: boolean; onClose: () => void }) {
  const api = useApi()
  const { t } = useDays()
  const name = first(p.name)
  const go = useOnce(api.team.restore.mutationOptions(), { touch: ['team'], feel: 'yes', done: t(`${name} is back on the team`, `${name} टीम में वापस हैं`), onDone: onClose })
  return (
    <Confirm
      open={open}
      onClose={onClose}
      tone="go"
      title={t(`Bring ${name} back?`, `${name} को वापस लाएं?`)}
      body={t(`${name} can sign in again with ${fmtPhone(p.phone)}. The jobs they had stay with whoever has them now.`, `${name} फिर से ${fmtPhone(p.phone)} से साइन इन कर सकेंगे। उनके पुराने काम अब जिनके पास हैं उन्हीं के पास रहेंगे।`)}
      yes={t('Bring back', 'वापस लाएं')}
      busy={go.busy}
      onYes={() => void go.run({ id: p.id })}
    />
  )
}
