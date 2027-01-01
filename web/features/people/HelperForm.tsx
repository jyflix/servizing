import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { istDay } from '@shared/time'
import { HELPER_KINDS, type HelperKind } from '@shared/visits'
import { useMe } from '@/app/me'
import { FlatPicker } from '@/features/gate/FlatPicker'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Chips, Field, Input, PhoneInput } from '@/ui/Form'
import { PhotoPicker } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { useKeptFields } from './fields'
import { GateCard } from './GateCard'
import { first, helperWords } from './words'

export interface Editable {
  id: string
  name: string
  kind: HelperKind
  photoId: string | null
  verifiedOn: string | null
  phone?: string
  idLast4?: string
  flats?: { unitId: string; unit: string }[] | string[]
}

/** Registers someone and hands over their card, or changes what we know about them. */
export function HelperFormSheet({ open, onClose, helper, onSaved }: { open: boolean; onClose: () => void; helper: Editable | null; onSaved?: () => void }) {
  const { t } = useWords()
  const [made, setMade] = useState<{ name: string; code: string; kind: HelperKind; photoId: string | null } | null>(null)
  const close = () => {
    onClose()
    setTimeout(() => setMade(null), 300)
  }
  return (
    <Sheet careful={Boolean(helper)} open={open} onClose={close} title={made ? t(`The card for ${first(made.name)}`, `${first(made.name)} का कार्ड`) : helper ? t(`About ${first(helper.name)}`, `${first(helper.name)} की जानकारी`) : t('Register a helper', 'नया सहायक')} sub={made ? t('Write the code on a card, or print it. It works at once.', 'कोड कार्ड पर लिखें या प्रिंट करें। यह अभी से चलेगा।') : undefined} width={520}>
      <AnimatePresence mode="wait" initial={false}>
        {made ? (
          <motion.div key="made" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={spring.lively} className="pb-2">
            <GateCard helper={made} />
            <Button size="l" full className="mt-3" onClick={close}>{t('Done', 'हो गया')}</Button>
          </motion.div>
        ) : (
          <motion.div key="form" exit={{ opacity: 0, transition: { duration: 0.1 } }}>
            <HelperForm helper={helper} onDone={(m) => { if (helper) { close(); onSaved?.() } else setMade(m) }} />
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  )
}

function HelperForm({ helper: h, onDone }: { helper: Editable | null; onDone: (made: { name: string; code: string; kind: HelperKind; photoId: string | null }) => void }) {
  const api = useApi()
  const office = useMe().can('people.manage')
  const { t } = useWords()
  const known = (h?.flats ?? []).filter((f): f is { unitId: string; unit: string } => typeof f !== 'string')
  // A guard's list shows only plates, without the flats behind them. Then the flats are left as they are.
  const canLink = !h || known.length === (h.flats?.length ?? 0)
  const f = useKeptFields(`helper-${h?.id ?? 'new'}`, {
    name: h?.name ?? '', phone: h?.phone ?? '', idLast4: h?.idLast4 ?? '', verifiedOn: h?.verifiedOn ?? '',
    kind: h?.kind ?? ('maid' as HelperKind), photos: h?.photoId ? [h.photoId] : ([] as string[]), flats: known.map((x) => ({ id: x.unitId, label: x.unit })),
  }, Boolean(h))
  const { kind, photos, flats } = f.v
  const save = useAct(api.helpers.save.mutationOptions(), { touch: ['helpers', 'people'], feel: 'yes', quiet: true, done: h ? t('Saved', 'सेव हो गया') : (out, _, here) => (here ? null : [t(`${out.name} is registered. Code ${out.code}`, `${out.name} दर्ज हो गए। कोड ${out.code}`), { ms: 9000 }]) })
  const hidden = Boolean(h) && !office
  const send = async () => {
    const out = await save.run({
      ...(h ? { id: h.id } : {}), name: f.v.name, kind, photoId: photos[0] ?? null,
      ...(hidden ? {} : { phone: f.v.phone, idLast4: f.v.idLast4 }),
      ...(office ? { verifiedOn: f.v.verifiedOn || null } : {}),
      ...(canLink ? { unitIds: flats.map((x) => x.id) } : {}),
    })
    if (!out) return
    f.sent()
    if (!save.left()) onDone({ name: out.name, code: out.code, kind, photoId: photos[0] ?? null })
  }
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void send() }}>
      <PhotoPicker ids={photos} onChange={(ids) => f.set('photos', ids)} kind="helper" max={1} prompt={t('Take a photo of their face', 'चेहरे की फ़ोटो लें')} />
      <Field label={t('Full name', 'पूरा नाम')}><Input {...f.bind('name')} autoComplete="off" autoCapitalize="words" maxLength={80} className="text-lg font-[600]" /></Field>
      <Field label={t('What they do', 'क्या काम करते हैं')}><Chips label={t('What they do', 'क्या काम करते हैं')} value={kind} onChange={(k) => f.set('kind', k)} options={HELPER_KINDS.map((k) => ({ value: k, label: t(helperWords[k].en, helperWords[k].hi) }))} /></Field>
      {!hidden && (
        <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-3">
          <Field label={t('Mobile', 'मोबाइल')} optional><PhoneInput {...f.bind('phone')} autoComplete="off" /></Field>
          <Field label={t('ID, last 4', 'आईडी, आखिरी 4')} optional><Input {...f.bind('idLast4')} inputMode="numeric" maxLength={4} autoComplete="off" className="font-[640] tracking-[0.08em] t-num" /></Field>
        </div>
      )}
      {!hidden && <p className="-mt-3 t-small text-ink-3">{t('Look at the ID and give it back. Only its last four digits are kept.', 'आईडी देखकर वापस दें। सिर्फ़ आखिरी चार अंक रखे जाते हैं।')}</p>}
      {office && (
        <Field label="Police check, dated" optional hint="The date on the police paper you have seen. Leave it empty if there is none."><Input type="date" max={istDay()} {...f.bind('verifiedOn')} /></Field>
      )}
      {canLink && (
        <section>
          <h3 className="mb-2 t-label">{t('Flats they work in', 'किन फ्लैट में काम करते हैं')}{flats.length > 0 && <span className="ml-1.5 text-ink-3">{flats.length}</span>}</h3>
          {flats.length > 0 && <div className="mb-3 flex flex-wrap gap-2">{flats.map((x) => <button key={x.id} type="button" onClick={() => f.set('flats', flats.filter((y) => y.id !== x.id))} aria-label={t(`Remove ${x.label}`, `${x.label} हटाएं`)} className="flex min-h-10 items-center gap-1.5 rounded-xl bg-slab px-1.5 pr-3 t-small font-[640] active:scale-95"><Plate label={x.label} size="s" />{t('Remove', 'हटाएं')}</button>)}</div>}
          <FlatPicker picked={flats.map((x) => x.id)} many onPick={(flat, on) => f.set('flats', on ? [...flats, { id: flat.id, label: flat.label }] : flats.filter((x) => x.id !== flat.id))} />
        </section>
      )}
      {/* Reaches over the sheet's own padding, or the flats would show in a strip under the button. */}
      <div className="sticky bottom-[calc(-1rem-var(--safe-bottom))] -mx-5 -mb-[calc(1rem+var(--safe-bottom))] bg-paper px-5 pb-[calc(1rem+var(--safe-bottom))] pt-2">{save.error && <p role="alert" className="mb-2 rounded-control bg-stop-soft p-3.5 t-label text-stop-text">{save.error}</p>}<Button type="submit" size="l" full busy={save.busy} disabled={f.v.name.trim().length < 2}>{h ? t('Save', 'सेव करें') : t('Register and make the card', 'रजिस्टर करें और कार्ड बनाएं')}</Button></div>
    </form>
  )
}
