import { ArrowDown, ArrowUp, Plus, X } from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { rupees } from '@shared/money'
import { Plan } from '@/art/Plans'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { Button, IconButton } from '@/ui/Button'
import { Chips, Choice, Field, Input, MoneyInput, Select, Stepper, Switch } from '@/ui/Form'
import { ActionBar } from '@/ui/Page'
import { useDraft } from '@/lib/draft'
import { lengthWords, placeKinds, type Place } from './words'
import { inWords, wrongWith } from './placeWords'

type Kind = Place['kind']
type Values = Pick<Place, 'name' | 'kind' | 'place' | 'capacity' | 'shared' | 'slotMinutes' | 'opensAt' | 'closesAt' | 'pricePaise' | 'weeklyLimit' | 'advanceDays' | 'needsApproval' | 'rules'>
const blank: Values = { name: '', kind: 'badminton', place: '', capacity: 1, shared: false, slotMinutes: 60, opensAt: '06:00', closesAt: '22:00', pricePaise: 0, weeklyLimit: 4, advanceDays: 7, needsApproval: false, rules: [] }
/** What each kind of place usually needs, so a new one starts close to right. */
const usual: Partial<Record<Kind, Partial<Values>>> = {
  pool: { shared: true, capacity: 25, closesAt: '21:00' }, gym: { shared: true, capacity: 15, opensAt: '05:00' }, yoga: { shared: true, capacity: 20, opensAt: '05:30', closesAt: '09:30' }, library: { shared: true, capacity: 20, opensAt: '09:00', closesAt: '20:00', slotMinutes: 120 },
  hall: { slotMinutes: 240, opensAt: '10:00', needsApproval: true, advanceDays: 60, weeklyLimit: 1 }, clubhouse: { slotMinutes: 240, opensAt: '10:00', needsApproval: true, advanceDays: 60, weeklyLimit: 1 }, bbq: { slotMinutes: 180, opensAt: '16:00', advanceDays: 30, weeklyLimit: 1 },
  guest_room: { slotMinutes: 1440, opensAt: '12:00', closesAt: '11:00', needsApproval: true, advanceDays: 30, weeklyLimit: 3 }, theatre: { slotMinutes: 180, opensAt: '10:00', closesAt: '23:00', advanceDays: 14, weeklyLimit: 2 }, table_tennis: { capacity: 2 },
}
const lengths = [30, 45, 60, 90, 120, 180, 240, 1440]
const english = (en: string) => en

/** The terms of one place. The sentence at the top changes with every setting, because that is what residents will hold the office to. */
export function PlaceForm({ place, nextSort, onSaved, onCancel }: { place: Place | null; nextSort: number; onSaved: (id: string) => void; onCancel: () => void }) {
  const api = useApi()
  const first: Values = place ? { name: place.name, kind: place.kind, place: place.place, capacity: place.capacity, shared: place.shared, slotMinutes: place.slotMinutes, opensAt: place.opensAt, closesAt: place.closesAt, pricePaise: place.pricePaise, weeklyLimit: place.weeklyLimit, advanceDays: place.advanceDays, needsApproval: place.needsApproval, rules: place.rules } : blank
  // Only what was touched is held here. What a colleague saves meanwhile shows up at once, and is not put back to what it was.
  const [{ touched, rule, paid: asked }, keep, clear] = useDraft(`place ${place?.id ?? 'new'}`, { touched: {} as Partial<Values>, rule: '', paid: null as boolean | null })
  const v: Values = { ...first, ...touched }
  const paid = asked ?? first.pricePaise > 0
  const cache = useQueryClient()
  const set = (change: Partial<Values>) => keep({ touched: { ...touched, ...change } })
  const setRule = (text: string) => keep({ rule: text })
  const wide = useWide()
  const save = useAct(api.amenities.save.mutationOptions(), { touch: ['amenities'], feel: 'yes', done: place ? 'Saved. New bookings follow these terms.' : `${v.name} can be booked now.` })
  const wrong = wrongWith(v) ?? (paid && !v.pricePaise ? 'Set the price' : null)
  const changed = JSON.stringify(v) !== JSON.stringify(first) || paid !== first.pricePaise > 0
  const pickKind = (kind: Kind) => set(place ? { kind } : { ...blank, ...usual[kind], kind, name: v.name && v.name !== placeKinds[v.kind] ? v.name : placeKinds[kind], place: v.place, pricePaise: v.pricePaise, rules: v.rules })
  const addRule = () => {
    if (!rule.trim() || v.rules.length >= 12) return
    set({ rules: [...v.rules, rule.trim()] })
    setRule('')
  }
  const move = (i: number, by: number) => {
    const next = [...v.rules]
    const [r] = next.splice(i, 1)
    next.splice(i + by, 0, r!)
    set({ rules: next })
  }
  const [busy, setBusy] = useState(false)
  const latest = useRef({ touched, rule, paid: asked })
  latest.current = { touched, rule, paid: asked }
  const submit = async () => {
    if (wrong || busy) return
    const sent = latest.current
    setBusy(true)
    const rules = rule.trim() ? [...v.rules, rule.trim()] : v.rules
    // The order in the list is kept: leaving it out would send this place to the top.
    const out = await save.run({ ...v, rules, id: place?.id, sort: nextSort })
    // It stays as typed until the list has come back, so nothing flickers to the old terms in between.
    if (out) await cache.invalidateQueries({ queryKey: [['amenities']] })
    setBusy(false)
    if (!out) return
    // What has been typed meanwhile was not in it, and is still to be saved.
    const { current: after } = latest
    if (place) keep({ touched: Object.fromEntries(Object.entries(after.touched).filter(([k, x]) => x !== sent.touched[k as keyof Values])), rule: after.rule === sent.rule ? '' : after.rule, paid: after.paid === sent.paid ? null : after.paid })
    else clear()
    if (!save.left()) onSaved(out.id)
  }

  return (
    // A new one goes out as it stands, and the page then turns to the place itself.
    <form inert={busy && !place} className="@container min-w-0 space-y-7" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <div className="card overflow-hidden @min-[38rem]:grid @min-[38rem]:grid-cols-[15rem_minmax(0,1fr)]">
        <Plan kind={v.kind} className="h-36 w-full @min-[38rem]:h-full" />
        <div className="p-5">
          <p className="t-heading">{v.name || 'A new place'}</p>
          <p className="mt-1.5 leading-relaxed text-ink-2" aria-live="polite">{inWords(v)}</p>
        </div>
      </div>
      {!place && (
        <Field label="What is it?">
          <div className="grid grid-cols-3 gap-2.5 @min-[34rem]:grid-cols-5 @min-[50rem]:grid-cols-7" role="radiogroup" aria-label="Kind of place">
            {(Object.keys(placeKinds) as Kind[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={v.kind === k} onClick={() => pickKind(k)} className={cx('overflow-hidden rounded-xl pb-1.5 text-center transition-transform active:scale-95 t-small', v.kind === k ? 'bg-enamel font-[680] text-white shadow-[0_0_0_2.5px_var(--enamel-text)]' : 'bg-card shadow-[inset_0_0_0_1px_var(--line)]')}>
                <Plan kind={k} className="mb-1.5 block aspect-[8/5] w-full" />{placeKinds[k]}
              </button>
            ))}
          </div>
        </Field>
      )}
      <div className="grid gap-5 @min-[34rem]:grid-cols-2">
        <Field label="Name"><Input value={v.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} autoComplete="off" /></Field>
        <Field label="Where it is" optional><Input value={v.place} maxLength={80} onChange={(e) => set({ place: e.target.value })} placeholder="Clubhouse, first floor" autoComplete="off" /></Field>
      </div>
      <div className="grid grid-cols-2 gap-5 @min-[34rem]:grid-cols-3">
        <Field label="Opens"><Input type="time" value={v.opensAt} onChange={(e) => set({ opensAt: e.target.value })} /></Field>
        <Field label="Closes"><Input type="time" value={v.closesAt} onChange={(e) => set({ closesAt: e.target.value })} /></Field>
        <Field label="One booking is" className="max-[639px]:col-span-2">
          <Select value={v.slotMinutes} onChange={(e) => set({ slotMinutes: Number(e.target.value) })}>
            {[...new Set([...lengths, v.slotMinutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{lengthWords(m, english)}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Who has it during that time?">
        <Choice label="Shared or not" value={v.shared ? 'shared' : 'own'} onChange={(x) => set({ shared: x === 'shared', capacity: x === 'shared' ? Math.max(v.capacity, 10) : 1 })} options={[{ value: 'own', label: 'One flat to itself', sub: 'A court, a hall, a room' }, { value: 'shared', label: 'Everyone together', sub: 'A pool, a gym, a class' }]} />
        <div className="mt-4 flex items-center justify-between gap-4">
          <span className="font-[600]">{v.shared ? 'How many people fit' : 'How many are there'}<span className="block font-[450] text-ink-3 t-small">{v.shared ? 'Counted by heads, not by flats' : 'With two tables, two flats can book the same hour'}</span></span>
          {v.shared ? <Input inputMode="numeric" aria-label="How many people fit" value={v.capacity ? String(v.capacity) : ''} onChange={(e) => set({ capacity: Math.min(2000, Number(e.target.value.replace(/\D/g, ''))) })} className="!w-28 text-center text-lg font-[700]" /> : <Stepper label="How many" value={v.capacity} onChange={(capacity) => set({ capacity })} max={20} />}
        </div>
      </Field>
      <Field label="Price for one booking" hint={v.pricePaise ? 'Goes on the flat’s next bill. GST is added there if the society charges it.' : undefined}>
        <div className="flex flex-wrap items-center gap-3">
          <Chips label="Price" value={paid ? 'paid' : 'free'} onChange={(x) => keep({ paid: x === 'paid', ...(x === 'free' && { touched: { ...touched, pricePaise: 0 } }) })} options={[{ value: 'free', label: 'Free' }, { value: 'paid', label: 'Paid' }]} />
          {paid && <div className="w-40"><MoneyInput aria-label="Price in rupees" value={v.pricePaise || null} autoFocus={!v.pricePaise} onChange={(paise) => set({ pricePaise: Math.min(1_00_000_00, paise ?? 0) })} /></div>}
        </div>
      </Field>
      <div className="card divide-y divide-line px-4">
        <Setting title="A flat can book" sub={v.weeklyLimit ? 'times in a week, Monday to Sunday' : 'as often as it likes'}><Stepper label="Bookings a week" value={v.weeklyLimit} min={0} max={50} onChange={(weeklyLimit) => set({ weeklyLimit })} /></Setting>
        <Setting title="Opens for booking" sub={v.advanceDays ? 'days ahead' : 'on the day itself'}><Stepper label="Days ahead" value={v.advanceDays} min={0} max={365} onChange={(advanceDays) => set({ advanceDays })} /></Setting>
        <Switch checked={v.needsApproval} onChange={(needsApproval) => set({ needsApproval })} label="The office confirms each booking" sub={v.pricePaise ? `Until then the ${rupees(v.pricePaise)} is not charged` : 'The time is held while they wait'} />
      </div>
      <Field label="Rules people should know" hint={v.rules.length >= 12 ? 'Twelve is the most.' : undefined}>
        {v.rules.length > 0 && (
          <ol className="ruled card mb-3 overflow-clip">
            {v.rules.map((r, i) => (
              <li key={`${i}${r}`} className="flex items-center gap-1 py-1 pl-4 pr-1.5">
                <span className="min-w-0 flex-1 py-1.5 leading-snug [overflow-wrap:anywhere]">{r}</span>
                {/* Under a thumb there is room for two: moving one up is moving the other down. */}
                <IconButton icon={ArrowUp} label="Move up" size={wide ? 36 : 44} disabled={i === 0} onClick={() => move(i, -1)} className="text-ink-3" />
                {wide && <IconButton icon={ArrowDown} label="Move down" size={36} disabled={i === v.rules.length - 1} onClick={() => move(i, 1)} className="text-ink-3" />}
                <IconButton icon={X} label={`Remove: ${r}`} size={wide ? 36 : 44} onClick={() => set({ rules: v.rules.filter((_, k) => k !== i) })} className="text-ink-3" />
              </li>
            ))}
          </ol>
        )}
        {v.rules.length < 12 && (
          <div className="flex gap-2">
            <div className="min-w-0 flex-1"><Input value={rule} maxLength={160} onChange={(e) => setRule(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addRule() } }} placeholder="Non-marking shoes only" aria-label="A new rule" /></div>
            <Button tone="slab" icon={Plus} disabled={!rule.trim()} onClick={addRule}>Add</Button>
          </div>
        )}
      </Field>
      {(!place || changed || rule.trim()) && (
        <ActionBar className="min-[900px]:!sticky min-[900px]:!bottom-0 min-[900px]:!bg-paper min-[900px]:!py-4">
          <div className="flex gap-3">
            <Button tone="slab" onClick={() => { clear(); if (!place) onCancel() }}>{place ? 'Undo' : 'Cancel'}</Button>
            <Button type="submit" className="flex-1 min-[900px]:max-w-sm" tone={wrong ? 'slab' : 'enamel'} disabled={Boolean(wrong)} busy={busy}>{wrong ?? (place ? 'Save the changes' : 'Open it for booking')}</Button>
          </div>
        </ActionBar>
      )}
    </form>
  )
}

const Setting = ({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-4 py-3"><span className="min-w-0"><span className="block font-[600]">{title}</span><span className="block text-ink-2 t-small">{sub}</span></span>{children}</div>
)
