import { useQuery } from '@tanstack/react-query'
import type { TreeId } from '@shared/catalog'
import { STATES } from '@shared/states'
import { ApiProvider, useAct, useApi, type In } from '@/lib/api'
import { Button } from '@/ui/Button'
import { Await } from '@/ui/Feedback'
import { Field, Input, Select, useFields } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import type { Society } from './measures'
import { TreePicker } from './TreePicker'
import { useTaken } from './taken'

type Change = In['org']['updateSociety']

/** Puts right a name, an address or a tree. The code and the flats stay as they are, because bills and plates carry them. */
export function EditSociety({ society, open, onClose }: { society: Society; open: boolean; onClose: () => void }) {
  const api = useApi()
  const save = useAct(api.org.updateSociety.mutationOptions(), { touch: ['org'], done: 'Saved', onDone: onClose })
  const taken = useTaken(society.id)
  return (
    <Sheet careful open={open} onClose={onClose} kind="side" title={society.name} sub={`Code ${society.code}. The code and the flats cannot change once bills carry them.`} width={500}>
      {/* The address is only told inside the society, so this one question is asked there. */}
      <ApiProvider societyId={society.id}>
        <Load>{(now) => <Fields now={now} society={society} taken={taken.trees} busy={save.busy} onSave={(c) => void save.run(c)} />}</Load>
      </ApiProvider>
    </Sheet>
  )
}

interface Now {
  address: string
  pincode: string
  state: string
  city: string
}
function Load({ children }: { children: (now: Now) => React.ReactNode }) {
  const api = useApi()
  const q = useQuery(api.society.settings.queryOptions())
  return <Await query={q}>{(s) => children(s.society)}</Await>
}

function Fields({ now, society, taken, busy, onSave }: { now: Now; society: Society; taken: Partial<Record<TreeId, string>>; busy: boolean; onSave: (c: Change) => void }) {
  const f = useFields({ name: society.name, tree: society.tree as TreeId, city: now.city, state: now.state, address: now.address, pincode: now.pincode })
  const pinWrong = f.v.pincode !== '' && !/^\d{6}$/.test(f.v.pincode)
  const ready = f.v.name.trim() && f.v.city.trim() && !pinWrong
  return (
    <form className="space-y-4 pb-2" onSubmit={(e) => { e.preventDefault(); if (ready) onSave({ societyId: society.id, ...f.v, state: f.v.state as Change['state'] }) }}>
      <Field label="Name" error={f.v.name.trim() ? null : "Enter the society's name."}><Input {...f.bind('name')} maxLength={80} /></Field>
      <Field label="Tree"><TreePicker value={f.v.tree} onChange={(t) => f.set('tree', t)} taken={taken} /></Field>
      <Field label="Address"><Input {...f.bind('address')} maxLength={200} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="City" error={f.v.city.trim() ? null : 'Enter the city.'}><Input {...f.bind('city')} maxLength={60} /></Field>
        <Field label="PIN code" error={pinWrong ? 'A PIN code has six digits.' : null}><Input {...f.bind('pincode')} inputMode="numeric" maxLength={6} /></Field>
      </div>
      <Field label="State" hint="Decides the most that can be charged on late bills."><Select {...f.bind('state')}>{!(STATES as readonly string[]).includes(f.v.state) && <option value={f.v.state}>Choose</option>}{STATES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
      <Button type="submit" size="l" full busy={busy} disabled={!ready}>Save</Button>
    </form>
  )
}
