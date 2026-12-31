import { Archive, ArrowsClockwise, Certificate as Seal, PencilSimple } from '@phosphor-icons/react'
import { useState } from 'react'
import { fmtDate } from '@shared/time'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { Button } from '@/ui/Button'
import { Empty } from '@/ui/Feedback'
import { Menu } from '@/ui/Menu'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Facts } from '@/ui/Surface'
import { useLeft } from './Certificate'
import { LicenceForm } from './LicenceForm'
import { useOnce } from './once'
import { ScanPicker, ScanView } from './scans'
import { useUpkeepWords, type Licence } from './words'

/** One licence: how long it holds, the paper itself, and the way to put up the new one. */
export function LicencePanel({ licence, missing, onClose }: { licence: Licence | null; missing: boolean; onClose: () => void }) {
  const { t } = useUpkeepWords()
  const [kept, setKept] = useState(licence)
  if (licence && licence !== kept) setKept(licence)
  return (
    <Sheet open={Boolean(licence) || missing} onClose={onClose} kind="side" width={560} title={missing ? t('Not on the wall', 'यहां नहीं है') : kept?.title} sub={missing ? undefined : kept?.authority}>
      {missing ? <Empty icon={Seal} title={t('We could not find that licence', 'यह लाइसेंस नहीं मिला')}>{t('It may have been taken down.', 'शायद हटा दिया गया है।')}</Empty> : kept && <Body key={kept.id} licence={kept} onClose={onClose} />}
    </Sheet>
  )
}

function Body({ licence: l, onClose }: { licence: Licence; onClose: () => void }) {
  const api = useApi()
  const me = useMe()
  const { t } = useUpkeepWords()
  const left = useLeft()
  const [form, setForm] = useState<'edit' | 'renew' | null>(null)
  const [off, setOff] = useState(false)
  const remove = useOnce(api.assets.archive.mutationOptions(), { touch: ['assets', 'society'], done: t('Taken down', 'हटा दिया'), onDone: () => { setOff(false); onClose() } })
  const attach = useOnce(api.assets.saveLicence.mutationOptions(), { touch: ['assets'], feel: 'yes', done: t('The copy is with it now', 'कॉपी जोड़ दी') })
  const runs = me.can('asset.manage')
  return (
    <div className="space-y-6 pb-3">
      <div className={cx('flex items-center gap-3 rounded-card p-5', l.state === 'expired' ? 'bg-stop text-white' : l.state === 'soon' ? 'bg-bay text-bay-ink' : 'bg-go-soft text-go-text')}>
        <p className="min-w-0 flex-1"><span className="block text-[2rem] leading-[1.05] t-figure">{left(l)}</span><span className="mt-1.5 block font-[580] opacity-90">{l.state === 'expired' ? t(`It ended on ${fmtDate(l.expiresOn, { year: true })}`, `${fmtDate(l.expiresOn, { year: true })} को खत्म हुआ`) : t(`It ends on ${fmtDate(l.expiresOn, { weekday: true, year: true })}`, `${fmtDate(l.expiresOn, { year: true })} तक`)}</span></p>
        {runs && <span className="shrink-0 [&>button]:text-inherit"><Menu items={[{ label: t('Change the details', 'जानकारी बदलें'), icon: PencilSimple, onClick: () => setForm('edit') }, { label: t('Take it down', 'हटाएं'), icon: Archive, tone: 'stop', onClick: () => setOff(true) }]} /></span>}
      </div>
      {runs && <Button size="l" full tone={l.state === 'ok' ? 'slab' : 'enamel'} icon={ArrowsClockwise} onClick={() => setForm('renew')}>{t('Add the new one', 'नया वाला जोड़ें')}</Button>}
      <Facts items={[[t('Number', 'नंबर'), l.number && <span className="t-num">{l.number}</span>], [t('Given on', 'कब मिला'), l.issuedOn && fmtDate(l.issuedOn, { year: true })], [t('Given by', 'किसने दिया'), l.authority]]} />
      {l.note && <p className="border-l-[3px] border-slab-2 pl-3.5 [overflow-wrap:anywhere]">{l.note}</p>}
      {l.fileId ? (
        <ScanView id={l.fileId} title={l.title} />
      ) : runs ? (
        <div>
          <p className="mb-2 px-1 text-ink-2">{t('There is no copy of it here. An inspector asks for one.', 'इसकी कॉपी यहां नहीं है। जांच वाले मांगते हैं।')}</p>
          <ScanPicker value={null} onChange={(s) => s && void attach.run({ id: l.id, title: l.title, authority: l.authority, number: l.number, issuedOn: l.issuedOn, expiresOn: l.expiresOn, fileId: s.id, note: l.note })} tall />
        </div>
      ) : (
        <p className="rounded-card bg-slab/70 p-4 text-ink-2">{t('No copy of the paper has been added.', 'कागज़ की कॉपी नहीं जोड़ी गई है।')}</p>
      )}
      <LicenceForm open={form !== null} licence={l} renew={form === 'renew'} onClose={() => setForm(null)} />
      <Confirm open={off} onClose={() => setOff(false)} title={t(`Take down ${l.title}?`, `${l.title} को हटाएं?`)} body={t('For a paper that is no longer needed. Nobody is warned about it any more, and it can be put back.', 'जो कागज़ अब ज़रूरी नहीं, उसके लिए। इसकी खबर नहीं आएगी, और इसे वापस ला सकते हैं।')} yes={t('Take it down', 'हटाएं')} busy={remove.busy} onYes={() => void remove.run({ what: 'licence', id: l.id })} />
    </div>
  )
}
