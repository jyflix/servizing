import { Archive, ArrowCounterClockwise, MagnifyingGlass, Plus, Storefront } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { plural, rupees, rupeesShort } from '@shared/money'
import { istDay } from '@shared/time'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { SearchInput } from '@/ui/Form'
import { Page } from '@/ui/Page'
import { Section } from '@/ui/Surface'
import { BandMonths, ContractBand, spanOf, type Span } from './ContractBand'
import { useFind } from './find'
import { HeadAction } from './HeadAction'
import { MoreRows } from './MoreRows'
import { RingButton } from './RingButton'
import { useUpkeepWords, type Vendor } from './words'
import { VendorForm } from './VendorForm'
import { VendorPanel } from './VendorPanel'

const PAGE = 40
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** Who to ring for what, and which contract runs out next. */
export function Vendors() {
  const me = useMe()
  const [gone, setGone] = useParam('gone')
  return gone === null ? <All runs={me.can('asset.manage')} onGone={() => setGone('1')} /> : <Gone onBack={() => setGone(null)} />
}

function All({ runs, onGone }: { runs: boolean; onGone: () => void }) {
  const api = useApi()
  const { t } = useUpkeepWords()
  const wide = useWide()
  const today = istDay(useNow(60_000))
  const q = useQuery(api.assets.vendors.queryOptions())
  const [id, setId] = useParam('id')
  const [text, setText] = useFind()
  const [add, setAdd] = useState(false)
  const [shown, setShown] = useState(PAGE)
  const items = useMemo(() => q.data?.items ?? [], [q.data])
  const span = useMemo(() => spanOf(items.map((v) => v.contractTo), today), [items, today])
  const find = plain(text)
  const list = items.filter((v) => !find || [v.name, v.service, v.contact, v.phone, ...v.assets.map((a) => a.name)].some((s) => plain(s).includes(find)))
  const bound = list.filter((v) => v.contractTo).sort((a, b) => a.contractTo!.localeCompare(b.contractTo!))
  const free = list.filter((v) => !v.contractTo)
  const open = items.find((v) => v.id === id) ?? null
  return (
    <Page wide title={t('Vendors', 'कंपनियां')} actions={<>{runs && <HeadAction icon={Plus} label={t('Add a vendor', 'कंपनी जोड़ें')} onClick={() => setAdd(true)} />}<TopActions /></>}>
      <Await query={q} skeleton={<div className="space-y-6"><Skeleton className="h-10 w-96 max-w-full" /><SkeletonRows rows={8} /></div>} isEmpty={(d) => !d.items.length} empty={<Empty icon={Storefront} title={t('No vendors yet', 'अभी कोई कंपनी नहीं')} action={runs && <Button icon={Plus} onClick={() => setAdd(true)}>{t('Add the first one', 'पहली जोड़ें')}</Button>}>{t('Start with whoever services the lifts and the generator. You are told before a contract runs out.', 'लिफ्ट और जनरेटर की सर्विस करने वालों से शुरू करें। कॉन्ट्रैक्ट खत्म होने से पहले खबर मिलेगी।')}</Empty>}>
        {() => (
          <>
            <Headline items={items} />
            {(items.length > 7 || text) && <SearchInput value={text} onChange={setText} placeholder={t('Company, work or machine', 'कंपनी, काम या मशीन')} className="min-[900px]:max-w-96" />}
            {!list.length && <div className="card"><Empty compact icon={MagnifyingGlass} title={t('Nobody matches', 'कोई नहीं मिला')}>{t('Try what they do, such as lift or water.', 'काम लिखकर देखें, जैसे लिफ्ट या पानी।')}</Empty></div>}
            {bound.length > 0 && (
              <Section title={wide ? undefined : t('Under contract', 'कॉन्ट्रैक्ट वाली')}>
                <div className="card @container overflow-clip">
                  {wide && (
                    // The year of the contract is only drawn where it gets enough room to be read.
                    <div className="grid grid-cols-[minmax(0,1fr)_7.5rem_6.5rem_3.5rem] items-end gap-6 border-b border-line px-5 pt-3 text-ink-3 t-small @min-[54rem]:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_7.5rem_6.5rem_3.5rem]">
                      <span className="pb-1.5">{t('Under contract', 'कॉन्ट्रैक्ट वाली')}</span>
                      <span className="hidden @min-[54rem]:block"><BandMonths span={span} today={t('Today', 'आज')} /></span>
                      <span className="pb-1.5">{t('Ends', 'कब तक')}</span>
                      <span className="pb-1.5 text-right">{t('A year', 'साल का')}</span>
                      <span />
                    </div>
                  )}
                  <ul className="ruled">{bound.slice(0, shown).map((v) => <Bound key={v.id} vendor={v} span={span} wide={wide} onOpen={() => setId(v.id)} />)}</ul>
                </div>
                <MoreRows shown={shown} total={bound.length} step={PAGE} onMore={setShown} className="mt-1" />
              </Section>
            )}
            {free.length > 0 && (
              <Section title={t('Called when needed', 'ज़रूरत पर बुलाते हैं')}>
                <ul className={cx('grid gap-3', wide && 'grid-cols-3')}>
                  {free.map((v) => (
                    <li key={v.id} className="card flex items-center gap-2 pr-3">
                      <button type="button" onClick={() => setId(v.id)} className="min-h-[4.75rem] min-w-0 flex-1 rounded-card py-3 pl-4 text-left"><span className="block font-[660] leading-snug">{v.name}</span><span className="block text-ink-2 t-label">{v.service}</span></button>
                      <RingButton phone={v.phone} name={v.contact ? `${v.contact}, ${v.name}` : v.name} />
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            {runs && <Button tone="ghost" size="s" icon={Archive} onClick={onGone}>{t('Taken off the list', 'सूची से हटाई गईं')}</Button>}
          </>
        )}
      </Await>
      <VendorPanel vendor={open} missing={id !== null && !open && !q.isPending} onClose={() => setId(null)} />
      <VendorForm open={add} onClose={() => setAdd(false)} onSaved={setId} />
    </Page>
  )
}

function Headline({ items }: { items: Vendor[] }) {
  const { t } = useUpkeepWords()
  const over = items.filter((v) => v.state === 'expired')
  const soon = items.filter((v) => v.state === 'soon').sort((a, b) => a.daysLeft! - b.daysLeft!)
  const bound = items.filter((v) => v.contractTo)
  const yearly = bound.reduce((n, v) => n + (v.yearlyPaise ?? 0), 0)
  const [next] = soon
  const more = over.length ? soon.length : soon.length - 1
  const say =
    over.length === 1 ? t(`The contract with ${over[0]!.name} has ended`, `${over[0]!.name} का कॉन्ट्रैक्ट खत्म हो गया`)
    : over.length ? t(`${over.length} contracts have ended`, `${over.length} कॉन्ट्रैक्ट खत्म हो गए`)
    : next ? t(next.daysLeft === 0 ? `The contract with ${next.name} ends today` : `The contract with ${next.name} ends in ${plural(next.daysLeft!, 'day')}`, next.daysLeft === 0 ? `${next.name} का कॉन्ट्रैक्ट आज खत्म होगा` : `${next.name} का कॉन्ट्रैक्ट ${next.daysLeft} दिन में खत्म होगा`)
    : bound.length ? t('Every contract is in order', 'सभी कॉन्ट्रैक्ट ठीक हैं') : t('No contract is on record', 'कोई कॉन्ट्रैक्ट दर्ज नहीं है')
  return (
    <div>
      <h2 className="t-display text-[clamp(1.75rem,1.2rem+2vw,2.5rem)]">{say}</h2>
      <p className="mt-2 text-lg text-ink-2">{[more > 0 ? t(`${plural(more, 'more ends', 'more end')} within sixty days`, `${more} और साठ दिन में खत्म होंगे`) : '', bound.length ? t(`${plural(bound.length, 'contract')}${yearly ? `, ${rupeesShort(yearly)} a year` : ''}`, `${bound.length} कॉन्ट्रैक्ट${yearly ? `, साल के ${rupeesShort(yearly)}` : ''}`) : ''].filter(Boolean).join(t('. ', '। '))}</p>
    </div>
  )
}

function Bound({ vendor: v, span, wide, onOpen }: { vendor: Vendor; span: Span; wide: boolean; onOpen: () => void }) {
  const { t, dated } = useUpkeepWords()
  const ink = v.state === 'expired' ? 'text-stop-text' : v.state === 'soon' ? 'text-bay-text' : 'text-ink-2'
  const left = v.daysLeft! < 0 ? t(`${-v.daysLeft!} ${v.daysLeft === -1 ? 'day' : 'days'} over`, `${-v.daysLeft!} दिन ऊपर`) : v.daysLeft === 0 ? t('today', 'आज') : t(plural(v.daysLeft!, 'day'), `${v.daysLeft} दिन`)
  if (!wide)
    return (
      <li className="flex items-center gap-2 pr-3">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 py-3 pl-4 text-left active:opacity-70">
          <span className="block font-[660] leading-snug">{v.name}</span>
          <span className="block text-ink-2 t-label">{v.service}</span>
          <ContractBand vendor={v} span={span} className="mt-1" />
          <span className={cx('block t-label', ink)}>{t(`${v.daysLeft! < 0 ? 'Ended' : 'Ends'} ${dated(v.contractTo!)}, ${left}`, `${dated(v.contractTo!)} तक, ${left}`)}</span>
        </button>
        <RingButton phone={v.phone} name={v.contact ? `${v.contact}, ${v.name}` : v.name} />
      </li>
    )
  return (
    <li className="relative flex items-center pr-5">
      <button type="button" onClick={onOpen} className="grid min-h-[4.25rem] min-w-0 flex-1 grid-cols-[minmax(0,1fr)_7.5rem_6.5rem] items-center gap-6 py-1.5 pl-5 text-left hover:bg-slab/45 @min-[54rem]:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_7.5rem_6.5rem]">
        <span className="min-w-0"><span className="line-clamp-2 font-[660] leading-snug">{v.name}</span><span className="block truncate text-ink-2 t-small">{v.service}</span></span>
        <span className="hidden @min-[54rem]:block"><ContractBand vendor={v} span={span} /></span>
        <span className="leading-tight"><span className={cx('block font-[700]', ink)}>{left}</span><span className="block text-ink-3 t-small">{dated(v.contractTo!)}</span></span>
        <span className="text-right text-ink-2 t-num">{v.yearlyPaise ? rupees(v.yearlyPaise) : ''}</span>
      </button>
      <span className="ml-6 flex w-14 justify-end"><RingButton phone={v.phone} name={v.contact ? `${v.contact}, ${v.name}` : v.name} className="!size-11" /></span>
    </li>
  )
}

function Gone({ onBack }: { onBack: () => void }) {
  const api = useApi()
  const me = useMe()
  const { t } = useUpkeepWords()
  const q = useQuery(api.assets.vendors.queryOptions({ archived: true }))
  const [going, setGoing] = useState<string | null>(null)
  const back = useAct(api.assets.archive.mutationOptions(), { touch: ['assets', 'expenses'], feel: 'yes', done: t('Back on the list', 'फिर सूची में') })
  return (
    <Page title={t('Taken off the list', 'सूची से हटाई गईं')} actions={<Button size="s" tone="line" onClick={onBack}>{t('Back to the vendors', 'सभी कंपनियां')}</Button>} className="!max-w-3xl">
      <Await query={q} skeleton={<SkeletonRows />} isEmpty={(d) => !d.items.length} empty={<Empty icon={Archive} title={t('Nobody has been taken off', 'कोई नहीं हटाई गई')}>{t('When a company no longer works here, open it and choose "Take off the list". Its bills and history stay on record.', 'जब कोई कंपनी यहां काम न करे, उसे खोलकर "सूची से हटाएं" चुनें। उसके बिल और रिकॉर्ड रहेंगे।')}</Empty>}>
        {(d) => (
          <ul className="card ruled">
            {d.items.map((v) => (
              <li key={v.id} className="flex min-h-16 items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1"><span className="block font-[640]">{v.name}</span><span className="block text-ink-2 t-label">{v.service}</span></span>
                {me.can('asset.manage') && <Button size="s" tone="slab" icon={ArrowCounterClockwise} busy={back.busy && going === v.id} onClick={() => { setGoing(v.id); void back.run({ what: 'vendor', id: v.id, archived: false }) }}>{t('Bring back', 'वापस लाएं')}</Button>}
              </li>
            ))}
          </ul>
        )}
      </Await>
    </Page>
  )
}
