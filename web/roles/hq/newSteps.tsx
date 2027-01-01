import { ArrowsClockwise, CheckCircle, Copy, Plus, Trash, WarningCircle } from '@phosphor-icons/react'
import { useMemo, type ReactNode } from 'react'
import { TREES, type TreeId } from '@shared/catalog'
import { fmtPhone } from '@shared/format'
import { count, plural } from '@shared/money'
import { STATES } from '@shared/states'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { arrowKeys } from '@/lib/keys'
import { Button } from '@/ui/Button'
import { Chips, Choice, Field, Input, PhoneInput, Select } from '@/ui/Form'
import { Plate } from '@/ui/Plate'
import { codesFor, copyTower, dropTower, flatsIn, flatsOf, labelOf, LAYOUTS, MOST, type Draft, type Problems, type TowerDraft } from './draft'
import { useKnownPhone } from './InviteAdmin'
import { NumberStep } from './NumberStep'
import { TreePicker } from './TreePicker'
import { kinds } from './words'

export interface StepProps {
  d: Draft
  set: (change: Partial<Draft> | ((d: Draft) => Draft)) => void
  /** The words for a field that is wrong, once it is time to say so. */
  bad: (key: string) => string | null
  taken: { codes: Record<string, string>; names: string[]; trees: Partial<Record<TreeId, string>> }
}

export function PlaceStep({ d, set, bad, taken }: StepProps) {
  const free = useMemo(() => codesFor(d.name, taken.codes), [d.name, taken.codes])
  const name = (value: string) => set({ name: value, ...(d.codeTyped ? {} : { code: codesFor(value, taken.codes)[0] ?? '' }) })
  const others = free.filter((c) => c !== d.code).slice(0, 3)
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
        <Field label="Name" error={bad('name')} hint={taken.names.includes(d.name.trim().toLowerCase()) ? 'You already run a society with this name.' : undefined}>
          <Input value={d.name} onChange={(e) => name(e.target.value)} maxLength={80} autoComplete="off" autoFocus={!d.name} />
        </Field>
        <Field label="Code">
          <Input value={d.code} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3), codeTyped: true })} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-invalid={Boolean(bad('code')) || undefined} aria-describedby="code-note" className="text-center text-lg font-[760] tracking-[0.12em]" />
        </Field>
        <div id="code-note" className="col-span-2 -mt-1.5 min-h-5 t-small" aria-live="polite">
          {bad('code') ? <p className="text-stop-text">{bad('code')}</p> : <p className="text-ink-3">{d.code.length === 3 ? <>On every bill, such as <span className="font-[640] text-ink-2">{d.code}/26-27/00001</span>. It cannot change later.</> : 'Three letters for bills and receipts.'}</p>}
          {others.length > 0 && (bad('code') || d.codeTyped) && (
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-ink-2">Free:</span>
              {others.map((c) => (
                <button key={c} type="button" onClick={() => set({ code: c, codeTyped: true })} className="min-h-9 rounded-lg bg-slab px-2.5 font-[680] tracking-[0.06em] hover:bg-slab-2">{c}</button>
              ))}
            </p>
          )}
        </div>
      </div>

      <Field label="Way of living" hint={kinds[d.kind].about}>
        <Choice label="Way of living" columns={3} least="5.6rem" value={d.kind} onChange={(kind) => set({ kind })} options={(Object.keys(kinds) as (keyof typeof kinds)[]).map((k) => ({ value: k, label: kinds[k].short, icon: kinds[k].icon }))} />
      </Field>

      <Field label="Tree" error={bad('tree')} hint={d.tree && taken.trees[d.tree] ? `${taken.trees[d.tree]} stands under ${TREES[d.tree].name} too. Another tree is easier to tell apart.` : undefined}>
        <TreePicker value={d.tree} onChange={(tree) => set({ tree })} taken={taken.trees} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="City" error={bad('city')}><Input value={d.city} onChange={(e) => set({ city: e.target.value })} maxLength={60} autoComplete="off" /></Field>
        <Field label="State" error={bad('state')}>
          <Select value={d.state} onChange={(e) => set({ state: e.target.value })}>
            <option value="" disabled>Choose</option>
            {STATES.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3">
        <Field label="Address" optional><Input value={d.address} onChange={(e) => set({ address: e.target.value })} maxLength={200} autoComplete="off" /></Field>
        <Field label="PIN code" optional error={bad('pincode')}><Input value={d.pincode} onChange={(e) => set({ pincode: e.target.value.trim().slice(0, 7) })} inputMode="numeric" autoComplete="off" className="t-num" /></Field>
      </div>
    </div>
  )
}

export function TowersStep({ d, set, bad, trouble }: StepProps & { trouble: (id: number) => boolean }) {
  const t = d.towers.find((x) => x.id === d.at) ?? d.towers[0]!
  const change = (part: Partial<TowerDraft>) => set((now) => ({ ...now, towers: now.towers.map((x) => (x.id === t.id ? { ...x, ...part } : x)) }))
  const alike = d.towers.every((x) => x.floors === t.floors && x.perFloor === t.perFloor && x.layout === t.layout && x.area === t.area)
  const total = flatsOf(d)
  const custom = !(LAYOUTS as readonly string[]).includes(t.layout)
  return (
    <div className="space-y-5">
      <Field label="How many towers" className="flex items-center justify-between gap-4 [&>div:first-child]:mb-0">
        <div className="w-[11.5rem]">
          <NumberStep label="Towers" value={d.towers.length} max={MOST.towers} onChange={(n) => set((now) => {
            const want = Math.min(MOST.towers, Math.max(1, n ?? 1))
            const from = now.towers.find((x) => x.id === now.at) ?? now.towers[0]!
            return want > now.towers.length ? copyTower(now, from, want - now.towers.length) : now.towers.slice(want).reduce((acc, x) => dropTower(acc, x.id), now)
          })} />
        </div>
      </Field>

      <div>
        <div role="tablist" aria-label="Tower" onKeyDown={arrowKeys} className="scroll-x -mx-4 flex gap-1.5 px-4 pb-1 pt-1 min-[900px]:-mx-1 min-[900px]:flex-wrap min-[900px]:px-1">
          {d.towers.map((x) => {
            const on = x.id === t.id
            return (
              <button key={x.id} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => { haptic('tap'); set({ at: x.id }) }} className={cx('relative flex h-14 min-w-[4.25rem] shrink-0 flex-col items-center justify-center rounded-2xl px-3 transition-[transform,background-color] duration-100 active:scale-95', on ? 'bg-ink text-paper' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab/60')}>
                <span className="max-w-24 truncate text-lg font-[760] leading-tight [font-stretch:92%]">{x.name.trim() || '?'}</span>
                <span className={cx('text-[0.75rem] leading-none t-num', on ? 'opacity-75' : 'text-ink-3')}>{x.floors ?? '?'} × {x.perFloor ?? '?'}</span>
                {trouble(x.id) && <WarningCircle size={20} weight="fill" className="absolute -right-1 -top-1 rounded-full bg-card text-stop-text" aria-label="Needs attention" />}
              </button>
            )
          })}
          {d.towers.length < MOST.towers && (
            <button type="button" aria-label={`Add a tower like ${t.name}`} title={`Another like ${t.name}`} onClick={() => { haptic('light'); set((now) => copyTower(now, t)) }} className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl text-enamel-text shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab active:scale-95">
              <Plus size={22} weight="bold" />
            </button>
          )}
        </div>

        <div className="mt-3 space-y-4 rounded-card bg-card p-4 shadow-[inset_0_0_0_1px_var(--line)]" role="tabpanel" aria-label={`Tower ${t.name}`}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-4">
            <Field label="Floors" error={bad(`${t.id}.floors`)}><NumberStep label="floors" value={t.floors} max={MOST.floors} onChange={(floors) => change({ floors })} /></Field>
            <Field label="Flats on a floor" error={bad(`${t.id}.perFloor`)}><NumberStep label="flats on a floor" value={t.perFloor} max={MOST.perFloor} onChange={(perFloor) => change({ perFloor })} /></Field>
            <Field label="Tower name" error={bad(`${t.id}.name`)}><Input value={t.name} onChange={(e) => change({ name: e.target.value })} maxLength={14} autoComplete="off" className="font-[680]" /></Field>
            <Field label="Area of a flat" error={bad(`${t.id}.area`)}>
              <Input value={t.area ?? ''} onChange={(e) => { const digits = e.target.value.replace(/\D/g, '').slice(0, 6); change({ area: digits ? Number(digits) : null }) }} inputMode="numeric" autoComplete="off" className="font-[680] t-num" end={<span className="pr-2.5 t-small text-ink-3">sq ft</span>} />
            </Field>
          </div>
          <Field label="Kind of flat" error={bad(`${t.id}.layout`)}>
            <Chips label="Kind of flat" className="!gap-1.5 [&>button]:px-3" value={custom ? 'other' : t.layout} onChange={(layout) => change({ layout: layout === 'other' ? '' : layout })} options={[...LAYOUTS.map((l) => ({ value: l as string, label: l })), { value: 'other', label: 'Other' }]} />
            {custom && <Input aria-label="Kind of flat" value={t.layout} onChange={(e) => change({ layout: e.target.value })} maxLength={20} placeholder="Such as 3 BHK with study" className="mt-2" />}
          </Field>
          {flatsIn(t) > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-line pt-3.5 t-label" aria-live="polite">
              <Plate label={labelOf(t, 1, 1)} size="s" />
              <span className="text-ink-2">to</span>
              <Plate label={labelOf(t, Math.min(t.floors!, MOST.floors), Math.min(t.perFloor!, MOST.perFloor))} size="s" />
              <span className="ml-auto font-[680] t-num">{plural(flatsIn(t), 'flat')}</span>
            </div>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <Button size="s" tone="ghost" icon={Copy} disabled={d.towers.length >= MOST.towers} onClick={() => set((now) => copyTower(now, t))}>Another like {t.name.trim() || 'this'}</Button>
          {d.towers.length > 1 && !alike && <Button size="s" tone="ghost" icon={ArrowsClockwise} onClick={() => set((now) => ({ ...now, towers: now.towers.map((x) => ({ ...t, id: x.id, name: x.name })) }))}>Make all of them like {t.name.trim() || 'this'}</Button>}
          {d.towers.length > 1 && <Button size="s" tone="ghost" icon={Trash} className="!text-stop-text" onClick={() => set((now) => dropTower(now, t.id))}>Remove</Button>}
        </div>
      </div>
      {bad('total') && <p role="alert" className="rounded-control bg-stop-soft p-3.5 t-label text-stop-text">{bad('total')}</p>}
      <p className="sr-only" aria-live="polite">{plural(total, 'flat')} in {plural(d.towers.length, 'tower')}</p>
    </div>
  )
}

export function AdminStep({ d, set, bad }: StepProps) {
  const known = useKnownPhone(d.adminPhone)
  return (
    <div className="space-y-5">
      <p className="text-ink-2">The person who will run it from day to day: staff, bills, complaints and notices. You can add another later.</p>
      <Field label="Mobile number" error={bad('adminPhone')} hint={known ? `${known.name} already runs ${known.runs.join(' and ')}, and gets this one as well.` : 'Their joining link is for this number.'}>
        <PhoneInput value={d.adminPhone} onChange={(e) => set({ adminPhone: e.target.value })} autoFocus={!d.adminPhone} />
      </Field>
      <Field label="Name" error={bad('adminName')}>
        <Input value={d.adminName} onChange={(e) => set({ adminName: e.target.value })} maxLength={80} autoComplete="off" placeholder={known?.name} />
      </Field>
      {known && !d.adminName.trim() && <Button size="s" tone="slab" onClick={() => set({ adminName: known.name })}>Use {known.name}</Button>}
    </div>
  )
}

/** Everything once more before it is made, each part one tap from being changed. */
export function CheckStep({ d, go, wrong }: { d: Draft; go: (step: 0 | 1 | 2) => void; wrong: [Problems, Problems, Problems] }) {
  const same = d.towers.every((t) => t.floors === d.towers[0]!.floors && t.perFloor === d.towers[0]!.perFloor && t.layout === d.towers[0]!.layout && t.area === d.towers[0]!.area)
  const list = same && d.towers.length > 2 ? [{ ...d.towers[0]!, name: `${d.towers[0]!.name.trim()} to ${d.towers[d.towers.length - 1]!.name.trim()}` }] : d.towers
  const part = (step: 0 | 1 | 2, title: string, body: ReactNode) => (
    <section className="py-4 first:pt-0">
      <div className="flex items-center justify-between gap-3">
        <h3 className="t-label text-ink-2">{title}</h3>
        <button type="button" onClick={() => go(step)} className="min-h-9 rounded-lg px-2 t-label font-[640] text-enamel-text hover:bg-slab">Change</button>
      </div>
      {body}
      {Object.keys(wrong[step]).length > 0 && <p className="mt-1.5 flex items-center gap-1.5 t-label text-stop-text"><WarningCircle size={18} weight="fill" aria-hidden />Something here still needs putting right.</p>}
    </section>
  )
  return (
    <div className="divide-y divide-line">
      {part(0, 'The place', (
        <>
          <p className="t-heading">{d.name.trim() || 'No name yet'} <span className="ml-1 rounded-md bg-slab px-1.5 py-0.5 t-label tracking-[0.06em]">{d.code || '?'}</span></p>
          <p className="mt-0.5 text-ink-2">{[d.address.trim(), d.city.trim(), d.state, d.pincode].filter(Boolean).join(', ')}</p>
          <p className="mt-0.5 text-ink-2">{kinds[d.kind].label}, under {d.tree ? `${TREES[d.tree].name} trees` : 'no tree yet'}</p>
        </>
      ))}
      {part(1, `${plural(flatsOf(d), 'flat')} in ${plural(d.towers.length, 'tower')}`, (
        <ul className="mt-1 max-h-56 space-y-1.5 overflow-y-auto">
          {list.map((t) => (
            <li key={t.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-[680]">{t.name.trim() || '?'}</span>
              <span className="text-ink-2">{plural(t.floors ?? 0, 'floor')}, {t.perFloor} on each. {t.layout || 'Flats'}{t.area ? `, ${count(t.area)} sq ft` : ''}</span>
            </li>
          ))}
        </ul>
      ))}
      {part(2, 'The admin', <p><span className="font-[680]">{d.adminName.trim() || 'Nobody yet'}</span>{d.adminPhone && <span className="ml-2 text-ink-2 t-num">+91 {fmtPhone(d.adminPhone.replace(/\D/g, '').slice(-10))}</span>}</p>)}
      <section className="py-4">
        <h3 className="t-label text-ink-2">Made for you at the same time</h3>
        <ul className="mt-2 space-y-1.5">
          {['Every flat, numbered and ready for its family', kinds[d.kind].about, 'Patrol points at the gate, each lobby, the pump room and the parking', "House rules for bills, with the state's limit on late charges"].map((x) => (
            <li key={x} className="flex gap-2.5 text-ink-2"><CheckCircle size={20} weight="duotone" className="mt-0.5 shrink-0 text-go-text" aria-hidden />{x}</li>
          ))}
        </ul>
        <p className="mt-3 t-small text-ink-3">The admin can change all of that. Only the code and the number of flats stay as they are.</p>
      </section>
    </div>
  )
}
