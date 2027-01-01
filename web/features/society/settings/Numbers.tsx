import { Plus, Trash } from '@phosphor-icons/react'
import { Button, IconButton } from '@/ui/Button'
import { Field, Input } from '@/ui/Form'
import { Group, Part, useDraft, useSave, type Saved } from './frame'

/** Everyone a resident may have to call. */
export function Numbers({ saved: { settings: s } }: { saved: Saved }) {
  const d = useDraft({ helpdesk: s.helpdesk.phone, hours: s.helpdesk.hours, gate: s.gate.phone, emergency: s.emergency })
  const save = useSave({ ...s, emergency: d.from.emergency }, d.undo)
  const { v, set } = d
  const edit = (i: number, part: Partial<(typeof v.emergency)[number]>) => set('emergency', v.emergency.map((e, k) => (k === i ? { ...e, ...part } : e)))
  return (
    <Group
      title="Phone numbers"
      line="Residents see these in the app, and the SOS page dials them."
      dirty={d.dirty} busy={save.busy} error={save.error}
      onUndo={() => { d.undo(); save.reset() }}
      onSave={() => save.run({ helpdesk: { ...s.helpdesk, phone: v.helpdesk, hours: v.hours }, gate: { ...s.gate, phone: v.gate }, emergency: v.emergency })}
    >
      <div className="grid gap-4 @min-[28rem]:grid-cols-2">
        <Field label="Helpdesk" hint="A mobile, or a landline with its STD code"><Input type="tel" inputMode="tel" autoComplete="off" value={v.helpdesk} onChange={(e) => set('helpdesk', e.target.value)} /></Field>
        <Field label="When somebody answers it" hint="As residents should read it: 8 am to 8 pm"><Input value={v.hours} maxLength={60} autoComplete="off" onChange={(e) => set('hours', e.target.value)} /></Field>
        <Field label="Main gate" hint="For residents who want to talk to the guard"><Input type="tel" inputMode="tel" autoComplete="off" value={v.gate} onChange={(e) => set('gate', e.target.value)} /></Field>
      </div>
      <Part title="In an emergency" note="Shown in this order. The SOS page has the main gate and the first three, so put the ones that matter most at the top. Whoever says what is wrong gets the number that fits first: the lift company, or the fire brigade.">
        <ul className="space-y-2.5">
          {v.emergency.map((e, i) => (
            // Where there is no room for both, the number goes below its name. Ten digits cut off at the end are of no use to anybody.
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 @max-[22rem]:pb-2 @min-[22rem]:grid-cols-[minmax(0,1fr)_minmax(9.5rem,0.9fr)_auto]">
              <span className="@max-[22rem]:col-span-2"><Input aria-label={`Name of number ${i + 1}`} value={e.label} maxLength={40} onChange={(x) => edit(i, { label: x.target.value })} placeholder="City hospital" /></span>
              <Input aria-label={`Number for ${e.label || 'this name'}`} type="tel" inputMode="tel" value={e.phone} onChange={(x) => edit(i, { phone: x.target.value })} className="t-num" />
              <IconButton icon={Trash} className="text-ink-3" label={`Remove ${e.label || 'this number'}`} disabled={v.emergency.length < 2} onClick={() => set('emergency', v.emergency.filter((_, k) => k !== i))} />
            </li>
          ))}
        </ul>
        {v.emergency.length < 12 && <Button tone="slab" size="s" icon={Plus} onClick={() => set('emergency', [...v.emergency, { label: '', phone: '' }])}>Add a number</Button>}
      </Part>
    </Group>
  )
}
