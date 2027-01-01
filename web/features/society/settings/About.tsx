import { TREES, type TreeId } from '@shared/catalog'
import { lateInterestCap, STATES } from '@shared/states'
import { fmtDate } from '@shared/time'
import { useMe } from '@/app/me'
import { useAct, useApi, type In } from '@/lib/api'
import { cx } from '@/lib/cx'
import { Choice, Field, Input, Select, Textarea } from '@/ui/Form'
import { Facts } from '@/ui/Surface'
import { Changes, Group, useDraft, useKeep, type Saved } from './frame'

const kinds = { family: 'Family living', senior: 'Senior living', premium: 'Premium homes' } as const

/** The society's name and address. Head office keeps these; everybody else can read them. */
export function About({ saved }: { saved: Saved }) {
  const me = useMe()
  return me.can('org.manage') ? <Edit saved={saved} /> : <Read saved={saved} />
}

function Read({ saved: { society: s } }: { saved: Saved }) {
  return (
    <div>
      <h2 className="t-title max-[899px]:hidden">The society</h2>
      <p className="max-w-[60ch] text-ink-2 min-[900px]:mt-1.5">Printed on every bill and receipt. Head office keeps these, so ask them when something is wrong.</p>
      <Facts
        className="mt-6 max-w-lg"
        items={[
          ['Name', s.name], ['Short code', s.code], ['Kind', kinds[s.kind]], ['Tree', TREES[s.tree as TreeId]?.name], ['Address', s.address], ['City', `${s.city}${s.pincode ? ` ${s.pincode}` : ''}`], ['State', s.state], ['Open since', s.liveOn && fmtDate(s.liveOn, { year: true })],
        ]}
      />
    </div>
  )
}

type Details = Omit<In['org']['updateSociety'], 'societyId'>
const labels: Record<string, string> = { name: 'Name', kind: 'Kind', tree: 'Tree', city: 'City', state: 'State', address: 'Address', pincode: 'PIN code' }

function Edit({ saved: { society: s, settings } }: { saved: Saved }) {
  const api = useApi()
  const d = useDraft({ name: s.name, kind: s.kind, tree: s.tree as TreeId, address: s.address, city: s.city, state: s.state, pincode: s.pincode })
  const keep = useKeep()
  const save = useAct(api.org.updateSociety.mutationOptions(), {
    touch: ['society', 'me', 'org'], quiet: true, feel: 'yes', done: 'Saved',
    always: (_, { societyId: _id, ...changed }) => {
      keep((now) => ({ ...now, society: { ...now.society, ...changed } }))
      d.undo()
    },
  })
  const { v, set } = d
  const say = (key: string, value: string) => (key === 'kind' ? kinds[value as keyof typeof kinds] : key === 'tree' ? TREES[value as TreeId].name : value || 'none')
  const keys = (Object.keys(v) as (keyof typeof v)[]).filter((k) => d.changed(k))
  const lower = lateInterestCap(v.state) < settings.billing.lateMonthlyPct
  return (
    <Group
      title="The society"
      line="Its name and address are printed on every bill and receipt. Only head office can change them."
      dirty={d.dirty} busy={save.busy} error={save.error}
      onUndo={() => { d.undo(); save.reset() }}
      onSave={() => save.run({ societyId: s.id, ...(Object.fromEntries(keys.map((k) => [k, v[k]])) as Details) })}
      review={
        keys.some((k) => k !== 'tree' && k !== 'kind')
          ? {
              title: 'Change what is printed on bills?', yes: 'Save the change',
              body: (
                <>
                  <Changes list={keys.map((k) => ({ label: labels[k]!, from: say(k, s[k]), to: say(k, v[k]) }))} />
                  <p className="mt-3 text-ink-2">Bills and receipts show the new details from now on, the old ones as well.</p>
                  {lower && <p className="mt-3 rounded-control bg-bay-soft p-3.5 text-bay-text t-label">Late interest comes down to {lateInterestCap(v.state)}% a month, the most allowed in {v.state}.</p>}
                </>
              ),
            }
          : null
      }
    >
      <div className="grid gap-4 @min-[28rem]:grid-cols-2">
        <Field label="Name"><Input value={v.name} maxLength={80} onChange={(e) => set('name', e.target.value)} /></Field>
        <div><p className="mb-1.5 t-label">Short code</p><p className="flex h-[3.125rem] items-center rounded-control bg-slab px-4 font-[620]">{s.code}</p><p className="mt-1.5 t-small text-ink-3">Part of every bill number, so it stays</p></div>
        <Field label="Address" className="@min-[28rem]:col-span-2"><Textarea value={v.address} rows={2} maxLength={200} onChange={(e) => set('address', e.target.value)} className="!min-h-16" /></Field>
        <Field label="City"><Input value={v.city} maxLength={60} onChange={(e) => set('city', e.target.value)} /></Field>
        <Field label="PIN code"><Input value={v.pincode} inputMode="numeric" maxLength={6} onChange={(e) => set('pincode', e.target.value.replace(/\D/g, ''))} className="t-num" /></Field>
        <Field label="State"><Select value={v.state} onChange={(e) => set('state', e.target.value)}>{!STATES.includes(v.state as never) && <option value={v.state}>{v.state || 'Choose'}</option>}{STATES.map((x) => <option key={x}>{x}</option>)}</Select></Field>
      </div>
      <Field label="Kind of living"><Choice label="Kind of living" columns={3} least="5.6rem" value={v.kind} onChange={(k) => set('kind', k)} options={(Object.keys(kinds) as (keyof typeof kinds)[]).map((k) => ({ value: k, label: kinds[k] }))} /></Field>
      <div>
        <p className="mb-2 t-label">Its tree, which gives the society its colour</p>
        <div role="radiogroup" aria-label="Tree" className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(4.75rem,1fr))]">
          {(Object.keys(TREES) as TreeId[]).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={v.tree === t} onClick={() => set('tree', t)} className={cx('flex flex-col items-center gap-1.5 rounded-control px-1 py-2.5 t-small transition-transform active:scale-95', v.tree === t ? 'bg-enamel-soft text-enamel-text shadow-[inset_0_0_0_2.5px_var(--enamel-text)]' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}>
              <span className="grid size-8 place-items-center rounded-full" style={{ background: TREES[t].leaf }} aria-hidden><span className="size-4 rounded-full" style={{ background: TREES[t].bloom }} /></span>
              {TREES[t].name}
            </button>
          ))}
        </div>
      </div>
    </Group>
  )
}
