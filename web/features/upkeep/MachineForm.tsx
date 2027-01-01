import { useQuery } from '@tanstack/react-query'
import { useId, useMemo, useState } from 'react'
import type { AssetKind } from '@shared/upkeep'
import { istDay } from '@shared/time'
import { useKeptFields } from '@/features/people/fields'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { arrowKeys, tabStop } from '@/lib/keys'
import { Button } from '@/ui/Button'
import { Field, Input, Select, Textarea } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { useRegister } from './known'
import { MachinePicture } from './machineArt'
import { SheetFoot } from './SheetFoot'
import { KINDS, useUpkeepWords, type Detail } from './words'

/** Adding a machine, or putting its details right. The kind, the name and the place are enough; the rest can wait for the papers. */
export function MachineForm({ open, machine, onClose, onSaved }: { open: boolean; machine?: Detail; onClose: () => void; onSaved: (id: string) => void }) {
  const { t } = useUpkeepWords()
  const [round, setRound] = useState(0)
  const [was, setWas] = useState(open)
  if (open !== was) {
    setWas(open)
    if (open) setRound(round + 1)
  }
  return (
    <Sheet careful={Boolean(machine)} open={open} onClose={onClose} kind="side" width={560} title={machine ? t('Change the details', 'जानकारी बदलें') : t('Add a machine', 'मशीन जोड़ें')}>
      <Form key={round} machine={machine} onSaved={onSaved} />
    </Sheet>
  )
}

const example: Record<AssetKind, string> = { lift: 'Lift A1', dg: 'Generator 1', pump: 'Water pump 1', stp: 'Sewage plant', wtp: 'Water softener', transformer: 'Transformer', panel: 'Main electrical panel', fire: 'Fire pump', pool: 'Pool filter', cctv: 'Cameras and recorder', gate: 'Main gate barrier', solar: 'Solar panels', hvac: 'Clubhouse air conditioner', other: 'Water cooler' }

function Form({ machine: m, onSaved }: { machine?: Detail; onSaved: (id: string) => void }) {
  const api = useApi()
  const { t, kind: kindWord } = useUpkeepWords()
  const places = useId()
  const f = useKeptFields(`machine-${m?.id ?? 'new'}`, { kind: (m?.kind ?? null) as AssetKind | null, name: m?.name ?? '', place: m?.place ?? '', make: m?.make ?? '', model: m?.model ?? '', serial: m?.serial ?? '', installedOn: m?.installedOn ?? '', warrantyTill: m?.warrantyTill ?? '', vendorId: m?.vendorId ?? '', code: m?.code ?? '', note: m?.note ?? '' }, Boolean(m))
  const { machines } = useRegister()
  const vendors = useQuery(api.assets.vendors.queryOptions())
  const known = useMemo(() => [...new Set(machines.map((x) => x.place).filter(Boolean))].sort(), [machines])
  const save = useAct(api.assets.save.mutationOptions(), { touch: ['assets', 'society'], feel: 'yes', done: (r) => (m ? t('Saved', 'सेव हो गया') : t(`Added. Its code is ${r.code}.`, `जोड़ दी। कोड ${r.code} है।`)), always: () => f.sent(), onDone: (r) => onSaved(r.id) })
  const { v } = f
  const { kind } = v
  const missing = !kind ? t('Choose what it is', 'क्या है, चुनें') : !v.name.trim() ? t('Give it a name', 'नाम लिखें') : null
  return (
    <form
      className="space-y-6 pb-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (missing || save.busy || !kind) return
        void save.run({ ...v, id: m?.id, kind, installedOn: v.installedOn || null, warrantyTill: v.warrantyTill || null, vendorId: v.vendorId || null })
      }}
    >
      <Field label={t('What is it?', 'क्या है?')}>
        <div role="radiogroup" aria-label={t('Kind of machine', 'मशीन की तरह')} onKeyDown={arrowKeys} className="grid grid-cols-[repeat(auto-fill,minmax(min(6.25rem,100%),1fr))] gap-2">
          {KINDS.map((k, i) => {
            const on = kind === k
            return (
              <button key={k} type="button" role="radio" aria-checked={on} tabIndex={tabStop(on, i, kind !== null)} onClick={() => f.set('kind', k)} className={cx('flex min-h-[5.25rem] flex-col items-center justify-end gap-1 rounded-control px-1 pb-2 pt-2.5 text-center transition-[box-shadow,background-color] duration-100', on ? 'bg-enamel-soft text-enamel-text shadow-[inset_0_0_0_2.5px_var(--enamel-text)]' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab/60')}>
                <MachinePicture kind={k} height={36} className="max-w-full" />
                <span className="line-clamp-2 text-[0.8125rem] font-[600] leading-[1.15]">{kindWord(k)}</span>
              </button>
            )
          })}
        </div>
      </Field>
      <div className="grid gap-4 min-[520px]:grid-cols-2">
        <Field label={t('Name', 'नाम')}><Input {...f.bind('name')} maxLength={60} autoComplete="off" placeholder={kind ? example[kind] : undefined} /></Field>
        <Field label={t('Where it stands', 'कहां लगी है')}>
          <Input {...f.bind('place')} maxLength={80} autoComplete="off" list={places} placeholder="Pump room" />
        </Field>
        <datalist id={places}>{known.map((p) => <option key={p} value={p}>{p}</option>)}</datalist>
      </div>
      <Field label={t('Who looks after it', 'देखरेख कौन करता है')}>
        <Select {...f.bind('vendorId')}>
          <option value="">{t('Our own crew', 'हमारी टीम')}</option>
          {vendors.data?.items.map((x) => <option key={x.id} value={x.id}>{x.name}, {x.service.toLowerCase()}</option>)}
        </Select>
      </Field>
      <fieldset className="space-y-4 border-t border-line pt-5">
        <legend className="sr-only">{t('From its papers', 'कागज़ से')}</legend>
        <p className="text-ink-2 t-label">{t('From its papers, when you have them at hand', 'कागज़ हाथ में हों तो')}</p>
        <div className="grid gap-4 min-[520px]:grid-cols-2">
          <Field label={t('Make', 'कंपनी')}><Input {...f.bind('make')} maxLength={60} autoComplete="off" /></Field>
          <Field label={t('Model', 'मॉडल')}><Input {...f.bind('model')} maxLength={60} autoComplete="off" /></Field>
          <Field label={t('Serial number', 'सीरियल नंबर')}><Input {...f.bind('serial')} maxLength={60} autoComplete="off" className="t-num" /></Field>
          <Field label={t('Code on its plate', 'प्लेट का कोड')} hint={m ? undefined : t('Left empty, it gets the next free one.', 'खाली छोड़ें तो अगला कोड अपने आप मिलेगा।')}><Input {...f.bind('code')} onChange={(e) => f.set('code', e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} maxLength={20} autoComplete="off" autoCapitalize="characters" placeholder={kind ? `${kind.toUpperCase()}-1` : undefined} className="t-num" /></Field>
          <Field label={t('In use since', 'कब से चल रही है')}><Input type="date" {...f.bind('installedOn')} max={istDay()} /></Field>
          <Field label={t('Warranty till', 'वारंटी कब तक')}><Input type="date" {...f.bind('warrantyTill')} min={v.installedOn || undefined} /></Field>
        </div>
        <Field label={t('Note', 'नोट')}><Textarea {...f.bind('note')} rows={2} maxLength={300} /></Field>
      </fieldset>
      <SheetFoot>
        <Button type="submit" size="l" full tone={missing ? 'slab' : 'enamel'} busy={save.busy} disabled={Boolean(missing)}>{missing ?? (m ? t('Save', 'सेव करें') : t('Add it', 'जोड़ें'))}</Button>
      </SheetFoot>
    </form>
  )
}
