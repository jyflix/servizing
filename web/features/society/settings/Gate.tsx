import { Plus, Trash } from '@phosphor-icons/react'
import { Button, IconButton } from '@/ui/Button'
import { Chips, Field, Input, Select, Switch } from '@/ui/Form'
import { Group, Part, useDraft, useSave, type Saved } from './frame'

export const minutesWord = (m: number): string => (!m ? 'Never' : m < 60 ? `${m} minutes` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m === 60 ? '1 hour' : `${m / 60} hours`)

/** How the gate treats people. The guards' phones follow at once. */
export function Gate({ saved: { settings: s } }: { saved: Saved }) {
  const d = useDraft({ ringSeconds: s.gate.ringSeconds, gates: s.gate.gates, overstay: s.gate.overstay, childExit: s.features.childExit })
  const save = useSave({ ...s, gate: { ...s.gate, gates: d.from.gates } }, d.undo)
  const { v, set } = d
  const stay = (kind: keyof typeof v.overstay, label: string) => (
    <Field label={label}>
      <Select value={v.overstay[kind]} onChange={(e) => set('overstay', { ...v.overstay, [kind]: Number(e.target.value) })}>
        {[...new Set([0, 15, 30, 45, 60, 90, 120, 180, 240, 480, v.overstay[kind]])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m ? `After ${minutesWord(m)}` : 'Never'}</option>)}
      </Select>
    </Field>
  )
  return (
    <Group
      title="The gate"
      line="How long a flat is rung, and when the guard is told that a visitor should have left. The guards' phones follow at once."
      dirty={d.dirty} busy={save.busy} error={save.error}
      onUndo={() => { d.undo(); save.reset() }}
      onSave={() => save.run({ gate: { ...s.gate, ringSeconds: v.ringSeconds, gates: v.gates, overstay: v.overstay }, ...(d.changed('childExit') ? { features: { ...s.features, childExit: v.childExit } } : {}) })}
    >
      <Part title="A flat rings for" note="After that the guard can ring again, phone them, or let the visitor in and write down why.">
        <Chips label="Seconds" value={String(v.ringSeconds)} onChange={(x) => set('ringSeconds', Number(x))} options={[...new Set([30, 45, 60, 90, 120, v.ringSeconds])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: `${n} seconds` }))} />
      </Part>
      <Part title="Gates" note="Guards choose where they stand from this list. The first one is the usual one.">
        <ul className="space-y-2.5">
          {v.gates.map((g, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="min-w-0 flex-1"><Input aria-label={`Gate ${i + 1}`} value={g} maxLength={40} onChange={(e) => set('gates', v.gates.map((x, k) => (k === i ? e.target.value : x)))} /></span>
              <IconButton icon={Trash} className="text-ink-3" label={`Remove ${g || 'this gate'}`} disabled={v.gates.length < 2} onClick={() => set('gates', v.gates.filter((_, k) => k !== i))} />
            </li>
          ))}
        </ul>
        {v.gates.length < 12 && <Button tone="slab" size="s" icon={Plus} onClick={() => set('gates', [...v.gates, ''])}>Add a gate</Button>}
      </Part>
      <Part title="Still inside" note="A visitor who stays longer than this is marked for the guard. Guests are never marked.">
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(11rem,1fr))]">
          {stay('delivery', 'Deliveries')}
          {stay('cab', 'Cabs')}
          {stay('service', 'Service visits')}
        </div>
      </Part>
      <div className="card px-4 py-1.5">
        <Switch checked={v.childExit} onChange={(x) => set('childExit', x)} label="Ask a parent before a child goes out alone" sub="The guard rings the flat, and the child waits for the answer" />
      </div>
    </Group>
  )
}
