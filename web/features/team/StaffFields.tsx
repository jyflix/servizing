import { Calculator, ClipboardText, Headset, Key, ShieldCheck, Wrench, type Icon } from '@phosphor-icons/react'
import { useRef } from 'react'
import { SKILLS, type Skill } from '@shared/catalog'
import type { Shift } from '@shared/duty'
import { roleInfo, STAFF_ROLES, type StaffRole } from '@shared/roles'
import { useSociety } from '@/app/me'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { arrowKeys, tabStop } from '@/lib/keys'
import { Chips, Choice, Field, Input } from '@/ui/Form'
import { patchStyle } from './Days'
import type { Staff } from './ShiftRibbon'
import { hoursShort, SHIFT_ORDER, shiftFace, skillWord, useDays } from './words'

export interface Hat {
  role: StaffRole
  title: string
  skills: Skill[]
  shift: Shift
  post: string
}
const roleIcon: Record<StaffRole, Icon> = { guard: ShieldCheck, technician: Wrench, supervisor: ClipboardText, helpdesk: Headset, accountant: Calculator, admin: Key }

/** What to call them when nobody has typed a title. */
export const plainTitle = (h: Hat): string => (h.role === 'technician' && h.skills[0] ? SKILLS[h.skills[0]].en : roleInfo[h.role].label)

/** What somebody does, when and where: the same questions for a new person and for a change. */
export function HatFields({ value: v, onChange, staff, fixedRole }: { value: Hat; onChange: (next: Hat) => void; staff: Staff[]; fixedRole?: boolean }) {
  const society = useSociety()
  const { t, pick, lang } = useDays()
  const set = (part: Partial<Hat>) => onChange({ ...v, ...part })
  // Title, skills and post belong to the work. Another role starts without them, and going back finds them again.
  const worn = useRef(new Map<StaffRole, Hat>())
  const wear = (role: StaffRole) => {
    worn.current.set(v.role, v)
    onChange({ title: '', skills: [], post: '', ...worn.current.get(role), role, shift: v.shift })
  }
  const used = staff.filter((p) => p.role === v.role && p.post).map((p) => p.post)
  const posts = [...new Set([...(v.role === 'guard' ? society.gates : v.role === 'technician' ? [] : ['Office']), ...used])].slice(0, 6)
  return (
    <>
      <Field label={t('What they do', 'क्या काम करते हैं')} hint={roleInfo[v.role].about}>
        <Choice
          label={t('What they do', 'क्या काम करते हैं')}
          value={v.role}
          onChange={wear}
          options={STAFF_ROLES.map((r) => ({ value: r, label: lang === 'hi' ? roleInfo[r].labelHi : roleInfo[r].label, icon: roleIcon[r], disabled: fixedRole && r !== v.role }))}
        />
      </Field>
      {v.role === 'technician' && (
        <Field label={t('Skills', 'हुनर')} hint={t('Jobs of these kinds are offered to them first.', 'इन कामों के लिए पहले इन्हें चुना जाएगा।')}>
          <Chips<Skill> label={t('Skills', 'हुनर')} value={v.skills} onChange={(s) => set({ skills: v.skills.includes(s) ? v.skills.filter((x) => x !== s) : [...v.skills, s] })} options={(Object.keys(SKILLS) as Skill[]).map((s) => ({ value: s, label: pick(skillWord(s)) }))} />
        </Field>
      )}
      <Field label={t('Normal shift', 'आम शिफ्ट')}>
        <div role="radiogroup" aria-label={t('Normal shift', 'आम शिफ्ट')} onKeyDown={arrowKeys} className="grid grid-cols-2 gap-2">
          {SHIFT_ORDER.map((s, i) => {
            const f = shiftFace[s]
            const on = v.shift === s
            return (
              <button key={s} type="button" role="radio" aria-checked={on} tabIndex={tabStop(on, i, true)} aria-label={`${pick(f)}, ${hoursShort(s, lang)}`} onClick={() => { haptic('tap'); set({ shift: s }) }} className={cx('flex min-h-14 items-center gap-3 rounded-control bg-card p-2 pr-3 text-left transition-transform duration-100 active:scale-[0.98]', on ? 'shadow-[inset_0_0_0_2.5px_var(--enamel-text)]' : 'shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}>
                <span className="grid size-10 shrink-0 place-items-center rounded-[0.6rem]" style={patchStyle(s)}><f.icon size={21} weight="fill" aria-hidden /></span>
                <span className="min-w-0 leading-tight"><span className="block font-[640]">{pick(f)}</span><span className="block t-small text-ink-3">{hoursShort(s, lang)}</span></span>
              </button>
            )
          })}
        </div>
      </Field>
      <Field label={t('Where they stand', 'कहां रहते हैं')} optional>
        {posts.length > 0 && <Chips className="mb-2.5" label={t('Post', 'जगह')} value={v.post} onChange={(p) => set({ post: v.post === p ? '' : p })} options={posts.map((p) => ({ value: p, label: p }))} />}
        <Input value={v.post} onChange={(e) => set({ post: e.target.value })} maxLength={40} placeholder={v.role === 'guard' ? t('A gate or a tower', 'गेट या टावर') : ''} autoComplete="off" />
      </Field>
      <Field label={t('Title', 'पद')} optional>
        <Input value={v.title} onChange={(e) => set({ title: e.target.value })} maxLength={60} placeholder={plainTitle(v)} autoComplete="off" />
      </Field>
    </>
  )
}
