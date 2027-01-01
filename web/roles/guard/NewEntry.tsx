import { BellRinging, Camera, CaretDown, X } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { useParams } from 'react-router'
import { CAB_COMPANIES, DELIVERY_COMPANIES, SERVICE_COMPANIES } from '@shared/catalog'
import type { VisitKind } from '@shared/visits'
import { NotFound } from '@/app/Root'
import { FlatPicker, type PickedFlat } from '@/features/gate/FlatPicker'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { useGo } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Chips, Field, Input, PhoneInput, Stepper, useFields } from '@/ui/Form'
import { ActionBar, BackButton } from '@/ui/Page'
import { PhotoPicker } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { padOf } from './kinds'
import { useGateName } from './gateName'

/** Three taps for a delivery: the tile, the company, the flat. Everything else can be skipped. */
export function NewEntry() {
  const { kind = '' } = useParams()
  const face = padOf(kind)
  if (!face || face.id === 'helper') return <NotFound home="/guard" />
  return <EntryForm key={kind} kind={face.id} />
}

function EntryForm({ kind }: { kind: VisitKind }) {
  const api = useApi()
  const { t } = useWords()
  const go = useGo()
  const face = padOf(kind)!
  const [gate] = useGateName()
  const [flats, setFlats] = useState<PickedFlat[]>([])
  const [people, setPeople] = useState(1)
  const [photos, setPhotos] = useState<string[]>([])
  const [more, setMore] = useState(false)
  const f = useFields({ company: '', name: '', phone: '', vehicleNo: '' })
  const labels = flats.map((x) => x.label).join(', ')
  const ask = useAct(api.gate.askFlat.mutationOptions(), {
    touch: ['gate'],
    feel: 'yes',
    done: (_out, _in, here) => (here ? null : t(`${labels}: the bell is ringing`, `${labels}: घंटी बज रही है`)),
    about: labels,
    onDone: () => go('/guard', 'pop', { replace: true }),
  })
  const companies = kind === 'delivery' ? DELIVERY_COMPANIES : kind === 'cab' ? CAB_COMPANIES : kind === 'service' ? SERVICE_COMPANIES : null
  const child = kind === 'child_exit'
  const many = kind === 'delivery' || kind === 'service'
  const pick = (flat: PickedFlat, on: boolean) => setFlats((list) => (many ? (on ? [...list, flat] : list.filter((x) => x.id !== flat.id)) : [flat]))
  const named = companies ? Boolean(f.v.company || f.v.name) : f.v.name.trim().length > 1
  const ready = flats.length > 0 && (named || kind === 'guest')
  const send = () => void ask.run({ unitIds: flats.map((x) => x.id), kind, company: f.v.company === 'Other' ? '' : f.v.company, name: f.v.name, phone: f.v.phone || undefined, vehicleNo: f.v.vehicleNo, people, photoId: photos[0], gate })
  return (
    <div className="mx-auto w-full max-w-2xl">
      <header className="sticky top-[var(--strip,0px)] z-20 flex items-center gap-2 px-4 pb-3.5 pt-[calc(0.875rem+var(--safe-top))]" style={{ background: face.bg, color: face.fg }}>
        <span className="[&_button]:text-current [&_button:hover]:bg-black/10"><BackButton to="/guard" /></span>
        <face.icon size={32} weight="fill" aria-hidden />
        <h1 className="ml-1 text-2xl font-[780] [font-stretch:108%]">{t(face.en, face.hi)}</h1>
      </header>
      <div className="space-y-6 px-4 pt-5">
        {companies ? (
          <Chips label={t('Company', 'कंपनी')} value={f.v.company} onChange={(c) => f.set('company', f.v.company === c ? '' : c)} options={companies.map((c) => ({ value: c as string, label: c === 'Other' ? t('Other', 'अन्य') : c }))} />
        ) : (
          <Field label={child ? t("Child's first name", 'बच्चे का नाम') : t('Name', 'नाम')}>
            <Input {...f.bind('name')} autoComplete="off" autoCapitalize="words" className="text-lg font-[600]" />
          </Field>
        )}
        {!child && (
          <div>
            <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex min-h-11 w-full items-center justify-between rounded-xl px-1 t-label text-ink-2">
              <span className="flex items-center gap-2"><Camera size={20} weight="duotone" aria-hidden />{t('Photo, vehicle, phone, number of people', 'फ़ोटो, गाड़ी, फ़ोन, कितने लोग')}</span>
              <CaretDown size={18} weight="bold" className={cx('transition-transform duration-150', more && 'rotate-180')} aria-hidden />
            </button>
            <AnimatePresence initial={false}>
              {more && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.calm} className="overflow-hidden">
                  <div className="space-y-4 px-1 pb-1 pt-2">
                    {companies && <Field label={t('Name', 'नाम')} optional><Input {...f.bind('name')} autoComplete="off" autoCapitalize="words" /></Field>}
                    <PhotoPicker ids={photos} onChange={setPhotos} kind="visitor" max={1} />
                    <Field label={t('Vehicle number', 'गाड़ी नंबर')} optional><Input {...f.bind('vehicleNo')} autoCapitalize="characters" autoComplete="off" /></Field>
                    <Field label={t('Mobile', 'मोबाइल')} optional hint={t('They can say no.', 'वे मना कर सकते हैं।')}><PhoneInput {...f.bind('phone')} /></Field>
                    <div className="flex items-center justify-between"><span className="t-label">{t('How many people', 'कितने लोग')}</span><Stepper value={people} onChange={setPeople} label={t('People', 'लोग')} /></div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
        <section>
          <h2 className="mb-3 t-heading">{child ? t("Child's flat", 'बच्चे का फ्लैट') : many ? t('Which flats', 'कौन से फ्लैट') : t('Which flat', 'कौन सा फ्लैट')}</h2>
          <FlatPicker picked={flats.map((x) => x.id)} onPick={pick} many={many} rings />
        </section>
        <AnimatePresence>
          {flats.length > 0 && (
            <ActionBar>
              <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }} transition={spring.calm}>
                {many && flats.length > 1 && (
                  <div className="scroll-x -mx-1.5 -mt-[5px] mb-[5px] flex gap-2 px-1.5 py-[5px]">
                    {flats.map((x) => (
                      <button key={x.id} type="button" onClick={() => pick(x, false)} aria-label={t(`Remove ${x.label}`, `${x.label} हटाएं`)} className="flex shrink-0 items-center gap-1 rounded-lg bg-card py-1 pl-1 pr-2 shadow-lift"><Plate label={x.label} size="s" /><X size={14} weight="bold" /></button>
                    ))}
                  </div>
                )}
                <Button size="xl" full tone={ready ? 'enamel' : 'slab'} icon={BellRinging} busy={ask.busy} disabled={!ready} onClick={send}>
                  {!ready ? (child ? t('Enter the name first', 'पहले नाम लिखें') : t('Choose the company', 'कंपनी चुनें')) : flats.length > 1 ? t(`Ring ${flats.length} flats`, `${flats.length} फ्लैट की घंटी बजाएं`) : t(`Ring ${flats[0]!.label}`, `${flats[0]!.label} की घंटी बजाएं`)}
                </Button>
              </motion.div>
            </ActionBar>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
