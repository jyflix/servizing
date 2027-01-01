import { CheckCircle, MagnifyingGlass, Package, Plus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { TopActions } from '@/app/Shell'
import { useAct, useApi, type Out } from '@/lib/api'
import { useSideways } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Field, Input, SearchInput } from '@/ui/Form'
import { CodeDesk, CodeWindows, Keypad } from '@/ui/Keypad'
import { Page } from '@/ui/Page'
import { Photo } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Row, Rows, Tile } from '@/ui/Surface'
import { KeepParcel } from './KeepParcel'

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
              {(list.length > 5 || search) && <SearchInput value={search} onChange={setSearch} placeholder={t('Flat or company', 'फ्लैट या कंपनी')} />}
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

function HandOver({ parcel, onClose }: { parcel: Parcel | null; onClose: () => void }) {
  const { t } = useWords()
  const sideways = useSideways()
  const [kept, setKept] = useState(parcel)
  if (parcel && parcel !== kept) setKept(parcel)
  return (
    <Sheet open={Boolean(parcel)} onClose={onClose} title={kept ? t(`Parcel for ${kept.unit}`, `${kept.unit} का पार्सल`) : ''} sub={t('Ask for the 4-digit code in their app.', 'उनके ऐप का 4 अंकों का कोड पूछें।')} width={sideways ? 720 : 440}>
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
  const whose = t(`Parcel for ${parcel.unit}`, `${parcel.unit} का पार्सल`)
  const give = useAct(api.gate.handOver.mutationOptions(), { touch: ['gate'], feel: 'yes', quiet: true, done: t(`${whose}: handed over`, `${whose} दे दिया`), about: whose, onDone })
  return (
    <div className="space-y-5 pb-2">
      {noCode ? (
        <>
          <Field label={t('Who is taking it?', 'कौन ले जा रहा है?')} hint={t('Their name goes in the record.', 'नाम रिकॉर्ड में रहेगा।')} error={give.error}><Input value={who} onChange={(e) => { setWho(e.target.value); if (give.error) give.reset() }} autoComplete="off" autoFocus /></Field>
          <Button size="xl" tone="bay" full busy={give.busy} disabled={who.trim().length < 2} onClick={() => void give.run({ parcelId: parcel.id, collectedBy: who, withoutCode: true })}>{t('Give without the code', 'बिना कोड के दें')}</Button>
          <Button tone="ghost" full onClick={() => { give.reset(); setNoCode(false) }}>{t('They have the code', 'उनके पास कोड है')}</Button>
        </>
      ) : (
        <CodeDesk>
          <CodeWindows value={code} length={4} shake={shake} wrong={give.error} />
          <Keypad value={code} onChange={(v) => { setCode(v); if (give.error) give.reset() }} length={4} onFull={(v) => void give.run({ parcelId: parcel.id, code: v, collectedBy: t('Household', 'घर के सदस्य') }).then((ok) => { if (!ok) { setShake((n) => n + 1); setCode((now) => (now === v ? '' : now)) } })} />
          <Button tone="ghost" full onClick={() => { give.reset(); setNoCode(true) }}>{t('They do not have the code', 'उनके पास कोड नहीं है')}</Button>
        </CodeDesk>
      )}
      {give.busy && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={spring.base} className="flex items-center justify-center gap-2 t-label text-ink-2"><CheckCircle size={18} />{t('Checking', 'जांच रहे हैं')}</motion.p>}
    </div>
  )
}
