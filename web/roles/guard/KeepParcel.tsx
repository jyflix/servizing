import { useState } from 'react'
import { DELIVERY_COMPANIES } from '@shared/catalog'
import { FlatPicker } from '@/features/gate/FlatPicker'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Chips, Field, Input, Stepper } from '@/ui/Form'
import { PhotoPicker } from '@/ui/Photo'
import { Sheet } from '@/ui/Sheet'

export function KeepParcel({ open, onClose, flat, visitId, courier: first = '', onKept }: { open: boolean; onClose: () => void; flat?: { id: string; label: string }; /** The delivery it came with. */ visitId?: string; courier?: string; onKept?: () => void }) {
  const { t } = useWords()
  return (
    <Sheet open={open} onClose={onClose} title={flat ? t(`Parcel for ${flat.label}`, `${flat.label} का पार्सल`) : t('Keep a parcel', 'पार्सल रखें')}>
      <KeepForm flat={flat} visitId={visitId} first={first} onDone={onClose} onKept={onKept} />
    </Sheet>
  )
}
function KeepForm({ flat, visitId, first, onDone, onKept }: { flat?: { id: string; label: string }; visitId?: string; first: string; onDone: () => void; onKept?: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const [courier, setCourier] = useState(first)
  const [sender, setSender] = useState('')
  const [picked, setPicked] = useState(flat ?? null)
  const [pieces, setPieces] = useState(1)
  const [photos, setPhotos] = useState<string[]>([])
  const label = picked?.label ?? ''
  const keep = useAct(api.gate.keepParcel.mutationOptions(), {
    touch: ['gate'],
    feel: 'yes',
    done: t(`Kept. ${label} has been told.`, `रख लिया। ${label} को बता दिया।`),
    about: t(`Parcel for ${label}`, `${label} का पार्सल`),
    always: () => onKept?.(),
    onDone,
  })
  return (
    <div className="space-y-5 pb-2">
      <Chips label={t('Company', 'कंपनी')} value={courier} onChange={setCourier} options={[...new Set([...(first && !DELIVERY_COMPANIES.includes(first as never) ? [first] : []), ...DELIVERY_COMPANIES])].map((c) => ({ value: c, label: c === 'Other' ? t('Other', 'अन्य') : c }))} />
      {courier === 'Other' && <Field label={t('Who sent it?', 'किसने भेजा?')} optional><Input value={sender} onChange={(e) => setSender(e.target.value)} maxLength={40} autoComplete="off" autoCapitalize="words" /></Field>}
      <div className="flex items-center justify-between"><span className="t-label">{t('How many pieces', 'कितने पीस')}</span><Stepper value={pieces} onChange={setPieces} max={50} label={t('Pieces', 'पीस')} /></div>
      <PhotoPicker ids={photos} onChange={setPhotos} kind="parcel" max={1} prompt={t('Photo of the parcel', 'पार्सल की फ़ोटो')} />
      {!flat && <Field label={t('Which flat', 'कौन सा फ्लैट')}><FlatPicker picked={picked ? [picked.id] : []} onPick={(f) => setPicked(f)} /></Field>}
      <div className="sticky bottom-[calc(-1rem-var(--safe-bottom))] -mx-5 -mb-[calc(1rem+var(--safe-bottom))] bg-paper px-5 pb-[calc(1rem+var(--safe-bottom))] pt-2"><Button size="xl" full busy={keep.busy} disabled={!picked || !courier} onClick={() => picked && void keep.run({ unitId: picked.id, visitId, courier: courier === 'Other' ? sender.trim() || 'Courier' : courier, pieces, photoId: photos[0] })}>{picked ? t(`Keep for ${picked.label}`, `${picked.label} के लिए रखें`) : t('Choose the flat', 'फ्लैट चुनें')}</Button></div>
    </div>
  )
}
