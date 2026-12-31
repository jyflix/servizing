import { CheckCircle, MagnifyingGlass, Package, Plus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { DELIVERY_COMPANIES } from '@shared/catalog'
import { TopActions } from '@/app/Shell'
import { FlatPicker } from '@/features/gate/FlatPicker'
import { useAct, useApi, type Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Chips, Field, Input, SearchInput, Stepper } from '@/ui/Form'
import { CodeWindows, Keypad } from '@/ui/Keypad'
import { Page } from '@/ui/Page'
import { Photo, PhotoPicker } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Row, Rows, Tile } from '@/ui/Surface'

type Parcel = Out['gate']['parcels'][number]

/** Parcels on the shelf. The code stays in the resident's app, so only their household can collect. */
export function Parcels() {
  const api = useApi()
  const { t, ago } = useWords()
  const q = useQuery(api.gate.parcels.queryOptions({ status: 'held' }))
  const [search, setSearch] = useState('')
  const [add, setAdd] = useState(false)
  const [out, setOut] = useState<Parcel | null>(null)
  return (
    <Page title={t('Parcels', 'पार्सल')} actions={<TopActions />}>
      <Button size="xl" full icon={Plus} onClick={() => setAdd(true)}>{t('Keep a parcel', 'पार्सल रखें')}</Button>
      <Await query={q} empty={<Empty icon={Package} title={t('The shelf is empty', 'शेल्फ खाली है')}>{t('Parcels you keep will wait here until they are collected.', 'रखे हुए पार्सल यहां दिखेंगे।')}</Empty>}>
        {(list) => {
          const s = search.trim().toUpperCase().replace(/[\s-]/g, '')
          const shown = s ? list.filter((p) => p.unit.toUpperCase().replace('-', '').includes(s) || p.courier.toUpperCase().includes(s)) : list
          return (
            <div className="space-y-4">
              {list.length > 5 && <SearchInput value={search} onChange={setSearch} placeholder={t('Flat or company', 'फ्लैट या कंपनी')} />}
              {shown.length ? (
                <Rows>
                  <AnimatePresence initial={false}>
                    {shown.map((p) => (
                      <motion.li key={p.id} exit={{ x: '105%', opacity: 0 }} transition={{ duration: 0.24, ease: 'easeIn' }}>
                        <Row as="div" lead={p.photoId ? <Photo id={p.photoId} alt={p.courier} still className="size-12 rounded-xl" /> : <Tile icon={Package} tone="bay" size={48} />} title={<span className="text-lg">{p.courier}{p.pieces > 1 && ` × ${p.pieces}`}</span>} sub={ago(p.receivedAt)} end={<Plate label={p.unit} />} onClick={() => setOut(p)} />
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </Rows>
              ) : (
                <Empty compact icon={MagnifyingGlass} title={t('No parcel matches', 'कोई पार्सल नहीं मिला')} />
              )}
            </div>
          )
        }}
      </Await>
      <KeepParcel open={add} onClose={() => setAdd(false)} />
      <HandOver parcel={out} onClose={() => setOut(null)} />
    </Page>
  )
}

export function KeepParcel({ open, onClose, flat, courier: first = '', onKept }: { open: boolean; onClose: () => void; flat?: { id: string; label: string }; courier?: string; onKept?: () => void }) {
  const { t } = useWords()
  return (
    <Sheet open={open} onClose={onClose} title={flat ? t(`Parcel for ${flat.label}`, `${flat.label} का पार्सल`) : t('Keep a parcel', 'पार्सल रखें')}>
      <KeepForm flat={flat} first={first} onDone={() => { onClose(); onKept?.() }} />
    </Sheet>
  )
}
function KeepForm({ flat, first, onDone }: { flat?: { id: string; label: string }; first: string; onDone: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const [courier, setCourier] = useState(first)
  const [sender, setSender] = useState('')
  const [picked, setPicked] = useState(flat ?? null)
  const [pieces, setPieces] = useState(1)
  const [photos, setPhotos] = useState<string[]>([])
  const keep = useAct(api.gate.keepParcel.mutationOptions(), { touch: ['gate'], feel: 'yes', done: t('Kept. The flat has been told.', 'रख लिया। फ्लैट को बता दिया।'), onDone })
  return (
    <div className="space-y-5 pb-2">
      <Chips label={t('Company', 'कंपनी')} value={courier} onChange={setCourier} options={[...new Set([...(first && !DELIVERY_COMPANIES.includes(first as never) ? [first] : []), ...DELIVERY_COMPANIES])].map((c) => ({ value: c, label: c === 'Other' ? t('Other', 'अन्य') : c }))} />
      {courier === 'Other' && <Field label={t('Who sent it?', 'किसने भेजा?')} optional><Input value={sender} onChange={(e) => setSender(e.target.value)} maxLength={40} autoComplete="off" autoCapitalize="words" /></Field>}
      <div className="flex items-center justify-between"><span className="t-label">{t('How many pieces', 'कितने पीस')}</span><Stepper value={pieces} onChange={setPieces} max={50} label={t('Pieces', 'पीस')} /></div>
      <PhotoPicker ids={photos} onChange={setPhotos} kind="parcel" max={1} prompt={t('Photo of the parcel', 'पार्सल की फ़ोटो')} />
      {!flat && <Field label={t('Which flat', 'कौन सा फ्लैट')}><FlatPicker picked={picked ? [picked.id] : []} onPick={(f) => setPicked(f)} /></Field>}
      <div className="sticky bottom-[calc(-1rem-var(--safe-bottom))] -mx-5 -mb-[calc(1rem+var(--safe-bottom))] bg-paper px-5 pb-[calc(1rem+var(--safe-bottom))] pt-2"><Button size="xl" full busy={keep.busy} disabled={!picked || !courier} onClick={() => picked && void keep.run({ unitId: picked.id, courier: courier === 'Other' ? sender.trim() || 'Courier' : courier, pieces, photoId: photos[0] })}>{picked ? t(`Keep for ${picked.label}`, `${picked.label} के लिए रखें`) : t('Choose the flat', 'फ्लैट चुनें')}</Button></div>
    </div>
  )
}

function HandOver({ parcel, onClose }: { parcel: Parcel | null; onClose: () => void }) {
  const { t } = useWords()
  const [kept, setKept] = useState(parcel)
  if (parcel && parcel !== kept) setKept(parcel)
  return (
    <Sheet open={Boolean(parcel)} onClose={onClose} title={kept ? t(`Parcel for ${kept.unit}`, `${kept.unit} का पार्सल`) : ''} sub={t('Ask for the 4-digit code in their app.', 'उनके ऐप का 4 अंकों का कोड पूछें।')} width={440}>
      {kept && <HandOverForm key={kept.id} parcel={kept} onDone={onClose} />}
    </Sheet>
  )
}
function HandOverForm({ parcel, onDone }: { parcel: Parcel; onDone: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const [code, setCode] = useState('')
  const [shake, setShake] = useState(0)
  const [noCode, setNoCode] = useState(false)
  const [who, setWho] = useState('')
  const give = useAct(api.gate.handOver.mutationOptions(), { touch: ['gate'], feel: 'yes', quiet: true, done: t('Handed over', 'दे दिया'), onDone })
  return (
    <div className="space-y-5 pb-2">
      {noCode ? (
        <>
          <Field label={t('Who is taking it?', 'कौन ले जा रहा है?')} hint={t('Their name goes in the record.', 'नाम रिकॉर्ड में रहेगा।')} error={give.error}><Input value={who} onChange={(e) => { setWho(e.target.value); if (give.error) give.reset() }} autoComplete="off" autoFocus /></Field>
          <Button size="xl" tone="bay" full busy={give.busy} disabled={who.trim().length < 2} onClick={() => void give.run({ parcelId: parcel.id, collectedBy: who, withoutCode: true })}>{t('Give without the code', 'बिना कोड के दें')}</Button>
          <Button tone="ghost" full onClick={() => { give.reset(); setNoCode(false) }}>{t('They have the code', 'उनके पास कोड है')}</Button>
        </>
      ) : (
        <>
          <CodeWindows value={code} length={4} shake={shake} wrong={give.error} />
          <Keypad value={code} onChange={(v) => { setCode(v); if (give.error) give.reset() }} length={4} onFull={(v) => void give.run({ parcelId: parcel.id, code: v, collectedBy: t('Household', 'घर के सदस्य') }).then((ok) => { if (!ok) { setShake((n) => n + 1); setCode('') } })} />
          <Button tone="ghost" full onClick={() => { give.reset(); setNoCode(true) }}>{t('They do not have the code', 'उनके पास कोड नहीं है')}</Button>
        </>
      )}
      {give.busy && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={spring.base} className="flex items-center justify-center gap-2 t-label text-ink-2"><CheckCircle size={18} />{t('Checking', 'जांच रहे हैं')}</motion.p>}
    </div>
  )
}
