import { useQuery } from '@tanstack/react-query'
import { useId, useMemo, useState } from 'react'
import { phone as phoneRule } from '@shared/forms'
import { addDays, addMonths, fmtDate, fmtWeekday, istDay } from '@shared/time'
import { ApiProvider, useAct, useApi } from '@/lib/api'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'
import { Await, Skeleton } from '@/ui/Feedback'
import { Chips, Field, Input, PhoneInput, Select, useFields } from '@/ui/Form'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import type { Handover } from './words'

export interface Place {
  id: string
  name: string
}

/** Puts a flat on its way, or changes the date and the owner of one that already is. */
export function PlanSheet({ open, onClose, editing, societies, start }: { open: boolean; onClose: () => void; editing: Handover | null; /** Head office chooses among these. Null inside one society. */ societies: Place[] | null; start?: string | null }) {
  const id = useId()
  const [busy, setBusy] = useState(false)
  // The buttons stay in view however long the form gets, so they stand outside it and name it.
  const footer = (
    <div className={editing ? '' : 'grid grid-cols-2 gap-2.5'}>
      {!editing && <Button type="submit" form={id} value={NEXT} tone="slab" size="l" busy={busy}>Save, and the next</Button>}
      <Button type="submit" form={id} size="l" full busy={busy}>Save</Button>
    </div>
  )
  return (
    <Sheet open={open} onClose={onClose} title={editing ? `Handing over ${editing.unit}` : 'Plan a handover'} sub={editing ? undefined : 'The checklist starts by itself, ninety days before the keys.'} width={520} footer={footer}>
      <PlanForm key={editing?.id ?? 'new'} id={id} editing={editing} societies={societies} start={start ?? null} onBusy={setBusy} onClose={onClose} />
    </Sheet>
  )
}
const NEXT = 'next'

function PlanForm({ id, editing: h, societies, start, onBusy, onClose }: { id: string; editing: Handover | null; societies: Place[] | null; start: string | null; onBusy: (busy: boolean) => void; onClose: () => void }) {
  const api = useApi()
  const today = istDay()
  const [society, setSociety] = useState(h?.societyId ?? start ?? (societies?.length === 1 ? societies[0]!.id : ''))
  const [flat, setFlat] = useState<{ id: string; label: string } | null>(h ? { id: h.unitId, label: h.unit } : null)
  const f = useFields({ ownerName: h?.ownerName ?? '', ownerPhone: h?.ownerPhone ?? '', possessionOn: h?.possessionOn ?? '' })
  const [tried, setTried] = useState(false)
  const save = useAct(api.org.saveHandover.mutationOptions(), { touch: ['org'], feel: 'yes', quiet: true })
  const badPhone = f.v.ownerPhone.trim() !== '' && !phoneRule.safeParse(f.v.ownerPhone).success
  const bad = { flat: !flat, name: f.v.ownerName.trim().length < 2, phone: badPhone, day: !f.v.possessionOn }
  const soon = [{ value: addDays(today, 7), label: 'In a week' }, { value: `${addMonths(today.slice(0, 7), 1)}-01`, label: 'First of next month' }, { value: addDays(today, 90), label: 'In 90 days' }]
  const submit = async (more: boolean) => {
    setTried(true)
    if (Object.values(bad).some(Boolean)) return
    onBusy(true)
    const out = await save.run({ id: h?.id, unitId: flat!.id, ownerName: f.v.ownerName.trim(), ownerPhone: f.v.ownerPhone, possessionOn: f.v.possessionOn, note: h?.note ?? '' })
    onBusy(false)
    if (!out) return
    toast(h ? `Saved for ${out.unit}` : `${out.unit} is planned for ${fmtDate(out.possessionOn)}`, { tone: 'good' })
    if (!more) return onClose()
    // The next family usually comes from the same list, with the same day.
    setFlat(null)
    f.reset({ ownerName: '', ownerPhone: '', possessionOn: f.v.possessionOn })
    setTried(false)
  }
  return (
    <form id={id} className="space-y-4 pb-2" onSubmit={(e) => { e.preventDefault(); if (!save.busy) void submit((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === NEXT) }}>
      {societies && !h && societies.length > 1 && (
        <Field label="Society">
          <Select value={society} onChange={(e) => { setSociety(e.target.value); setFlat(null) }}>
            <option value="" disabled>Choose</option>
            {societies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
      )}
      {!h && (!societies || society) && (
        societies ? <ApiProvider key={society} societyId={society}><FlatField flat={flat} onPick={setFlat} error={tried && bad.flat} /></ApiProvider> : <FlatField flat={flat} onPick={setFlat} error={tried && bad.flat} />
      )}
      <Field label="Owner" error={tried && bad.name ? "Enter the owner's name." : null}><Input {...f.bind('ownerName')} maxLength={80} autoComplete="off" /></Field>
      <Field label="Mobile number" optional error={tried && bad.phone ? 'Enter a 10-digit mobile number.' : null}><PhoneInput {...f.bind('ownerPhone')} /></Field>
      <Field label="Day the keys are given" error={tried && bad.day ? 'Pick a date.' : null} hint={f.v.possessionOn ? fmtWeekday(f.v.possessionOn) : undefined}>
        <Input type="date" {...f.bind('possessionOn')} />
      </Field>
      {!h && <Chips label="Day the keys are given" value={f.v.possessionOn} onChange={(d) => f.set('possessionOn', d)} options={soon} className="-mt-1.5" />}
      {save.error && <p role="alert" className="rounded-control bg-stop-soft p-3.5 t-label text-stop-text">{save.error}</p>}
    </form>
  )
}

/** A flat by its number. Empty ones come first, because those are the ones being handed over. */
function FlatField({ flat, onPick, error }: { flat: { id: string; label: string } | null; onPick: (f: { id: string; label: string } | null) => void; error: boolean }) {
  const api = useApi()
  const q = useQuery(api.people.flats.queryOptions(undefined, { staleTime: 60_000 }))
  const [text, setText] = useState('')
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const found = useMemo(() => {
    const want = plain(text)
    return (q.data ?? []).filter((u) => plain(u.label).includes(want)).sort((a, b) => Number(a.occupancy !== 'vacant') - Number(b.occupancy !== 'vacant')).slice(0, 10)
  }, [q.data, text])
  if (flat)
    return (
      <div>
        <p className="mb-1.5 t-label">Flat</p>
        <div className="flex items-center justify-between"><Plate label={flat.label} size="l" /><Button size="s" tone="ghost" onClick={() => onPick(null)}>Another flat</Button></div>
      </div>
    )
  return (
    <div>
      <Field label="Flat" error={error ? 'Choose the flat.' : null}><Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type its number, such as A 304" autoComplete="off" autoCapitalize="characters" /></Field>
      <div className="mt-2.5 min-h-11">
        <Await query={q} skeleton={<Skeleton className="h-11" />}>
          {() => (found.length ? (
            <ul className="flex flex-wrap gap-2">
              {found.map((u) => (
                <li key={u.id}>
                  <button type="button" onClick={() => onPick({ id: u.id, label: u.label })} aria-label={`${u.label}, ${u.occupancy === 'vacant' ? 'empty' : 'lived in'}`} className="flex min-h-11 items-center rounded-lg px-1 active:scale-95"><Plate label={u.label} className={u.occupancy === 'vacant' ? '' : 'opacity-60'} /></button>
                </li>
              ))}
            </ul>
          ) : <p className="py-2.5 t-label text-ink-2">No flat with that number.</p>)}
        </Await>
      </div>
    </div>
  )
}
