import { CheckCircle, Copy, WhatsappLogo } from '@phosphor-icons/react'
import { useState } from 'react'
import { fmtPhone } from '@shared/format'
import { fmtDate } from '@shared/time'
import { roleInfo } from '@shared/roles'
import { useSociety } from '@/app/me'
import { useDraft } from '@/features/security/draft'
import { useOnce } from '@/features/security/once'
import { useApi } from '@/lib/api'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'
import { Field, Input, PhoneInput } from '@/ui/Form'
import { Qr } from '@/ui/Qr'
import { Sheet } from '@/ui/Sheet'
import { SheetFoot } from './SheetFoot'
import { HatFields, plainTitle, type Hat } from './StaffFields'
import type { Staff } from './ShiftRibbon'
import { first, useDays } from './words'

/** What was made: a link for somebody new, or none for somebody who can already sign in. */
export interface Made {
  name: string
  phone: string
  token: string | null
  expiresAt: Date | null
}

/** Someone new on the team. It ends with their joining link, ready to be scanned or sent. */
export function InviteSheet({ open, onClose, staff }: { open: boolean; onClose: () => void; staff: Staff[] }) {
  const { t } = useDays()
  const [made, setMade] = useState<Made | null>(null)
  const close = () => {
    onClose()
    setTimeout(() => setMade(null), 300)
  }
  return (
    <Sheet open={open} onClose={close} kind="side" title={made ? t(`${first(made.name)} is on the team`, `${first(made.name)} टीम में हैं`) : t('Add someone to the team', 'टीम में किसी को जोड़ें')}>
      {made ? <JoinLink made={made} onDone={close} /> : <InviteForm staff={staff} onMade={setMade} />}
    </Sheet>
  )
}

function InviteForm({ staff, onMade }: { staff: Staff[]; onMade: (m: Made) => void }) {
  const api = useApi()
  const { t } = useDays()
  const [{ name, phone, hat }, setWho, sent] = useDraft<{ name: string; phone: string; hat: Hat }>('invite', { name: '', phone: '', hat: { role: 'guard', title: '', skills: [], shift: 'A', post: '' } })
  const invite = useOnce(api.team.invite.mutationOptions(), { touch: ['team'], feel: 'yes', onDone: (m) => { sent(); onMade(m) } })
  const digits = phone.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '')
  const noSkill = hat.role === 'technician' && !hat.skills.length
  const ready = name.trim().length > 1 && digits.length === 10 && !noSkill
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (ready) void invite.run({ ...hat, title: hat.title || (hat.role === 'technician' ? plainTitle(hat) : ''), name, phone: digits }) }}>
      <Field label={t('Full name', 'पूरा नाम')}><Input value={name} onChange={(e) => setWho({ name: e.target.value, phone, hat })} autoComplete="off" autoCapitalize="words" autoFocus /></Field>
      <Field label={t('Mobile number', 'मोबाइल नंबर')} hint={t('They sign in with this number.', 'वे इसी नंबर से साइन इन करेंगे।')}><PhoneInput value={phone} onChange={(e) => setWho({ name, phone: e.target.value, hat })} autoComplete="off" /></Field>
      <HatFields value={hat} onChange={(next) => setWho({ name, phone, hat: next })} staff={staff} />
      <SheetFoot>
        <Button type="submit" size="l" full busy={invite.busy} disabled={!ready}>{noSkill && name && digits.length === 10 ? t('Choose at least one skill', 'कम से कम एक हुनर चुनें') : t('Add to the team', 'टीम में जोड़ें')}</Button>
      </SheetFoot>
    </form>
  )
}

/** The joining link. Whoever is standing beside you scans it; anyone else gets it on WhatsApp. */
export function JoinLink({ made, onDone }: { made: Made; onDone: () => void }) {
  const society = useSociety()
  const { t, dated } = useDays()
  const name = first(made.name)
  if (!made.token)
    return (
      <div className="space-y-5 pb-2">
        <div className="flex items-start gap-3.5 rounded-card bg-go-soft p-4 text-go-text">
          <CheckCircle size={26} weight="fill" className="mt-0.5 shrink-0" aria-hidden />
          <p className="font-[600]">{t(`${name} already uses the app with ${fmtPhone(made.phone)}, so no link is needed. The new role is waiting under Switch role in their account.`, `${name} पहले से ${fmtPhone(made.phone)} से ऐप चलाते हैं, इसलिए लिंक की ज़रूरत नहीं। नई भूमिका उनके अकाउंट में "भूमिका बदलें" में मिलेगी।`)}</p>
        </div>
        <Button size="l" full onClick={onDone}>{t('Done', 'हो गया')}</Button>
      </div>
    )
  const link = `${window.location.origin}/join/${made.token}`
  const text = `नमस्ते ${name}, आपको ${society.name} की टीम में जोड़ा गया है। अपने फ़ोन पर यह लिंक खोलें।\n\nHello ${name}, you have been added to the team at ${society.name}. Open this link on your phone to join:\n${link}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast(t('Link copied', 'लिंक कॉपी हो गया'), { tone: 'good' })
    } catch {
      toast(t('Press and hold the link to copy it.', 'कॉपी करने के लिए लिंक को दबाकर रखें।'))
    }
  }
  return (
    <div className="space-y-5 pb-2">
      <div className="flex flex-col items-center gap-3 rounded-card bg-card p-5 text-center shadow-[inset_0_0_0_1px_var(--line)]">
        <Qr text={link} size={176} label={t(`Joining link for ${made.name}`, `${made.name} का जुड़ने का लिंक`)} />
        <p className="max-w-[30ch] font-[600]">{t(`${name} can scan this with the phone's camera to join.`, `${name} इसे फ़ोन के कैमरे से स्कैन करके जुड़ें।`)}</p>
      </div>
      <a href={`https://wa.me/91${made.phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="flex min-h-14 items-center justify-center gap-2.5 rounded-2xl bg-go px-5 text-[1.0625rem] font-[640] text-white enamelled active:translate-y-px">
        <WhatsappLogo size={24} weight="bold" aria-hidden />{t(`Send to ${fmtPhone(made.phone)}`, `${fmtPhone(made.phone)} पर भेजें`)}
      </a>
      <div className="flex items-center gap-2 rounded-control bg-slab py-1.5 pl-4 pr-1.5">
        <p className="min-w-0 flex-1 select-all truncate t-label text-ink-2">{link}</p>
        <Button size="s" tone="line" icon={Copy} onClick={() => void copy()}>{t('Copy', 'कॉपी')}</Button>
      </div>
      <p className="text-center t-label text-ink-2">{t(`It opens once, for one person, until ${made.expiresAt ? fmtDate(made.expiresAt, { weekday: true, year: false }) : ''}.`, `यह एक ही बार, एक ही व्यक्ति के लिए, ${made.expiresAt ? dated(fmtDate(made.expiresAt, { year: false })) : ''} तक खुलेगा।`)}</p>
      <Button size="l" tone="slab" full onClick={onDone}>{t('Done', 'हो गया')}</Button>
    </div>
  )
}
export const roleWord = (role: keyof typeof roleInfo, lang: 'en' | 'hi') => (lang === 'hi' ? roleInfo[role].labelHi : roleInfo[role].label)
