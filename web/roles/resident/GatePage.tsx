import { BellRinging, Flag, Package, Plus, SlidersHorizontal, Ticket, UsersThree } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { fmtVehicle } from '@shared/format'
import { istDay } from '@shared/time'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { decidedLine, kindFace, visitorName, visitWords } from '@/features/gate/words'
import { useAct, useApi, useApiClient, usePages, type Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Choice, Field, PhoneInput, Switch, Textarea } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Photo } from '@/ui/Photo'
import { Segmented } from '@/ui/Segmented'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Facts, Row, Rows, Section, Tile } from '@/ui/Surface'
import { InviteSheet, PassTicket } from './PassSheet'
import { useRinging } from './Ring'

type Tab = 'visitors' | 'passes' | 'parcels'
type Visit = Out['gate']['history']['items'][number]
type Pass = Out['gate']['passes'][number]

export function GatePage() {
  const { t } = useWords()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab | null) ?? 'visitors'
  const [invite, setInvite] = useState(params.get('invite') === '1')
  const [rules, setRules] = useState(false)
  const api = useApi()
  const parcels = useQuery(api.gate.parcels.queryOptions({ status: 'all' }))
  const passes = useQuery(api.gate.passes.queryOptions())
  const { list, open } = useRinging()
  const held = parcels.data?.filter((p) => p.status === 'held').length ?? 0

  // A tapped notification lands here with the visit in the address: bring its question straight up.
  const asked = params.get('visit')
  useEffect(() => {
    if (asked && list.some((v) => v.id === asked)) open(asked)
  }, [asked, list, open])

  return (
    <Page title={t('Gate', 'गेट')} actions={<TopActions />}>
      {list.length > 0 && (
        <Rows>
          {list.map((v) => (
            <Row key={v.id} tone="attention" lead={<Tile icon={BellRinging} tone="bay" />} title={t(`${visitorName(v)} is at the gate`, `गेट पर ${visitorName(v)}`)} sub={t('Tap to answer', 'जवाब देने के लिए दबाएं')} onClick={() => open(v.id)} chevron />
          ))}
        </Rows>
      )}
      <Button size="l" full icon={Plus} onClick={() => setInvite(true)}>
        {t('Invite someone', 'किसी को बुलाएं')}
      </Button>
      <div className="space-y-4">
        <Segmented<Tab>
          label={t('Show', 'दिखाएं')}
          value={tab}
          onChange={(v) => setParams(v === 'visitors' ? {} : { tab: v }, { replace: true })}
          options={[
            { value: 'visitors', label: t('Visitors', 'आगंतुक') },
            { value: 'passes', label: t('Passes', 'पास'), count: passes.data?.filter((p) => p.live).length },
            { value: 'parcels', label: t('Parcels', 'पार्सल'), count: held },
          ]}
        />
        {tab === 'visitors' && <Visitors onInvite={() => setInvite(true)} />}
        {tab === 'passes' && <Await query={passes} empty={<Empty icon={Ticket} title={t('No passes yet', 'अभी कोई पास नहीं')}>{t('Invite someone and they walk straight in with a six-digit code.', 'किसी को बुलाएं, वे छह अंकों के कोड से सीधे अंदर आ जाएंगे।')}</Empty>}>{(d) => <Passes list={d} />}</Await>}
        {tab === 'parcels' && <Await query={parcels} empty={<Empty icon={Package} title={t('No parcels', 'कोई पार्सल नहीं')}>{t('Anything the guard keeps for you shows here with its collection code.', 'गार्ड जो पार्सल रखेगा वह यहां कोड के साथ दिखेगा।')}</Empty>}>{(d) => <Parcels list={d} />}</Await>}
      </div>
      <Rows>
        <Row lead={<Tile icon={UsersThree} />} title={t('House help and drivers', 'घरेलू सहायक और ड्राइवर')} sub={t('Attendance, ratings, who is in', 'हाज़िरी, रेटिंग, कौन अंदर है')} to="/resident/helpers" />
        <Row lead={<Tile icon={SlidersHorizontal} />} title={t('When a delivery or cab comes', 'जब डिलीवरी या कैब आए')} sub={t('Ask me, let them in, or keep at the gate', 'पूछें, आने दें, या गेट पर रखें')} onClick={() => setRules(true)} chevron />
      </Rows>
      <InviteSheet open={invite} onClose={() => setInvite(false)} />
      <RulesSheet open={rules} onClose={() => setRules(false)} />
    </Page>
  )
}

function Visitors({ onInvite }: { onInvite: () => void }) {
  const client = useApiClient()
  const { t, day, time } = useWords()
  const [picked, setPicked] = useState<Visit | null>(null)
  const { query: q, items, more, loadMore, loadingMore } = usePages('gate', 'history', {}, (before) => client.gate.history.query({ before }), (v) => v.createdAt)
  const days = [...new Set(items.map((v) => istDay(v.createdAt)))]
  return (
    <Await query={q} isEmpty={() => !items.length} empty={<Empty icon={UsersThree} title={t('No visitors yet', 'अभी कोई नहीं आया')} action={<Button tone="slab" onClick={onInvite}>{t('Invite someone', 'किसी को बुलाएं')}</Button>}>{t('Everyone who comes to your flat is listed here, with who let them in.', 'आपके फ्लैट में आने वाले सभी यहां दिखेंगे।')}</Empty>}>
      {() => (
        <div className="space-y-5">
          {days.map((d) => (
            <Section key={d} title={<span className="text-ink-2">{day(d)}</span>}>
              <Rows>
                {items
                  .filter((v) => istDay(v.createdAt) === d)
                  .map((v) => {
                    const s = visitWords[v.status]
                    const face = kindFace[v.kind]
                    return <Row key={v.id} lead={<Tile icon={face.icon} tone={v.status === 'denied' ? 'stop' : v.status === 'inside' ? 'go' : 'off'} />} title={visitorName(v)} sub={<><span className="t-num">{time(v.createdAt)}</span>{decidedLine(v, t) && ` · ${decidedLine(v, t)}`}</>} end={<Status tone={s.tone} live={s.live}>{t(s.en, s.hi)}</Status>} onClick={() => setPicked(v)} />
                  })}
              </Rows>
            </Section>
          ))}
          {more && <Button tone="slab" full busy={loadingMore} onClick={loadMore}>{t('Show older', 'और पुराने')}</Button>}
          <VisitSheet visit={picked} onClose={() => setPicked(null)} />
        </div>
      )}
    </Await>
  )
}

function VisitSheet({ visit, onClose }: { visit: Visit | null; onClose: () => void }) {
  const api = useApi()
  const { t, day, time } = useWords()
  const [note, setNote] = useState('')
  const [ask, setAsk] = useState(false)
  // Held while the sheet slides away, so its words do not vanish first.
  const [kept, setKept] = useState(visit)
  if (visit && visit !== kept) setKept(visit)
  const flag = useAct(api.gate.flag.mutationOptions(), { touch: ['gate'], done: t('Thank you. The supervisor will look into it.', 'धन्यवाद। सुपरवाइज़र इसे देखेंगे।'), onDone: () => { setAsk(false); onClose() } })
  const v = kept
  if (!v) return null
  const s = visitWords[v.status]
  return (
    <>
      <Sheet open={Boolean(visit) && !ask} onClose={onClose} title={visitorName(v)} sub={t(kindFace[v.kind].en, kindFace[v.kind].hi)}>
        <div className="space-y-5 pb-2">
          <Status tone={s.tone} live={s.live}>{t(s.en, s.hi)}</Status>
          {v.photoId && <Photo id={v.photoId} alt={t('Photo taken at the gate', 'गेट पर ली गई फ़ोटो')} className="aspect-[4/3] w-full" />}
          <Facts
            items={[
              [t('Came', 'आए'), `${day(v.createdAt)}, ${time(v.createdAt)}`],
              [t('Went in', 'अंदर गए'), v.enteredAt && time(v.enteredAt)],
              [t('Left', 'गए'), v.leftAt && (v.leftVia === 'system' ? t('Not recorded', 'दर्ज नहीं') : time(v.leftAt))],
              [t('Answer', 'जवाब'), decidedLine(v, t)],
              [t('Vehicle', 'गाड़ी'), v.vehicleNo && fmtVehicle(v.vehicleNo)],
              [t('People', 'लोग'), v.people > 1 ? v.people : null],
              [t('Gate', 'गेट'), v.gate],
              [t('Guard', 'गार्ड'), v.guard],
              [t('Note', 'नोट'), v.note],
            ]}
          />
          {v.flaggedAt ? <p className="rounded-control bg-bay-soft p-3.5 text-bay-text t-label">{t('You told us this visit was not yours.', 'आपने बताया कि यह आपका मेहमान नहीं था।')}</p> : <Button tone="slab" full icon={Flag} onClick={() => setAsk(true)}>{t('This was not for us', 'यह हमारे लिए नहीं था')}</Button>}
        </div>
      </Sheet>
      <Confirm open={ask} onClose={() => setAsk(false)} title={t('Not your visitor?', 'आपका मेहमान नहीं?')} body={t('The supervisor will check who came and why your flat was named.', 'सुपरवाइज़र जांच करेंगे।')} yes={t('Report it', 'बताएं')} busy={flag.busy} onYes={() => void flag.run({ visitId: v.id, note })}>
        <Field label={t('Anything to add', 'कुछ और बताना है')} optional className="mt-4"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Confirm>
    </>
  )
}

function Passes({ list }: { list: Pass[] }) {
  const { t, day, time } = useWords()
  const api = useApi()
  const [picked, setPicked] = useState<string | null>(null)
  const cancel = useAct(api.gate.cancelPass.mutationOptions(), { touch: ['gate'], done: t('Pass cancelled', 'पास रद्द हो गया'), onDone: () => setPicked(null) })
  const pass = list.find((p) => p.id === picked)
  const row = (p: Pass) => (
    <Row
      key={p.id}
      lead={<Tile icon={Ticket} tone={p.live ? 'enamel' : 'off'} />}
      title={p.name}
      sub={p.live ? t(`Until ${day(p.validTo)}, ${time(p.validTo)}`, `${day(p.validTo)}, ${time(p.validTo)} तक`) : p.status === 'cancelled' ? t('Cancelled', 'रद्द') : p.uses ? t('Used', 'इस्तेमाल हो गया') : t('Expired', 'समय निकल गया')}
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
            {pass.live && <Button tone="ghost" full className="text-stop-text" busy={cancel.busy} onClick={() => void cancel.run({ passId: pass.id })}>{t('Cancel this pass', 'पास रद्द करें')}</Button>}
          </div>
        )}
      </Sheet>
    </div>
  )
}

function Parcels({ list }: { list: Out['gate']['parcels'] }) {
  const { t, ago } = useWords()
  const held = list.filter((p) => p.status === 'held')
  const done = list.filter((p) => p.status !== 'held')
  return (
    <div className="space-y-5">
      {held.map((p) => (
        <div key={p.id} className="card flex items-center gap-4 p-4">
          {p.photoId ? <Photo id={p.photoId} alt={p.courier} className="size-16" /> : <Tile icon={Package} tone="bay" size={56} />}
          <div className="min-w-0 flex-1">
            <p className="font-[660]">{p.courier}{p.pieces > 1 && `, ${t(`${p.pieces} pieces`, `${p.pieces} पीस`)}`}</p>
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

function RulesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe()
  const { t } = useWords()
  const home = me.homes.find((h) => h.status === 'active')
  return (
    <Sheet open={open} onClose={onClose} title={t('Standing rules', 'स्थायी नियम')} sub={t('What the guard does without ringing you. You still get a note each time.', 'गार्ड बिना घंटी बजाए क्या करे। हर बार सूचना मिलेगी।')}>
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
