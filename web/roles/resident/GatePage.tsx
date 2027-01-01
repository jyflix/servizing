import { BellRinging, Flag, HandPalm, House, HouseLine, Key, Package, Plus, SlidersHorizontal, Ticket, UsersThree } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { fmtVehicle } from '@shared/format'
import { istDay } from '@shared/time'
import { placeHi } from '@shared/placeWords'
import { useMe, useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useRinging } from '@/features/gate/ringing'
import { decidedLine, kindFace, passUntil, reasonOf, toAnswer, visitorName, visitWord } from '@/features/gate/words'
import { useAct, useApi, useApiClient, usePages, type Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { toast } from '@/lib/toast'
import { Button, ButtonLink } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { FlatChoice } from '@/ui/FlatChoice'
import { Choice, Field, PhoneInput, Switch, Textarea } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Photo } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { Segmented } from '@/ui/Segmented'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Facts, Row, Rows, Section, Tile } from '@/ui/Surface'
import { InviteSheet, PassTicket } from './PassSheet'

type Tab = 'visitors' | 'passes' | 'parcels'
type Visit = Out['gate']['history']['items'][number]
type Pass = Out['gate']['passes'][number]

/** The flats I live in. The gate is theirs, and with more than one each line has to say whose it is. */
const useLived = () => useMe().homes.filter((h) => h.status === 'active' && h.livesHere)

export function GatePage() {
  return useLived().length ? <MyGate /> : <TheirGate />
}

/** For an owner who does not live there. Its gate rings whoever does, if anybody does, so there is nobody to invite and nothing to set here. */
function TheirGate() {
  const { t } = useWords()
  const [asked, seen] = useAsked()
  useEffect(() => {
    if (!asked) return
    toast(t(...OVER))
    seen()
  }, [asked]) // eslint-disable-line react/exhaustive-deps
  return (
    <Page title={t('Gate', 'गेट')} actions={<TopActions />}>
      <AtTheGate />
      <Empty icon={Key} title={t('The gate rings whoever lives in the flat', 'गेट की घंटी फ्लैट में रहने वालों को जाती है')} action={<ButtonLink tone="slab" to="/resident/home">{t('See my flat', 'मेरा फ्लैट देखें')}</ButtonLink>}>
        {t('You do not live here yourself, so its visitors, passes and parcels are not shown to you. Its bills, notices and votes still come to you.', 'आप खुद यहां नहीं रहते, इसलिए मेहमान, पास और पार्सल आपको नहीं दिखते। बिल, सूचनाएं और वोट आपको ही मिलते रहेंगे।')}
      </Empty>
    </Page>
  )
}

/** Whoever waits for an answer of theirs, at any home they have, also in another society than the one that is on. */
function AtTheGate() {
  const { t } = useWords()
  const society = useSociety()
  const { list, open } = useRinging()
  if (!list.length) return null
  return (
    <Rows>
      {list.map((v) => (
        <Row key={v.id} tone="attention" lead={<Tile icon={BellRinging} tone="bay" />} title={t(`${visitorName(v)} is at the gate`, `गेट पर ${visitorName(v)}`)} sub={toAnswer(v, society.id, t)} onClick={() => open(v.id)} chevron />
      ))}
    </Rows>
  )
}

const OVER = ['Nobody is waiting for you at the gate now.', 'अभी गेट पर कोई आपका इंतज़ार नहीं कर रहा।'] as const
/**
 * An alert that was tapped leads here with the visit in the address, and its question comes straight up. One that is over by now is handed
 * back, as soon as no other question has the screen: whoever rings at this moment comes before it.
 */
function useAsked(): [string | null, () => void] {
  const { list, ready, open, up } = useRinging()
  const [asked, setAsked] = useParam('visit')
  const rings = list.some((v) => v.id === asked)
  useEffect(() => {
    if (!asked || !rings) return
    open(asked)
    setAsked(null)
  }, [asked, rings]) // eslint-disable-line react/exhaustive-deps
  return [ready && !rings && !up ? asked : null, () => setAsked(null)]
}

function MyGate() {
  const { t } = useWords()
  // A child sees who comes. Answering, passes and rules are for the grown-ups, and the server says the same.
  const grown = useMe().can('gate.approve')
  const [asks, setTab] = useParam('tab')
  const tab: Tab = (asks === 'passes' && grown) || asks === 'parcels' ? asks : 'visitors'
  const [inviting, setInviting] = useParam('invite')
  // In the address, because the page about the flat says what the rules are and leads straight here.
  const [rules, setRules] = useParam('rules')
  const setInvite = (on: boolean) => setInviting(on ? '1' : null)
  const api = useApi()
  const parcels = useQuery(api.gate.parcels.queryOptions({ status: 'all' }))
  const passes = useQuery(api.gate.passes.queryOptions())
  const held = parcels.data?.filter((p) => p.status === 'held').length ?? 0
  const [asked, seen] = useAsked()

  return (
    <Page title={t('Gate', 'गेट')} actions={<TopActions />}>
      <AtTheGate />
      {grown ? (
        <Button size="l" full icon={Plus} onClick={() => setInvite(true)}>
          {t('Invite someone', 'किसी को बुलाएं')}
        </Button>
      ) : (
        <p className="px-1 text-ink-2">{t('Here you see who comes to your flat. The grown-ups at home answer the gate and make the passes.', 'यहां दिखता है कि आपके फ्लैट में कौन आया। गेट पर जवाब देना और पास बनाना घर के बड़ों का काम है।')}</p>
      )}
      <div className="space-y-4">
        <Segmented<Tab>
          label={t('Show', 'दिखाएं')}
          value={tab}
          onChange={(v) => setTab(v === 'visitors' ? null : v)}
          options={[
            { value: 'visitors', label: t('Visitors', 'विज़िटर') },
            ...(grown ? [{ value: 'passes' as const, label: t('Passes', 'पास'), count: passes.data?.filter((p) => p.live).length }] : []),
            { value: 'parcels', label: t('Parcels', 'पार्सल'), count: held },
          ]}
        />
        {/* What has become of it is in the list. */}
        {tab === 'visitors' && <Visitors asked={asked} onSeen={seen} />}
        {tab === 'passes' && <Await query={passes} empty={<Empty icon={Ticket} title={t('No passes yet', 'अभी कोई पास नहीं')}>{t('Invite someone and they walk straight in with a six-digit code.', 'किसी को बुलाएं, वे छह अंकों के कोड से सीधे अंदर आ जाएंगे।')}</Empty>}>{(d) => <Passes list={d} />}</Await>}
        {tab === 'parcels' && <Await query={parcels} empty={<Empty icon={Package} title={t('No parcels', 'कोई पार्सल नहीं')}>{t('Anything the guard keeps for you shows here with its collection code.', 'गार्ड जो पार्सल रखेगा वह यहां कोड के साथ दिखेगा।')}</Empty>}>{(d) => <Parcels list={d} />}</Await>}
      </div>
      <Rows>
        <Row lead={<Tile icon={UsersThree} />} title={t('House help and drivers', 'घरेलू सहायक और ड्राइवर')} sub={t('Attendance, ratings, who is in', 'हाज़िरी, रेटिंग, कौन अंदर है')} to="/resident/helpers" />
        {grown && <Row lead={<Tile icon={SlidersHorizontal} />} title={t('When a delivery or cab comes', 'जब डिलीवरी या कैब आए')} sub={t('Ask me, let them in, or keep at the gate', 'पूछें, आने दें, या गेट पर रखें')} onClick={() => setRules('1')} chevron />}
        <Row lead={<Tile icon={HouseLine} />} title={t('Family and vehicles', 'परिवार और गाड़ियां')} sub={t('Who the gate rings, and the cars it knows', 'घंटी किसे जाए, और गार्ड किस गाड़ी को पहचाने')} to="/resident/home" />
      </Rows>
      {grown && <InviteSheet open={inviting !== null} onClose={() => setInvite(false)} />}
      {grown && <RulesSheet flat={rules} onClose={() => setRules(null)} />}
    </Page>
  )
}

function Visitors({ asked, onSeen }: { asked: string | null; onSeen: () => void }) {
  const client = useApiClient()
  const many = useLived().length > 1
  const { t, day, time } = useWords()
  // Its number and not a copy, which would go on saying what was true when it was opened.
  const [picked, setPicked] = useState<string | null>(null)
  const { query: q, items, more, loadMore, loadingMore } = usePages('gate', 'history', {}, (before) => client.gate.history.query({ before }), (v) => v.createdAt)
  const days = [...new Set(items.map((v) => istDay(v.createdAt)))]
  const found = asked ? items.find((v) => v.id === asked) : undefined
  // From long ago, or at the gate of another home of theirs, and over by now.
  const lost = Boolean(asked) && !found && q.isSuccess && !q.isFetching
  useEffect(() => {
    if (found) setPicked(found.id)
    else if (lost) toast(t(...OVER))
    else return
    onSeen()
  }, [found, lost]) // eslint-disable-line react/exhaustive-deps
  return (
    <Await query={q} isEmpty={() => !items.length} empty={<Empty icon={UsersThree} title={t('No visitors yet', 'अभी कोई नहीं आया')}>{t('Everyone who comes to your flat is listed here, with who let them in.', 'आपके फ्लैट में आने वाले सभी यहां दिखेंगे।')}</Empty>}>
      {() => (
        <div className="space-y-5">
          {days.map((d) => (
            <Section key={d} title={<span className="text-ink-2">{day(d)}</span>}>
              <Rows>
                {items
                  .filter((v) => istDay(v.createdAt) === d)
                  .map((v) => {
                    const s = visitWord(v)
                    const face = kindFace[v.kind]
                    return (
                      <Row
                        key={v.id}
                        lead={<Tile icon={face.icon} tone={v.status === 'denied' ? 'stop' : v.status === 'inside' ? 'go' : 'off'} />}
                        // Where it stands comes under the rest when both have no room side by side: not every state is one word long.
                        title={
                          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                            <span className="min-w-32 flex-1">
                              <span className="block">{many && <Plate label={v.unit} size="s" className="mr-2 align-[0.1em]" />}{visitorName(v)}</span>
                              <span className="mt-0.5 block t-small text-ink-2"><span className="t-num">{time(v.createdAt)}</span>{saysWho(v, t) && ` · ${saysWho(v, t)}`}</span>
                            </span>
                            <Status tone={s.tone} live={s.live}>{t(s.en, s.hi)}</Status>
                          </span>
                        }
                        onClick={() => setPicked(v.id)}
                      />
                    )
                  })}
              </Rows>
            </Section>
          ))}
          {more && <Button tone="slab" full busy={loadingMore} onClick={loadMore}>{t('Show older', 'और पुराने')}</Button>}
          <VisitSheet visit={items.find((v) => v.id === picked) ?? null} onClose={() => setPicked(null)} />
        </div>
      )}
    </Await>
  )
}

/** At home a first name is enough. The guard is named in full. */
const saysWho = (v: Visit, t: (en: string, hi: string) => string) => decidedLine({ ...v, decidedBy: v.decidedBy && v.decidedVia !== 'override' ? v.decidedBy.split(' ')[0]! : v.decidedBy }, t)

function VisitSheet({ visit, onClose }: { visit: Visit | null; onClose: () => void }) {
  const api = useApi()
  const { t, day, time } = useWords()
  const grown = useMe().can('gate.approve')
  const many = useLived().length > 1
  const [note, setNote] = useState('')
  const [ask, setAsk] = useState(false)
  // Held while the sheet slides away, so its words do not vanish first.
  const [kept, setKept] = useState(visit)
  if (visit && visit !== kept) setKept(visit)
  const flag = useAct(api.gate.flag.mutationOptions(), { touch: ['gate'], done: t('Thank you. The supervisor will look into it.', 'धन्यवाद। सुपरवाइज़र इसे देखेंगे।'), onDone: () => { setAsk(false); onClose() } })
  const stop = useAct(api.gate.decide.mutationOptions(), { touch: ['gate'], feel: 'yes', done: t('The guard has been told.', 'गार्ड को बता दिया।') })
  const v = kept
  if (!v) return null
  const s = visitWord(v)
  const child = v.kind === 'child_exit'
  return (
    <>
      <Sheet open={Boolean(visit) && !ask} onClose={onClose} title={visitorName(v)} sub={t(kindFace[v.kind].en, kindFace[v.kind].hi)}>
        <div className="space-y-5 pb-2">
          <Status tone={s.tone} live={s.live}>{t(s.en, s.hi)}</Status>
          {/* Until they are through the gate, anybody at home can still turn a yes into a no. */}
          {v.status === 'approved' && grown && <Button tone="stop" size="l" full icon={child ? House : HandPalm} busy={stop.busy} onClick={() => void stop.run({ visitId: v.id, answer: 'deny' })}>{child ? t('Keep them in', 'अंदर ही रोकें') : t('Do not let in', 'अंदर न आने दें')}</Button>}
          {v.photoId && <Photo id={v.photoId} alt={t('Photo taken at the gate', 'गेट पर ली गई फ़ोटो')} className="aspect-[4/3] w-full" />}
          <Facts
            items={[
              [child ? t('At the gate', 'गेट पर') : t('Came', 'आए'), `${day(v.createdAt)}, ${time(v.createdAt)}`],
              [child ? t('Went out', 'बाहर गए') : t('Went in', 'अंदर गए'), v.enteredAt && time(v.enteredAt)],
              [child ? t('Came back', 'वापस आए') : t('Left', 'गए'), v.leftAt && (v.leftVia === 'system' ? t('Not seen', 'नहीं दिखे') : time(v.leftAt))],
              [t('Answer', 'जवाब'), saysWho(v, t)],
              [t('Reason', 'कारण'), v.overrideReason && reasonOf(v, t)],
              [t('Vehicle', 'गाड़ी'), v.vehicleNo && fmtVehicle(v.vehicleNo)],
              [t('People', 'लोग'), v.people > 1 ? v.people : null],
              [t('Flat', 'फ्लैट'), many ? v.unit : null],
              [t('Gate', 'गेट'), t(v.gate, placeHi(v.gate))],
              [t('Guard', 'गार्ड'), v.guard],
              [t('Note', 'नोट'), v.note],
            ]}
          />
          {v.flaggedAt ? <p className="rounded-control bg-bay-soft p-3.5 text-bay-text t-label">{child ? t('You told us this child was not yours.', 'आपने बताया कि यह आपका बच्चा नहीं था।') : t('You told us this visit was not yours.', 'आपने बताया कि यह आपका मेहमान नहीं था।')}</p> : grown && <Button tone="slab" full icon={Flag} onClick={() => setAsk(true)}>{child ? t('This is not our child', 'यह हमारा बच्चा नहीं है') : t('This was not for us', 'यह हमारे लिए नहीं था')}</Button>}
        </div>
      </Sheet>
      <Confirm open={ask} onClose={() => setAsk(false)} title={child ? t('Not your child?', 'आपका बच्चा नहीं?') : t('Not your visitor?', 'आपका मेहमान नहीं?')} body={child ? t('The supervisor will find out who the child is and why your flat was named.', 'सुपरवाइज़र पता करेंगे कि बच्चा किसका है और आपके फ्लैट का नाम क्यों लिया गया।') : t('The supervisor will check who came and why your flat was named.', 'सुपरवाइज़र जांच करेंगे।')} yes={t('Report it', 'बताएं')} busy={flag.busy} onYes={() => void flag.run({ visitId: v.id, note })}>
        <Field label={t('Anything to add', 'कुछ और बताना है')} optional className="mt-4"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Confirm>
    </>
  )
}

function Passes({ list }: { list: Pass[] }) {
  const words = useWords()
  const { t } = words
  const api = useApi()
  const many = useLived().length > 1
  const [ask, setAsk] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const cancel = useAct(api.gate.cancelPass.mutationOptions(), { touch: ['gate'], done: t('Pass cancelled', 'पास रद्द हो गया'), onDone: () => { setAsk(false); setPicked(null) } })
  const pass = list.find((p) => p.id === picked)
  const row = (p: Pass) => (
    <Row
      key={p.id}
      lead={<Tile icon={Ticket} tone={p.live ? 'enamel' : 'off'} />}
      title={<>{many && <Plate label={p.unit} size="s" className="mr-2 align-[0.1em]" />}{p.name}</>}
      sub={p.live ? passUntil(p.validTo, words) : p.status === 'cancelled' ? t('Cancelled', 'रद्द') : p.uses ? t('Used', 'इस्तेमाल हो गया') : t('Expired', 'समय निकल गया')}
      end={p.live ? <span className="text-lg font-[760] [font-stretch:90%] t-num">{p.code.slice(0, 3)} {p.code.slice(3)}</span> : undefined}
      onClick={() => setPicked(p.id)}
      className={p.live ? '' : 'text-ink-3'}
    />
  )
  const live = list.filter((p) => p.live)
  const old = list.filter((p) => !p.live)
  return (
    <div className="space-y-5">
      {live.length > 0 && <Rows>{live.map(row)}</Rows>}
      {old.length > 0 && <Section title={<span className="text-ink-2">{t('Earlier', 'पहले के')}</span>}><Rows>{old.map(row)}</Rows></Section>}
      <Sheet open={Boolean(pass)} onClose={() => setPicked(null)} title={t('Gate pass', 'गेट पास')}>
        {pass && (
          <div className="space-y-4 pb-2">
            <PassTicket pass={pass} dead={!pass.live} />
            {pass.live && <Button tone="ghost" full className="text-stop-text" onClick={() => setAsk(true)}>{t('Cancel this pass', 'पास रद्द करें')}</Button>}
            <Confirm open={ask} onClose={() => setAsk(false)} title={t(`Cancel the pass for ${pass.name}?`, `${pass.name} का पास रद्द करें?`)} body={t('The code stops working at the gate at once. Tell them, if you have sent it already.', 'कोड गेट पर तुरंत काम करना बंद कर देगा। भेज चुके हैं तो उन्हें बता दें।')} yes={t('Cancel it', 'रद्द करें')} busy={cancel.busy} onYes={() => void cancel.run({ passId: pass.id })} />
          </div>
        )}
      </Sheet>
    </div>
  )
}

function Parcels({ list }: { list: Out['gate']['parcels'] }) {
  const { t, ago } = useWords()
  const many = useLived().length > 1
  const held = list.filter((p) => p.status === 'held')
  const done = list.filter((p) => p.status !== 'held')
  return (
    <div className="space-y-5">
      {held.map((p) => (
        <div key={p.id} className="card flex items-center gap-4 p-4">
          {p.photoId ? <Photo id={p.photoId} alt={p.courier} className="size-16" /> : <Tile icon={Package} tone="bay" size={56} />}
          <div className="min-w-0 flex-1">
            <p className="font-[660]">{many && <Plate label={p.unit} size="s" className="mr-2 align-[0.1em]" />}{p.courier}{p.pieces > 1 && `, ${t(`${p.pieces} pieces`, `${p.pieces} पीस`)}`}</p>
            <p className="t-small text-ink-2">{t(`At the gate since ${ago(p.receivedAt)}`, `${ago(p.receivedAt)} से गेट पर`)}</p>
          </div>
          <div className="text-center">
            <p className="t-small text-ink-3">{t('Code', 'कोड')}</p>
            <p className="text-2xl font-[780] leading-none [font-stretch:92%] t-num">{p.code}</p>
          </div>
        </div>
      ))}
      {done.length > 0 && (
        <Section title={<span className="text-ink-2">{t('Collected', 'ले लिए')}</span>}>
          <Rows>{done.slice(0, 20).map((p) => <Row key={p.id} lead={<Tile icon={Package} />} title={p.courier} sub={t(`Given to ${p.collectedBy}, ${p.collectedAt ? ago(p.collectedAt) : ''}`, `${p.collectedBy} को दिया, ${p.collectedAt ? ago(p.collectedAt) : ''}`)} />)}</Rows>
        </Section>
      )}
    </div>
  )
}

function RulesSheet({ flat, onClose }: { /** The flat it was opened for, or anything else for the first of mine. */ flat: string | null; onClose: () => void }) {
  const { t } = useWords()
  const homes = useLived()
  const [chosen, setChosen] = useState<string | null>(null)
  const home = homes.find((h) => h.unitId === chosen) ?? homes.find((h) => h.unitId === flat) ?? homes[0]
  return (
    // Named like the line that opens it, and like the notice that told everybody about it.
    <Sheet open={flat !== null} onClose={onClose} title={t('When a delivery or cab comes', 'जब डिलीवरी या कैब आए')} sub={t('What the guard does without ringing you. You still get a note each time.', 'गार्ड बिना घंटी बजाए क्या करे। हर बार सूचना मिलेगी।')}>
      {homes.length > 1 && <FlatChoice className="mb-5" label={t('Which flat', 'कौन सा फ्लैट')} value={home?.unitId} onChange={setChosen} flats={homes.map((h) => ({ unitId: h.unitId, unit: h.label }))} />}
      {home && <RulesForm unitId={home.unitId} onDone={onClose} />}
    </Sheet>
  )
}
function RulesForm({ unitId, onDone }: { unitId: string; onDone: () => void }) {
  const api = useApi()
  const q = useQuery(api.gate.rules.queryOptions({ unitId }))
  return <Await query={q}>{(r) => <RulesFields key={unitId} rules={r} unitId={unitId} onDone={onDone} />}</Await>
}
function RulesFields({ rules, unitId, onDone }: { rules: Out['gate']['rules']; unitId: string; onDone: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const [r, setR] = useState(rules)
  const save = useAct(api.gate.setRules.mutationOptions(), { touch: ['gate'], done: t('Saved. The guard has it now.', 'सेव हो गया।'), onDone })
  return (
    <div className="space-y-6 pb-2">
      <Field label={t('Deliveries', 'डिलीवरी')}>
        <Choice label={t('Deliveries', 'डिलीवरी')} columns={3} value={r.delivery} onChange={(v) => setR({ ...r, delivery: v })} options={[{ value: 'ask', label: t('Ask me', 'पूछें') }, { value: 'allow', label: t('Let in', 'आने दें') }, { value: 'gate', label: t('Keep at gate', 'गेट पर') }]} />
      </Field>
      <Field label={t('Cabs', 'कैब')}>
        <Choice label={t('Cabs', 'कैब')} columns={2} value={r.cab} onChange={(v) => setR({ ...r, cab: v })} options={[{ value: 'ask', label: t('Ask me', 'पूछें') }, { value: 'allow', label: t('Let in', 'आने दें') }]} />
      </Field>
      <div className="card px-4">
        <Switch checked={r.callFirst} onChange={(v) => setR({ ...r, callFirst: v })} label={t('Phone us instead of the app', 'ऐप की जगह फ़ोन करें')} sub={t('For homes where nobody watches the app', 'जहां कोई ऐप नहीं देखता')} />
      </div>
      {r.callFirst && <Field label={t('Number to call', 'किस नंबर पर')}><PhoneInput value={r.homePhone} onChange={(e) => setR({ ...r, homePhone: e.target.value })} /></Field>}
      <Button size="l" full busy={save.busy} onClick={() => void save.run({ unitId, delivery: r.delivery, cab: r.cab, homePhone: r.homePhone, callFirst: r.callFirst })}>{t('Save', 'सेव करें')}</Button>
    </div>
  )
}
