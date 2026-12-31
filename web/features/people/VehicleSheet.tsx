import { Trash } from '@phosphor-icons/react'
import { useState } from 'react'
import { fmtVehicle } from '@shared/format'
import { useAct, useApi } from '@/lib/api'
import { useMedia } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Choice, Field, Input, Switch } from '@/ui/Form'
import { Confirm, Sheet } from '@/ui/Sheet'
import { useKeptFields } from './fields'
import { NumberPlate, vehicleIcon, type VehicleLine } from './plates'
import { vehicleWords, type VehicleKind } from './words'

const KINDS: VehicleKind[] = ['car', 'bike', 'scooter', 'cycle']
const COLOURS = [['White', 'सफ़ेद'], ['Grey', 'ग्रे'], ['Black', 'काली'], ['Red', 'लाल'], ['Blue', 'नीली']] as const

/** Add a vehicle or change one. The plate draws itself as the number is typed, so a slip is seen at once. */
export function VehicleSheet({ open, onClose, unitId, unit, vehicle, office }: { open: boolean; onClose: () => void; unitId: string; unit: string; vehicle: VehicleLine | null; office?: boolean }) {
  const { t } = useWords()
  const [kept, setKept] = useState(vehicle)
  if (open && vehicle !== kept) setKept(vehicle)
  return (
    <Sheet careful={Boolean(kept)} open={open} onClose={onClose} title={kept ? t('Change the vehicle', 'गाड़ी बदलें') : t(`A vehicle for ${unit}`, `${unit} की गाड़ी`)} width={460}>
      <VehicleForm key={`${kept?.id}${open}`} unitId={unitId} vehicle={kept} office={office} onDone={onClose} />
    </Sheet>
  )
}

function VehicleForm({ unitId, vehicle, office, onDone }: { unitId: string; vehicle: VehicleLine | null; office?: boolean; onDone: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const small = useMedia('(max-width: 379px)')
  const [ask, setAsk] = useState(false)
  const f = useKeptFields(`vehicle-${vehicle?.id ?? unitId}`, { kind: vehicle?.kind ?? ('car' as VehicleKind), electric: vehicle?.electric ?? false, number: vehicle ? fmtVehicle(vehicle.number) : '', model: vehicle?.model ?? '', colour: vehicle?.colour ?? '', slot: vehicle?.slot ?? '' }, vehicle !== null)
  const { kind, electric } = f.v
  const said = { touch: ['people', 'gate'] as ('people' | 'gate')[], feel: 'yes' as const, quiet: true, done: vehicle ? t('Saved. The gate knows it.', 'सेव हो गया। गेट को पता है।') : t('Added. The gate knows it now.', 'जुड़ गई। गेट को पता है।'), onDone: () => { f.sent(); onDone() } }
  const mine = useAct(api.people.saveMyVehicle.mutationOptions(), said)
  const theirs = useAct(api.people.saveVehicle.mutationOptions(), said)
  const save = office ? theirs : mine
  const gone = { touch: ['people', 'gate'] as ('people' | 'gate')[], done: t('Taken off the list', 'सूची से हटा दी'), onDone }
  const dropMine = useAct(api.people.removeMyVehicle.mutationOptions(), gone)
  const dropTheirs = useAct(api.people.removeVehicle.mutationOptions(), gone)
  const drop = office ? dropTheirs : dropMine
  const plain = f.v.number.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const cycle = kind === 'cycle'
  const ready = cycle || plain.length >= 4
  const send = () => {
    const input = { ...(vehicle ? { id: vehicle.id } : {}), unitId, kind, number: cycle ? '' : plain, model: f.v.model, colour: f.v.colour, electric }
    if (office) void theirs.run({ ...input, slot: f.v.slot })
    else void mine.run(input)
  }
  return (
    <form className="space-y-5 pb-2" onSubmit={(e) => { e.preventDefault(); if (ready) send() }}>
      {/* A painted bay, with the plate where the bumper would be. */}
      <div className="grid min-h-28 place-items-center rounded-card bg-[#7d8589] bg-[linear-gradient(90deg,transparent_0_13%,#f4f6f3_13%_14.500%,transparent_14.500%_85.500%,#f4f6f3_85.500%_87%,transparent_87%)] dark:bg-[#3b4448]">
        <NumberPlate number={cycle ? '' : plain || 'RJ00AA0000'} kind={kind} electric={electric} className={cycle || plain ? 'scale-125' : 'scale-125 opacity-35'} />
      </div>
      <Choice<VehicleKind> label={t('Kind of vehicle', 'किस तरह की गाड़ी')} columns={small ? 2 : 4} value={kind} onChange={(k) => f.set('kind', k)} options={KINDS.map((k) => ({ value: k, label: <span className="text-[0.9375rem]">{k === 'bike' ? t('Bike', 'बाइक') : t(vehicleWords[k].en, vehicleWords[k].hi)}</span>, icon: vehicleIcon[k] }))} />
      {!cycle && (
        <Field label={t('Number on the plate', 'प्लेट का नंबर')} error={save.error}>
          <Input {...f.bind('number')} onChange={(e) => { f.set('number', e.target.value); save.reset() }} autoCapitalize="characters" autoComplete="off" spellCheck={false} autoFocus={!vehicle} className="text-lg font-[680] uppercase tracking-[0.04em]" maxLength={15} />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Make and model', 'मॉडल')} optional><Input {...f.bind('model')} autoComplete="off" maxLength={40} /></Field>
        <Field label={t('Colour', 'रंग')} optional><Input {...f.bind('colour')} autoComplete="off" maxLength={20} list="vehicle-colours" /></Field>
        <datalist id="vehicle-colours">{COLOURS.map(([en, hi]) => <option key={en} value={t(en, hi)}>{t(en, hi)}</option>)}</datalist>
      </div>
      {office && <Field label="Parking place" optional hint="Only the office can give a place."><Input {...f.bind('slot')} autoCapitalize="characters" autoComplete="off" maxLength={20} /></Field>}
      {!cycle && <div className="card px-4 py-1"><Switch checked={electric} onChange={(on) => f.set('electric', on)} label={t('It is electric', 'यह इलेक्ट्रिक है')} /></div>}
      {cycle && save.error && <p role="alert" className="t-label text-stop-text">{save.error}</p>}
      <Button type="submit" size="l" full busy={save.busy} disabled={!ready}>{vehicle ? t('Save', 'सेव करें') : t('Add the vehicle', 'गाड़ी जोड़ें')}</Button>
      {vehicle && <Button tone="ghost" full icon={Trash} className="text-stop-text" onClick={() => setAsk(true)}>{t('We no longer have it', 'यह अब हमारे पास नहीं है')}</Button>}
      {vehicle && (
        <Confirm open={ask} onClose={() => setAsk(false)} title={t(`Take ${vehicle.number ? fmtVehicle(vehicle.number) : 'the cycle'} off the list?`, `${vehicle.number ? fmtVehicle(vehicle.number) : 'साइकिल'} को सूची से हटाएं?`)} body={vehicle.slot ? t(`The guard will no longer know whose it is, and parking place ${vehicle.slot} becomes free.`, `गार्ड को पता नहीं चलेगा कि यह किसकी है, और पार्किंग ${vehicle.slot} खाली हो जाएगी।`) : t('The guard will no longer know whose it is.', 'गार्ड को पता नहीं चलेगा कि यह किसकी है।')} yes={t('Take it off', 'हटाएं')} busy={drop.busy} onYes={() => void drop.run({ vehicleId: vehicle.id })} />
      )}
    </form>
  )
}
