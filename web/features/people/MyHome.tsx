import { Broom, CaretRight, HouseLine, Phone, Plus, Truck, UserPlus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { fmtPhone } from '@shared/format'
import { count } from '@shared/money'
import { fmtDate } from '@shared/time'
import { useCodes, useMe, useSociety } from '@/app/me'
import { useApi, type Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { goto, useParam } from '@/lib/nav'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { FlatChoice } from '@/ui/FlatChoice'
import { Page } from '@/ui/Page'
import { Row, Rows, Section, Tile } from '@/ui/Surface'
import { AnotherFlat } from './AnotherFlat'
import { DoorScene } from './DoorScene'
import { AddFamily, FamilySheet } from './Family'
import { Listed } from './Listed'
import { VehicleRow, type VehicleLine } from './plates'
import { VehicleSheet } from './VehicleSheet'
import { dated, everyone, first, floorWords, relationWords } from './words'

export type MyFlat = Out['people']['myHome'][number]
export type MyPerson = MyFlat['people'][number]

/** My front door: who lives behind it, what they drive, and what the gate and the office know about us. */
export function MyHome() {
  const api = useApi()
  const me = useMe()
  const { t } = useWords()
  const q = useQuery(api.people.myHome.queryOptions())
  const [chosen, setChosen] = useParam('flat')
  const [another, setAnother] = useState(false)
  const asked = me.homes.filter((h) => h.status === 'pending')
  // In the order every other page has them, so that the first flat is the same one everywhere.
  const place = (unitId: string) => me.homes.findIndex((h) => h.unitId === unitId)
  return (
    <Page title={t('My home', 'मेरा घर')} back="/resident/society" className="min-[900px]:max-w-6xl">
      <Await query={q} skeleton={<div className="space-y-6"><Skeleton className="h-48 rounded-card" /><SkeletonRows /></div>} empty={<Empty icon={HouseLine} title={t('No flat is linked to you yet', 'अभी आपसे कोई फ्लैट नहीं जुड़ा')}>{t('Ask the office to add you to your flat.', 'ऑफिस से अपने फ्लैट में जुड़वाएं।')}</Empty>}>
        {(list) => {
          const flats = list.toSorted((a, b) => place(a.id) - place(b.id))
          const flat = flats.find((f) => f.id === chosen) ?? flats[0]!
          return (
            <div className="space-y-6">
              {flats.length + asked.length > 1 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <FlatChoice label={t('Which flat', 'कौन सा फ्लैट')} value={flat.id} onChange={setChosen} flats={flats.map((f) => ({ unitId: f.id, unit: f.label }))} />
                  {asked.map((h) => <span key={h.unitId} className="t-label text-ink-2">{t(`${h.label} is with the office`, `${h.label} ऑफिस के पास है`)}</span>)}
                </div>
              )}
              <OneFlat key={flat.id} flat={flat} onAnother={() => setAnother(true)} />
            </div>
          )
        }}
      </Await>
      <AnotherFlat open={another} onClose={() => setAnother(false)} />
    </Page>
  )
}

function OneFlat({ flat, onAnother }: { flat: MyFlat; onAnother: () => void }) {
  const { t } = useWords()
  const [adding, setAdding] = useState(false)
  const [person, setPerson] = useState<string | null>(null)
  const [car, setCar] = useState<VehicleLine | 'new' | null>(null)
  const codes = useCodes()
  const me = flat.people.find((p) => p.isMe)
  const live = flat.livesHere
  // A child with a phone may look. Who belongs to the flat is for the grown-ups to say.
  const grown = useMe().can('gate.approve')
  return (
    <div className="grid items-start gap-6 min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-6">
        <figure>
          <DoorScene label={flat.label} floor={flat.floor} people={live ? flat.people : []} className="relative h-[196px] overflow-hidden rounded-card" />
          <figcaption className="mt-2.5 px-1 t-label text-ink-2">
            {[t(`Tower ${flat.tower}`, `टावर ${flat.tower}`), floorWords(flat.floor, t), flat.layout, t(`${count(flat.areaSqft)} sq ft`, `${count(flat.areaSqft)} वर्ग फुट`)].join(' · ')}
          </figcaption>
        </figure>
        <Section title={live ? t('Who lives here', 'यहां कौन रहता है') : t('Your side of this flat', 'इस फ्लैट में आपकी ओर से')} action={grown && <Button size="s" tone="slab" icon={UserPlus} className="min-h-11" onClick={() => setAdding(true)}>{t('Add', 'जोड़ें')}</Button>}>
          <Rows>
            {flat.people.map((p) => (
              <Row
                key={p.id}
                lead={<Avatar name={p.name} size={46} />}
                title={<>{p.name}{p.isMe && <span className="font-[500] text-ink-3"> {t('(you)', '(आप)')}</span>}</>}
                sub={personLine(p, t)}
                end={grown && p.phone && !p.onApp && !p.isMe ? <span className="t-label text-enamel-text">{codes ? t('Send the link', 'लिंक भेजें') : t('Needs a link', 'लिंक चाहिए')}</span> : undefined}
                onClick={() => setPerson(p.id)}
                chevron
              />
            ))}
          </Rows>
          {flat.others.length > 0 && <Others flat={flat} />}
        </Section>
        {live && (grown || flat.vehicles.length > 0) && (
          <Section title={t('Our vehicles', 'हमारी गाड़ियां')} action={grown && flat.vehicles.length ? <Button size="s" tone="slab" icon={Plus} className="min-h-11" onClick={() => setCar('new')}>{t('Add', 'जोड़ें')}</Button> : undefined}>
            {flat.vehicles.length ? (
              <Rows>{flat.vehicles.map((v) => <VehicleRow key={v.id} vehicle={v} onEdit={grown ? () => setCar(v) : undefined} />)}</Rows>
            ) : (
              <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
                <p className="min-w-0 flex-1 text-ink-2">{t('Add your car or scooter and the guard knows it is yours.', 'अपनी गाड़ी जोड़ें, गार्ड को पता रहेगा कि यह आपकी है।')}</p>
                <Button tone="slab" icon={Plus} onClick={() => setCar('new')}>{t('Add a vehicle', 'गाड़ी जोड़ें')}</Button>
              </div>
            )}
          </Section>
        )}
      </div>
      <div className="min-w-0 space-y-6">
        {me && live && grown && <Listed person={me} />}
        <Known flat={flat} />
        <Rows>
          {live && <Row lead={<Tile icon={Broom} />} title={t('House help and drivers', 'घरेलू सहायक और ड्राइवर')} sub={t('Who comes, and on which days', 'कौन आता है, और किस दिन')} to="/resident/helpers" />}
          <Row lead={<Tile icon={Truck} />} title={t('Moving, repairs, taking goods out', 'शिफ्टिंग, मरम्मत, सामान बाहर')} sub={t('Ask the office for a permit', 'ऑफिस से अनुमति लें')} to="/resident/permits" />
          {grown && <Row lead={<Tile icon={HouseLine} />} title={t('I have another flat here', 'यहां मेरा एक और फ्लैट है')} sub={t('The office checks and links it', 'ऑफिस जांच कर जोड़ देगा')} onClick={onAnother} chevron />}
        </Rows>
      </div>
      <AddFamily open={adding} onClose={() => setAdding(false)} flat={flat} />
      <FamilySheet person={flat.people.find((p) => p.id === person) ?? null} flat={flat} onClose={() => setPerson(null)} />
      <VehicleSheet open={car !== null} onClose={() => setCar(null)} unitId={flat.id} unit={flat.label} vehicle={car === 'new' ? null : car} />
    </div>
  )
}

function personLine(p: MyPerson, t: (en: string, hi: string) => string): string {
  const who = p.child ? t('Child', 'बच्चा') : t(relationWords[p.relation].en, relationWords[p.relation].hi)
  const contact = p.primary ? t(', main contact', ', मुख्य संपर्क') : ''
  const app = p.child ? '' : p.onApp ? t('Uses the app', 'ऐप पर हैं') : p.phone ? t('Not on the app yet', 'अभी ऐप पर नहीं') : t('No mobile number yet', 'मोबाइल नंबर नहीं है')
  return [`${who}${contact}`, app].filter(Boolean).join(' · ')
}

/** Tenants see who owns the flat, and an owner who has let it sees who is in it. Names only. */
function Others({ flat }: { flat: MyFlat }) {
  const { t } = useWords()
  const list = everyone(flat.others.map((o) => o.name), t)
  const owner = flat.others.every((o) => o.relation === 'owner')
  return <p className="mt-2.5 px-1 t-label text-ink-2">{flat.livesHere ? (owner ? t(`Owned by ${list}, who lives elsewhere.`, `मालिक ${list}, जो कहीं और रहते हैं।`) : t(`Also linked to this flat: ${list}.`, `इस फ्लैट से जुड़े अन्य लोग: ${list}।`)) : t(`Living here now: ${list}. The gate rings them, not you.`, `अभी यहां रहते हैं: ${list}। गेट की घंटी उन्हें जाती है, आपको नहीं।`)}</p>
}

/** Said plainly, so that nobody has to wonder. */
function Known({ flat }: { flat: MyFlat }) {
  const api = useApi()
  const grown = useMe().can('gate.approve')
  const society = useSociety()
  const { t } = useWords()
  const rules = useQuery(api.gate.rules.queryOptions({ unitId: flat.id }, { enabled: flat.livesHere }))
  const r = rules.data
  // Only a phone with the app on it can be rung.
  const rings = flat.people.filter((p) => p.onApp && !p.child && p.livesHere)
  const answer = { ask: t('Ask us', 'हमसे पूछें'), allow: t('Let in, then tell us', 'आने दें, फिर बताएं'), gate: t('Keep at the gate', 'गेट पर रखें') }
  const gate: [string, string | null][] = [
    [t('Rings', 'घंटी जाती है'), r?.callFirst ? t(`${fmtPhone(r.homePhone)} first`, `पहले ${fmtPhone(r.homePhone)}`) : rings.length ? everyone(rings.map((p) => first(p.name)), t) : t('Nobody yet', 'अभी किसी को नहीं')],
    [t('Deliveries', 'डिलीवरी'), r ? answer[r.delivery] : null],
    [t('Cabs', 'कैब'), r ? answer[r.cab] : null],
    [t('Guards see', 'गार्ड को दिखता है'), t('Names and vehicles. Phone numbers are partly hidden.', 'नाम और गाड़ियां। फ़ोन नंबर आधे छिपे रहते हैं।')],
  ]
  const office: [string, string | null][] = [
    [t('Has', 'रिकॉर्ड में'), t('Names, mobile numbers, and the size of the flat, which sets the bill.', 'नाम, मोबाइल नंबर, और फ्लैट का साइज़, जिससे बिल बनता है।')],
    [t('Here since', 'कब से'), flat.livesHere && flat.since ? dated(fmtDate(flat.since, { year: true }), t) : null],
  ]
  return (
    <section className="card overflow-hidden">
      {flat.livesHere && (
        <div className="px-4 pb-1.5 pt-4">
          <div className="mb-3 flex items-center justify-between gap-3"><h2 className="t-heading">{t('What the gate knows', 'गेट को क्या पता है')}</h2></div>
          <Lines items={gate} />
          {grown && <Link to={`/resident/gate?rules=${flat.id}`} viewTransition onClick={() => goto('push')} className="mt-1.5 flex min-h-11 items-center gap-1.5 t-label text-enamel-text">
            <span className="min-w-0">{t('Change what happens with deliveries and cabs', 'डिलीवरी और कैब के नियम बदलें')}</span>
            <CaretRight size={14} weight="bold" className="shrink-0" aria-hidden />
          </Link>}
        </div>
      )}
      <div className={flat.livesHere ? 'border-t border-line p-4' : 'p-4'}>
        <h2 className="mb-3 t-heading">{t('What the office knows', 'ऑफिस को क्या पता है')}</h2>
        <Lines items={office} />
        {society.helpdesk.phone && (
          <a href={`tel:${society.helpdesk.phone}`} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-slab px-4 t-label active:scale-[0.98]">
            <Phone size={18} weight="bold" aria-hidden />
            {t('Something is wrong? Call the office', 'कुछ गलत है? ऑफिस को फ़ोन करें')}
          </a>
        )}
      </div>
    </section>
  )
}
const Lines = ({ items }: { items: [string, string | null][] }) => (
  <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 t-label">
    {items.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-ink-3">{k}</dt><dd className="m-0 font-[600]">{v}</dd></div>)}
  </dl>
)
