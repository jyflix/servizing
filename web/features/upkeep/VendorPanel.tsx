import { Archive, ArrowsClockwise, CaretRight, PencilSimple, Storefront } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { rupees } from '@shared/money'
import { fmtDate, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { goto } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Empty } from '@/ui/Feedback'
import { Menu } from '@/ui/Menu'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Section } from '@/ui/Surface'
import { BandMonths, ContractBand, spanOf } from './ContractBand'
import { PilotLamp } from './fittings'
import { MachinePicture } from './machineArt'
import { useOnce } from './once'
import { RingButton } from './RingButton'
import { stateFace, useUpkeepWords, type Vendor } from './words'
import { VendorForm } from './VendorForm'

/** One company: ring them, see what was agreed and until when, and what depends on them. */
export function VendorPanel({ vendor, missing, onClose }: { vendor: Vendor | null; missing: boolean; onClose: () => void }) {
  const { t } = useUpkeepWords()
  const [kept, setKept] = useState(vendor)
  if (vendor && vendor !== kept) setKept(vendor)
  return (
    <Sheet open={Boolean(vendor) || missing} onClose={onClose} kind="side" width={520} title={missing ? t('Not on the list', 'सूची में नहीं है') : kept?.name} sub={missing ? undefined : kept?.service}>
      {missing ? <Empty icon={Storefront} title={t('We could not find that vendor', 'यह कंपनी नहीं मिली')}>{t('They may have been taken off the list.', 'शायद सूची से हटा दी गई है।')}</Empty> : kept && <Body key={kept.id} vendor={kept} onClose={onClose} />}
    </Sheet>
  )
}

function Body({ vendor: v, onClose }: { vendor: Vendor; onClose: () => void }) {
  const api = useApi()
  const me = useMe()
  const base = useBase()
  const { t, name, place } = useUpkeepWords()
  const today = istDay()
  const machines = useQuery(api.assets.list.queryOptions({}, { enabled: v.assets.length > 0 })).data?.items ?? []
  const [edit, setEdit] = useState<'edit' | 'renew' | null>(null)
  const [off, setOff] = useState(false)
  const remove = useOnce(api.assets.archive.mutationOptions(), { touch: ['assets', 'expenses'], done: t('Taken off the list', 'सूची से हटा दी'), onDone: () => { setOff(false); onClose() } })
  const runs = me.can('asset.manage')
  const span = spanOf([v.contractTo], today)
  return (
    <div className="space-y-6 pb-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1">{v.phone ? <RingButton phone={v.phone} name={v.contact ? v.contact.split(',')[0]! : v.name} full className="!min-h-14 text-lg" /> : <span className="text-ink-2">{t('No phone number is written down.', 'फ़ोन नंबर दर्ज नहीं है।')}</span>}</span>
        {runs && <Menu items={[{ label: t('Change the details', 'जानकारी बदलें'), icon: PencilSimple, onClick: () => setEdit('edit') }, { label: t('Take off the list', 'सूची से हटाएं'), icon: Archive, tone: 'stop', onClick: () => setOff(true) }]} />}
      </div>
      {(v.contact.includes(',') || (v.contact && !v.phone)) && <p className="-mt-3 px-1 text-ink-2">{t('Ask for', 'किससे बात करें:')} <b className="font-[680] text-ink">{v.contact}</b></p>}
      {v.contractTo && v.state ? (
        <section className={cx('rounded-card bg-card p-5', v.state === 'ok' ? 'shadow-[inset_0_0_0_1px_var(--line)]' : v.state === 'soon' ? 'shadow-[inset_0_0_0_2.5px_var(--bay)]' : 'shadow-[inset_0_0_0_2.5px_var(--stop)]')}>
          <p className={cx('text-[1.75rem] leading-tight t-figure', v.state === 'soon' && 'text-bay-text', v.state === 'expired' && 'text-stop-text')}>{v.daysLeft < 0 ? t(`Ended ${-v.daysLeft} ${v.daysLeft === -1 ? 'day' : 'days'} ago`, `${-v.daysLeft} दिन पहले खत्म`) : v.daysLeft === 0 ? t('Ends today', 'आज खत्म') : t(`${v.daysLeft} ${v.daysLeft === 1 ? 'day' : 'days'} left`, `${v.daysLeft} दिन बाकी`)}</p>
          <p className="mt-1 text-ink-2">{v.contractFrom ? t(`Contract from ${fmtDate(v.contractFrom, { year: true })} to ${fmtDate(v.contractTo, { year: true })}`, `कॉन्ट्रैक्ट ${fmtDate(v.contractFrom, { year: true })} से ${fmtDate(v.contractTo, { year: true })}`) : t(`Contract till ${fmtDate(v.contractTo, { year: true })}`, `कॉन्ट्रैक्ट ${fmtDate(v.contractTo, { year: true })} तक`)}</p>
          <div className="mt-3"><BandMonths span={span} today={t('Today', 'आज')} /><ContractBand vendor={v} span={span} /></div>
          {Boolean(v.yearlyPaise) && <p className="mt-3 border-t border-line pt-3"><b className="font-[720] t-num">{rupees(v.yearlyPaise!)}</b> <span className="text-ink-2">{t(`a year, ${rupees(Math.round(v.yearlyPaise! / 1200) * 100)} a month`, `साल के, महीने के ${rupees(Math.round(v.yearlyPaise! / 1200) * 100)}`)}</span></p>}
          {runs && <Button full tone={v.state === 'ok' ? 'slab' : 'enamel'} icon={ArrowsClockwise} className="mt-4" onClick={() => setEdit('renew')}>{t('Renew the contract', 'कॉन्ट्रैक्ट आगे बढ़ाएं')}</Button>}
        </section>
      ) : (
        <p className="rounded-card bg-slab/70 p-4 text-ink-2">{t('There is no contract. They are called when they are needed.', 'कोई कॉन्ट्रैक्ट नहीं है। ज़रूरत पर बुलाते हैं।')}</p>
      )}
      {v.note && <p className="border-l-[3px] border-slab-2 pl-3.5 [overflow-wrap:anywhere]">{v.note}</p>}
      <Section title={t('What they look after', 'किसकी देखरेख करते हैं')} count={v.assets.length || undefined}>
        {v.assets.length ? (
          <ul className="card ruled overflow-clip">
            {v.assets.map((a) => {
              const m = machines.find((x) => x.id === a.id)
              return (
                <li key={a.id}>
                  <Link to={`${base}/equipment/${a.id}`} viewTransition onClick={() => goto('push')} className="flex min-h-16 items-center gap-3.5 px-4 py-2.5 hover:bg-slab/50 active:bg-slab">
                    {m && <MachinePicture kind={m.kind} height={34} className="shrink-0" />}
                    <span className="min-w-0 flex-1"><span className="block font-[640]">{name(a.name)}</span>{m && <span className="block text-ink-2 t-label">{[m.status !== 'running' && t(stateFace[m.status].en, stateFace[m.status].hi), place(m.place)].filter(Boolean).join(', ')}</span>}</span>
                    {m && <PilotLamp tone={stateFace[m.status].tone} size={20} />}
                    <CaretRight size={16} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
                  </Link>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="card px-4 py-5 text-ink-2">{t('No machine is under their name. Open a machine and choose who looks after it.', 'इनके नाम कोई मशीन नहीं है। मशीन खोलकर चुनें कि देखरेख कौन करता है।')}</p>
        )}
      </Section>
      <VendorForm open={edit !== null} vendor={v} renew={edit === 'renew'} onClose={() => setEdit(null)} />
      <Confirm open={off} onClose={() => setOff(false)} title={t(`Take ${v.name} off the list?`, `${v.name} को सूची से हटाएं?`)} body={t(`${v.assets.length ? 'Their machines keep their name until you choose somebody else. ' : ''}Past bills and history stay on record, and you can bring them back.`, `${v.assets.length ? 'जब तक किसी और को न चुनें, मशीनों पर इनका नाम रहेगा। ' : ''}पुराने बिल और रिकॉर्ड रहेंगे, और इन्हें वापस ला सकते हैं।`)} yes={t('Take off', 'हटाएं')} busy={remove.busy} onYes={() => void remove.run({ what: 'vendor', id: v.id })} />
    </div>
  )
}
