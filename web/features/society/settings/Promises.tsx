import { Trash } from '@phosphor-icons/react'
import { CATEGORIES, SLA } from '@shared/catalog'
import { plural } from '@shared/money'
import type { Priority } from '@shared/tickets'
import { categoryIcon } from '@/features/tickets/face'
import { IconButton } from '@/ui/Button'
import { Field, Select } from '@/ui/Form'
import { Changes, Group, Part, useDraft, useSave, type Saved } from './frame'

type Sla = Saved['settings']['helpdesk']['sla']

/** The clock only runs from 8 am to 8 pm, so a working day is twelve hours of it. */
const DAY = 720
export function promiseWord(min: number): string {
  if (min < 60) return `${min} minutes`
  if (min < DAY) return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : plural(min / 60, 'hour')
  const days = min / DAY
  return Number.isInteger(days) ? plural(days, 'working day') : `${Math.round(days * 10) / 10} working days`
}
const usual = { respond: SLA.normal.respond, resolve: SLA.normal.resolve }
const ANSWER = [30, 60, 120, 240, 480, 720]
const FIX = [240, 480, 720, 1440, 2160, 3600, 5040, 7200, 10_080, 14_400]
const USUAL: { priority: Priority; name: string; such: string }[] = [
  { priority: 'emergency', name: 'Emergency', such: 'somebody stuck in a lift, sparking, a burst pipe' },
  { priority: 'high', name: 'Urgent', such: 'no water, no power, a blocked toilet' },
  { priority: 'normal', name: 'Everything else', such: 'a dripping tap, a fan, a stuck window' },
  { priority: 'low', name: 'Small things', such: 'peeling paint, a loose tile' },
]
const hours = (h: number) => (h % 24 ? `${h} hours` : plural(h / 24, 'day'))

/** What residents are told when they complain, and what the crew's clock counts down. */
export function Promises({ saved: { settings: s } }: { saved: Saved }) {
  const d = useDraft({ sla: s.helpdesk.sla, autoCloseHours: s.helpdesk.autoCloseHours, reopenDays: s.helpdesk.reopenDays })
  const save = useSave(d.undo)
  const { v, set } = d
  const own = CATEGORIES.filter((c) => v.sla[c.id])
  const others = CATEGORIES.filter((c) => !v.sla[c.id])
  const give = (id: string, part: Partial<Sla[string]> = {}) => {
    const next = { ...(v.sla[id] ?? usual), ...part }
    // Nothing can be promised as fixed before anybody has answered.
    set('sla', { ...v.sla, [id]: { respond: Math.min(next.respond, next.resolve), resolve: next.resolve } })
  }
  const say = (x: Sla[string] | undefined) => (x ? `answered in ${promiseWord(x.respond)}, fixed in ${promiseWord(x.resolve)}` : 'the usual times')
  const changes = [
    ...CATEGORIES.filter((c) => JSON.stringify(v.sla[c.id]) !== JSON.stringify(s.helpdesk.sla[c.id])).map((c) => ({ label: c.en, from: say(s.helpdesk.sla[c.id]), to: say(v.sla[c.id]) })),
    ...(d.changed('autoCloseHours') ? [{ label: 'Closes by itself', from: `after ${hours(s.helpdesk.autoCloseHours)}`, to: `after ${hours(v.autoCloseHours)}` }] : []),
    ...(d.changed('reopenDays') ? [{ label: 'Can be reopened', from: `for ${plural(s.helpdesk.reopenDays, 'day')}`, to: `for ${plural(v.reopenDays, 'day')}` }] : []),
  ]
  const options = (list: number[], now: number, word: (m: number) => string) => [...new Set([...list, now])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{word(m)}</option>)
  return (
    <Group
      title="Promises on complaints"
      line="The time a resident is promised on the day they complain. The crew works to the same clock, and the supervisor and you hear when it is missed."
      dirty={d.dirty} busy={save.busy} error={save.error}
      onUndo={() => { d.undo(); save.reset() }}
      onSave={() => save.run({ helpdesk: { ...s.helpdesk, sla: v.sla, autoCloseHours: v.autoCloseHours, reopenDays: v.reopenDays } })}
      review={{ title: 'Change what residents are promised?', yes: 'Save the change', body: <><Changes list={changes} /><p className="mt-3 text-ink-2">New complaints get the new times. The ones already open keep the promise they were given.</p></> }}
    >
      <Part title="The usual times" note="The same in every society the builder runs.">
        <table className="w-full border-collapse">
          <thead><tr className="text-left t-small text-ink-3"><th className="pb-2 pr-3 font-[600]">Complaint</th><th className="pb-2 pr-3 font-[600]">Somebody answers</th><th className="pb-2 font-[600]">It is fixed</th></tr></thead>
          <tbody>
            {USUAL.map((u) => (
              <tr key={u.priority} className="border-t border-line align-top">
                <td className="py-2.5 pr-3"><span className="font-[620]">{u.name}</span><span className="block t-small text-ink-2">{u.such}</span></td>
                <td className="py-2.5 pr-3 t-num">{promiseWord(SLA[u.priority].respond)}</td>
                <td className="py-2.5 t-num">{promiseWord(SLA[u.priority].resolve)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="t-small text-ink-2">Emergencies and urgent ones count day and night. The others count from 8 am to 8 pm, so a tap that drips at night is not late by breakfast.</p>
      </Part>
      <Part title="Kinds with their own times" note={own.length ? 'In place of the usual times. Emergencies and urgent ones keep theirs.' : 'None yet. Damp in a wall takes longer than a bulb, for example.'}>
        {own.length > 0 && (
          <ul className="ruled">
            {own.map((c) => {
              const I = categoryIcon(c.id)
              const x = v.sla[c.id]!
              return (
                <li key={c.id} className="grid grid-cols-[1fr_1fr_auto] items-end gap-x-2.5 gap-y-2 py-3 min-[620px]:grid-cols-[minmax(0,1fr)_10.5rem_11.5rem_auto]">
                  <span className="col-span-3 flex items-center gap-2.5 font-[620] min-[620px]:col-span-1 min-[620px]:min-h-11"><I size={20} weight="duotone" className="shrink-0 text-ink-3" aria-hidden />{c.en}</span>
                  <Field label="Answered within"><Select value={x.respond} onChange={(e) => give(c.id, { respond: Number(e.target.value) })} className="!h-11">{options(ANSWER, x.respond, promiseWord)}</Select></Field>
                  <Field label="Fixed within"><Select value={x.resolve} onChange={(e) => give(c.id, { resolve: Number(e.target.value) })} className="!h-11">{options(FIX, x.resolve, promiseWord)}</Select></Field>
                  <IconButton icon={Trash} label={`${c.en}: back to the usual times`} className="text-ink-3" onClick={() => { const { [c.id]: _gone, ...rest } = v.sla; set('sla', rest) }} />
                </li>
              )
            })}
          </ul>
        )}
        {others.length > 0 && (
          <Select aria-label="Give a kind its own times" value="" onChange={(e) => e.target.value && give(e.target.value)} className="max-w-xs font-[620]">
            <option value="">Give a kind its own times</option>
            {others.map((c) => <option key={c.id} value={c.id}>{c.en}</option>)}
          </Select>
        )}
      </Part>
      <Part title="After the repair">
        <div className="grid gap-4 min-[560px]:grid-cols-2">
          <Field label="Closes by itself after" hint="When the resident does not say whether it is fixed"><Select value={v.autoCloseHours} onChange={(e) => set('autoCloseHours', Number(e.target.value))}>{options([12, 24, 48, 72, 96, 120, 168, 240], v.autoCloseHours, hours)}</Select></Field>
          <Field label="Can be reopened for" hint="With one tap, on the same complaint"><Select value={v.reopenDays} onChange={(e) => set('reopenDays', Number(e.target.value))}>{options([1, 2, 3, 5, 7, 10, 14, 21, 30], v.reopenDays, (n) => plural(n, 'day'))}</Select></Field>
        </div>
      </Part>
    </Group>
  )
}
