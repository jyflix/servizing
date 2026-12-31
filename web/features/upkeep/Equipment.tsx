import { Archive, ArrowCounterClockwise, CheckCircle, MagnifyingGlass, Plus, Printer, X } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useSettled, useWide } from '@/lib/hooks'
import { goto, useGo, useMorph, useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { SearchInput } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Segmented } from '@/ui/Segmented'
import { Section } from '@/ui/Surface'
import { Table, type Column } from '@/ui/Table'
import { useFind } from './find'
import { PilotLamp, RatingPlate } from './fittings'
import { HeadAction } from './HeadAction'
import { useRegister } from './known'
import { MachinePicture } from './machineArt'
import { MachineForm } from './MachineForm'
import { PlatesSheet } from './Plates'
import { PlatesPicker } from './PlatesPicker'
import { RingButton } from './RingButton'
import { Room } from './Room'
import { Rooms, type Group } from './Rooms'
import { KINDS, stateFace, useUpkeepWords, type Machine, type State, type UpkeepWords } from './words'

type By = 'place' | 'kind' | 'list'
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '')
const byName = (a: Machine, b: Machine) => a.name.localeCompare(b.name, 'en', { numeric: true })

/** Everything the society keeps running. What does not run comes first, and the rest is shown where it stands. */
export function Equipment() {
  const me = useMe()
  const go = useGo()
  const base = useBase()
  const wide = useWide()
  const words = useUpkeepWords()
  const { t } = words
  const [by, setBy] = useParam('by')
  const [asked, setAsked] = useParam('status')
  const [gone, setGone] = useParam('gone')
  const [text, setText] = useFind()
  const [add, setAdd] = useState(false)
  const [pick, setPick] = useState(false)
  const [plates, setPlates] = useState<Machine[] | null>(null)
  const { query: q, machines, more } = useRegister()
  const view: By = by === 'kind' || by === 'list' ? by : 'place'
  const only: State | null = asked === 'down' || asked === 'attention' || asked === 'running' ? asked : null
  // Messages and head office's list open this page with only what is wrong.
  const wrong = only === 'down' || only === 'attention'
  const runs = me.can('asset.manage')
  if (gone !== null) return <Gone onBack={() => setGone(null)} />
  return (
    <Page wide title={t('Equipment', 'मशीनें')} actions={<>{runs && Boolean(q.data?.items.length) && <HeadAction quiet icon={Printer} label={t('Print plates', 'प्लेट छापें')} onClick={() => setPick(true)} />}{runs && <HeadAction icon={Plus} label={t('Add a machine', 'मशीन जोड़ें')} onClick={() => setAdd(true)} />}<TopActions /></>}>
      <Await
        query={q}
        skeleton={<Waiting />}
        isEmpty={(d) => !d.items.length}
        empty={<NoneYet onAdd={runs ? () => setAdd(true) : undefined} />}
      >
        {(d) => (
          <>
            <Headline counts={d.counts} items={machines} />
            {wrong ? (
              <Asked list={machines.filter((m) => m.status === only)} state={only} onAll={() => setAsked(null)} />
            ) : (
              <>
                {!only && !text && <Trouble list={machines.filter((m) => m.status !== 'running')} most={wide ? 6 : 3} />}
                <div className="flex flex-wrap items-center gap-3">
                  <SearchInput value={text} onChange={setText} placeholder={t('Name, code or place', 'नाम, कोड या जगह')} className="min-w-0 flex-1 basis-56 min-[900px]:max-w-80" />
                  <Segmented<By> label={t('Show by', 'कैसे दिखाएं')} className="grow min-[900px]:w-80 min-[900px]:grow-0" value={view} onChange={(v) => setBy(v === 'place' ? null : v)} options={[{ value: 'place', label: t('Places', 'जगह') }, { value: 'kind', label: t('Kinds', 'तरह') }, { value: 'list', label: t('List', 'सूची') }]} />
                  {only && <Button size="s" tone="slab" icon={X} onClick={() => setAsked(null)}>{t(`Only: ${stateFace[only].en.toLowerCase()}`, `केवल: ${stateFace[only].hi}`)}</Button>}
                </div>
                <Machines items={machines} text={text} only={only} by={view} words={words} />
              </>
            )}
            {more && !wrong && <p className="text-ink-2">{t(`There are more than these ${machines.length}. A machine that is missing here opens with its code, on the scan page.`, `इन ${machines.length} से भी ज़्यादा मशीनें हैं। जो यहां न दिखे, उसे कोड से खोलें।`)}</p>}
            {runs && !wrong && <Button tone="ghost" size="s" icon={Archive} onClick={() => setGone('1')}>{t('Taken out of use', 'काम से हटाई गईं')}</Button>}
            <PlatesPicker open={pick} machines={machines} onClose={() => setPick(false)} onPick={(list) => { setPick(false); setPlates(list) }} />
          </>
        )}
      </Await>
      <PlatesSheet machines={plates} onClose={() => setPlates(null)} />
      <MachineForm open={add} onClose={() => setAdd(false)} onSaved={(id) => { setAdd(false); go(`${base}/equipment/${id}`) }} />
    </Page>
  )
}

/** The society as it stands, before anybody has written down what keeps it running. */
function NoneYet({ onAdd }: { onAdd?: () => void }) {
  const { t } = useUpkeepWords()
  return (
    <div className="card mx-auto max-w-2xl overflow-clip min-[900px]:mt-6">
      <Room kind={null} height="clamp(11rem, 26dvh, 17rem)" />
      <div className="flex flex-col items-center px-6 pb-8 pt-6 text-center">
        <h2 className="t-title">{t('Which machines are there?', 'यहां कौन सी मशीनें हैं?')}</h2>
        <p className="mt-2 max-w-[44ch] text-ink-2">{t('Start with the lifts, the pumps and the generator. Each one gets a plate to scan and checks of its own.', 'लिफ्ट, पंप और जनरेटर से शुरू करें। हर मशीन को स्कैन करने की प्लेट और अपनी जांच मिलती है।')}</p>
        {onAdd && <Button icon={Plus} size="l" className="mt-5" onClick={onAdd}>{t('Add the first one', 'पहली जोड़ें')}</Button>}
      </div>
    </div>
  )
}

/** The one thing to know, said before anything has to be looked for. */
function Headline({ counts: c, items }: { counts: Record<State, number>; items: Machine[] }) {
  const { t, name } = useUpkeepWords()
  const total = c.running + c.attention + c.down
  const one = (s: State) => items.find((m) => m.status === s)
  const say = c.down
    ? c.down === 1 && one('down') ? t(`${one('down')!.name} is not working`, `${name(one('down')!.name)} बंद है`) : t(`${c.down} machines are not working`, `${c.down} मशीनें बंद हैं`)
    : c.attention
      ? c.attention === 1 && one('attention') ? t(`${one('attention')!.name} needs attention`, `${name(one('attention')!.name)} पर ध्यान देना है`) : t(`${c.attention} machines need attention`, `${c.attention} मशीनों पर ध्यान देना है`)
      : total === 1 ? t('It is running', 'चल रही है') : t(`All ${total} machines are running`, `सभी ${total} मशीनें चल रही हैं`)
  const more = c.down && c.attention ? t(`${c.attention} more ${c.attention === 1 ? 'needs' : 'need'} attention, ${c.running} are running`, `${c.attention} पर ध्यान देना है, ${c.running} चल रही हैं`) : c.down || c.attention ? t(`${c.running} of ${total} are running`, `${total} में से ${c.running} चल रही हैं`) : null
  return (
    <div>
      <h2 className="t-display text-[clamp(1.75rem,1.2rem+2vw,2.5rem)]">{say}</h2>
      {more && <p className="mt-2 text-lg text-ink-2">{more}</p>}
    </div>
  )
}

/** What is wrong, since when it is known, and who can put it right. */
function Trouble({ list, most = 60 }: { list: Machine[]; most?: number }) {
  const { t } = useUpkeepWords()
  const [all, setAll] = useState(false)
  if (!list.length) return null
  const shown = list.slice(0, all ? 60 : most)
  return (
    <div>
      <ul className="grid gap-3 min-[900px]:grid-cols-2">{shown.map((m) => <li key={m.id} className="min-w-0"><OneTrouble machine={m} /></li>)}</ul>
      {!all && list.length > most && <Button tone="ghost" size="s" className="mt-1.5" onClick={() => setAll(true)}>{t(`Show ${Math.min(60, list.length) - most} more`, `${Math.min(60, list.length) - most} और दिखाएं`)}</Button>}
    </div>
  )
}
/** What a message pointed at. By the time it is opened, somebody may have put it right. */
function Asked({ list, state, onAll }: { list: Machine[]; state: State; onAll: () => void }) {
  const { t } = useUpkeepWords()
  const all = <Button tone="slab" onClick={onAll}>{t('Show every machine', 'सभी मशीनें दिखाएं')}</Button>
  if (!list.length) return <div className="card"><Empty compact icon={CheckCircle} title={state === 'down' ? t('Nothing is out of order now', 'अब कोई मशीन बंद नहीं है') : t('Nothing needs attention now', 'अब किसी पर ध्यान नहीं देना')} action={all}>{t('It has been put right since the message was sent.', 'खबर आने के बाद ठीक कर दी गई है।')}</Empty></div>
  return <><Trouble list={list.slice(0, 60)} />{all}</>
}
function OneTrouble({ machine: m }: { machine: Machine }) {
  const { t, name, place } = useUpkeepWords()
  const to = `${useBase()}/equipment/${m.id}`
  const morph = useMorph(to)
  const face = stateFace[m.status]
  return (
    <article className={cx('flex h-full items-stretch rounded-card bg-card', m.status === 'down' ? 'shadow-[inset_0_0_0_2.5px_var(--stop)]' : 'shadow-[inset_0_0_0_2.5px_var(--bay)]')}>
      <Link to={to} viewTransition onClick={() => goto('push')} className="flex min-w-0 flex-1 items-center gap-4 rounded-card p-4 active:bg-slab/60">
        <span style={morph} className="relative hidden shrink-0 min-[420px]:block"><MachinePicture kind={m.kind} height={74} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><PilotLamp tone={face.tone} size={22} /><span className="text-lg font-[720] leading-tight">{name(m.name)}</span><RatingPlate code={m.code} /></span>
          <span className={cx('mt-1.5 block font-[640]', m.status === 'down' ? 'text-stop-text' : 'text-bay-text')}>{t(face.en, face.hi)}{m.place && <span className="font-[500] text-ink-2">, {place(m.place)}</span>}</span>
          {m.note && <span className="mt-0.5 line-clamp-2 text-ink-2 t-label">{m.note}</span>}
          {m.openTickets > 0 && <span className="mt-0.5 block text-ink-2 t-label">{t(`${m.openTickets} open ${m.openTickets === 1 ? 'complaint' : 'complaints'}`, `${m.openTickets} शिकायत खुली`)}</span>}
        </span>
      </Link>
      {m.vendorPhone && <span className="flex shrink-0 items-center pr-4"><RingButton phone={m.vendorPhone} name={m.vendor ?? ''} /></span>}
    </article>
  )
}

function Machines({ items, text, only, by, words }: { items: Machine[]; text: string; only: State | null; by: By; words: UpkeepWords }) {
  const { t, place, kind, name, due, dated } = words
  const go = useGo()
  const base = useBase()
  const q = plain(useSettled(text, 120))
  const list = useMemo(() => items.filter((m) => (!only || m.status === only) && (!q || [m.name, name(m.name), m.code, m.place, place(m.place), m.make, m.model, kind(m.kind), m.vendor ?? ''].some((s) => plain(s).includes(q)))), [items, only, q, name, place, kind])
  const groups = useMemo((): Group[] => {
    if (by === 'kind') return KINDS.map((k) => ({ key: k, title: kind(k), list: list.filter((m) => m.kind === k).sort(byName) })).filter((g) => g.list.length)
    const places = [...new Set(list.map((m) => m.place))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    // The fullest rooms first: they are what people look for, and the small ones fill what is left beside them.
    return places.map((p) => ({ key: p || '-', title: p ? place(p) : t('No place given', 'जगह नहीं लिखी'), list: list.filter((m) => m.place === p).sort(byName) })).sort((a, b) => b.list.length - a.list.length)
  }, [list, by, kind, place, t])
  if (!list.length) return <div className="card"><Empty compact icon={MagnifyingGlass} title={t('No machine matches', 'ऐसी कोई मशीन नहीं')}>{t('Try a part of the name, its code or its place.', 'नाम का हिस्सा, कोड या जगह लिखकर देखें।')}</Empty></div>
  if (by !== 'list') return <Rooms groups={groups} by={by} apart={!only && !text} />
  const columns: Column<Machine>[] = [
    { key: 'name', head: t('Machine', 'मशीन'), phone: 'title', sort: (m) => m.name.toLowerCase(), cell: (m) => <span className="flex items-center gap-3"><MachinePicture kind={m.kind} height={30} className="shrink-0" /><span className="font-[640]">{name(m.name)}</span></span> },
    { key: 'code', head: t('Code', 'कोड'), sort: (m) => m.code, cell: (m) => <RatingPlate code={m.code} /> },
    { key: 'place', head: t('Place', 'जगह'), sort: (m) => m.place.toLowerCase(), cell: (m) => <span className="text-ink-2">{place(m.place)}</span> },
    { key: 'state', head: t('State', 'हालत'), phone: 'end', sort: (m) => ['down', 'attention', 'running'].indexOf(m.status), cell: (m) => <Status bare tone={stateFace[m.status].tone}>{t(stateFace[m.status].en, stateFace[m.status].hi)}</Status> },
    { key: 'next', head: t('Next check', 'अगली जांच'), sort: (m) => m.nextOn, cell: (m) => (m.daysLeft === null ? <span className="text-ink-3">{t('None planned', 'तय नहीं')}</span> : <span className={cx(m.late && 'font-[660] text-stop-text')}>{due(m.daysLeft)}</span>) },
    { key: 'vendor', head: t('Looked after by', 'देखरेख'), sort: (m) => m.vendor ?? '', phone: 'hide', cell: (m) => <span className="text-ink-2">{m.vendor ?? t('Our own crew', 'हमारी टीम')}</span> },
    { key: 'warranty', head: t('Warranty', 'वारंटी'), sort: (m) => m.warrantyTill, phone: 'hide', cell: (m) => <span className={cx('whitespace-nowrap', m.inWarranty ? '' : 'text-ink-3')}>{m.warrantyTill ? dated(m.warrantyTill) : ''}</span> },
  ]
  return <Table rows={list} columns={columns} rowKey={(m) => m.id} onRow={(m) => go(`${base}/equipment/${m.id}`)} />
}

/** Replaced pumps and the old generator. Their history is kept, and any of them can come back. */
function Gone({ onBack }: { onBack: () => void }) {
  const api = useApi()
  const { t, name, place } = useUpkeepWords()
  const base = useBase()
  const q = useQuery(api.assets.list.queryOptions({ archived: true }))
  const [going, setGoing] = useState<string | null>(null)
  const back = useAct(api.assets.archive.mutationOptions(), { touch: ['assets', 'society'], feel: 'yes', done: t('Back in use. Its checks have to be started again.', 'फिर चालू सूची में। जांच दोबारा शुरू करनी होगी।') })
  return (
    <Page title={t('Taken out of use', 'काम से हटाई गईं')} actions={<Button size="s" tone="line" onClick={onBack}>{t('Back to all', 'सभी मशीनें')}</Button>} className="!max-w-4xl">
      <Await query={q} skeleton={<SkeletonRows />} isEmpty={(d) => !d.items.length} empty={<Empty icon={Archive} title={t('Nothing has been taken out of use', 'कोई मशीन नहीं हटाई गई')}>{t('When a machine is replaced, open it and choose "Take out of use". Its history stays here.', 'मशीन बदलने पर उसे खोलकर "काम से हटाएं" चुनें। उसका रिकॉर्ड यहां रहेगा।')}</Empty>}>
        {(d) => (
          <Section>
            <ul className="card ruled overflow-clip">
              {d.items.map((m) => (
                <li key={m.id} className="flex items-center gap-3 pr-3">
                  <Link to={`${base}/equipment/${m.id}`} viewTransition onClick={() => goto('push')} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-2.5 hover:bg-slab/50">
                    <MachinePicture kind={m.kind} height={34} className="shrink-0 opacity-60 grayscale" />
                    <span className="min-w-0"><span className="block font-[640]">{name(m.name)}</span><span className="block text-ink-2 t-label">{place(m.place)}</span></span>
                  </Link>
                  <Button size="s" tone="slab" icon={ArrowCounterClockwise} busy={back.busy && going === m.id} onClick={() => { setGoing(m.id); void back.run({ what: 'asset', id: m.id, archived: false }) }}>{t('Bring back', 'वापस लाएं')}</Button>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </Await>
    </Page>
  )
}

const Waiting = () => (
  <div className="space-y-6">
    <Skeleton className="h-10 w-80 max-w-full" />
    <div className="grid gap-3 min-[900px]:grid-cols-2"><Skeleton className="h-28 rounded-card" /><Skeleton className="h-28 rounded-card" /></div>
    <Skeleton className="h-12 w-96 max-w-full" />
    <div className="grid grid-cols-2 gap-3.5 min-[900px]:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-64 rounded-card" />)}</div>
  </div>
)
