import { BellRinging, BellSlash, CalendarCheck, CaretRight, CheckCircle, CurrencyInr, HandHeart, House, IdentificationCard, Megaphone, Package, Plus, Siren, Star, Sun, UsersThree, Wrench, type Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import type { TreeId } from '@shared/catalog'
import { rupees } from '@shared/money'
import { dayPart, fmtClock, fmtDate, greeting, HOUR, istDay, minutesOf } from '@shared/time'
import { isOpen, saysIfFixed } from '@shared/tickets'
import { placeHi } from '@shared/placeWords'
import type { VisitKind } from '@shared/visits'
import { HomeScene, type Actor } from '@/art/HomeScene'
import { lights } from '@/art/light'
import { useMe, useSociety } from '@/app/me'
import { usePush } from '@/app/push'
import { TopActions } from '@/app/Shell'
import { toVisits, useSpan, whole } from '@/features/community/words'
import { useRinging } from '@/features/gate/ringing'
import { toAnswer, visitorName } from '@/features/gate/words'
import { toPayBy, type Part } from '@/features/money/toPay'
import { helperWords } from '@/features/people/words'
import { Asking } from '@/features/tickets/Asking'
import { categoryIcon } from '@/features/tickets/face'
import { TimeLeft } from '@/features/tickets/TimeLeft'
import { saysNow, titleOf } from '@/features/tickets/words'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useNow, useStored, useWide } from '@/lib/hooks'
import { dateHi, useWords } from '@/lib/i18n'
import { useGo } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Empty, SkeletonRows, Trouble } from '@/ui/Feedback'
import { Lamp } from '@/ui/Lamp'
import { Plate } from '@/ui/Plate'
import { Row, Rows, Section, Tile } from '@/ui/Surface'
import { InviteSheet } from './PassSheet'

type Ticket = Out['tickets']['mine']['items'][number]

export function Home() {
  const me = useMe()
  return me.homes.length ? <Today /> : <NoFlat />
}

/** The office has taken this person off their flat, or has not linked one yet. */
function NoFlat() {
  const { t } = useWords()
  const { helpdesk } = useSociety()
  return (
    <div className="mx-auto grid min-h-[70dvh] max-w-md place-items-center px-4">
      <Empty icon={House} title={t('No flat is linked to you', 'आपसे कोई फ्लैट जुड़ा नहीं है')} action={<CallButton phone={helpdesk.phone} name={t('the office', 'ऑफिस')} full />}>
        {t('The office can add you to your flat. Your account and your past complaints are safe.', 'ऑफिस आपको आपके फ्लैट से जोड़ सकता है। आपका अकाउंट और पुरानी शिकायतें सुरक्षित हैं।')}
      </Empty>
    </div>
  )
}

/**
 * What matters to this flat in the next few minutes, in order: who is at the gate, what needs an answer, who is on the way.
 * The scene above says the same thing as a picture.
 */
function Today() {
  const api = useApi()
  const me = useMe()
  const society = useSociety()
  const { t, day } = useWords()
  const span = useSpan()
  const wide = useWide()
  const now = useNow(60_000)
  const { list: ringing, open: openRing } = useRinging()
  const [invite, setInvite] = useState(false)
  const flats = me.homes.filter((h) => h.status === 'active')
  // An owner who has let the flat keeps the bills; its gate belongs to the tenants.
  const lived = flats.find((h) => h.livesHere)
  const lives = Boolean(lived)
  // A child with a phone sees what goes on at the gate, and a grown-up answers it.
  const grown = me.can('gate.approve')
  const home = lived ?? flats[0] ?? me.homes[0]!

  const tickets = useQuery(api.tickets.mine.queryOptions({}))
  const own = useQuery(api.billing.myBills.queryOptions({}))
  // Somebody with several flats is told about the one that owes, which is also where the bills page opens.
  const other = own.data?.outstandingPaise === 0 ? own.data.flats.find((f) => f.outstandingPaise > 0)?.unitId : undefined
  const theirs = useQuery(api.billing.myBills.queryOptions({ unitId: other }, { enabled: Boolean(other) }))
  const bills = other ? theirs : own
  const parcels = useQuery(api.gate.parcels.queryOptions({ status: 'held' }))
  const history = useQuery(api.gate.history.queryOptions({}))
  const passes = useQuery(api.gate.passes.queryOptions())
  const helpers = useQuery(api.helpers.mine.queryOptions({}))
  const notices = useQuery(api.community.notices.queryOptions({}))
  const bookings = useQuery(api.amenities.mine.queryOptions())
  const pulse = useQuery(api.community.pulse.queryOptions())
  const checkIn = useQuery(api.care.myCheckIn.queryOptions(undefined, { enabled: society.features.wellbeing }))

  const mine = tickets.data?.items ?? []
  // At the end of a month two bills are often open, and only the older one is wanted now.
  const [first, ...later] = bills.data ? toPayBy(bills.data) : []
  const toConfirm = mine.filter((x) => x.status === 'resolved' && saysIfFixed(x, me.homes, me.child))
  const moving = mine.filter((x) => x.status === 'on_the_way' || x.status === 'in_progress')
  const others = mine.filter((x) => isOpen(x.status) && !moving.includes(x))
  const inside = history.data?.items.filter((v) => v.status === 'inside' && v.kind !== 'child_exit' && istDay(v.createdAt) === istDay(now)) ?? []
  const coming = history.data?.items.filter((v) => v.status === 'approved') ?? []
  const watched = grown ? [] : (history.data?.items.filter((v) => v.status === 'waiting') ?? [])
  const urgent = notices.data?.items.filter((n) => (n.needsAck ? !n.ackAt : n.kind === 'urgent' && !n.readAt)) ?? []
  const fresh = notices.data?.items.filter((n) => !urgent.includes(n)).slice(0, 3) ?? []
  const guests = passes.data?.filter((p) => p.live && istDay(p.validFrom) <= istDay(now)) ?? []
  const next = toVisits(bookings.data?.upcoming ?? []).filter((v) => v.startsAt.getTime() - now < 36 * HOUR).slice(0, 2)
  // Nobody has come to this flat yet: a family that has just moved in, of whom the gate knows only the one the office wrote down.
  const settling = useQuery(api.people.myHome.queryOptions(undefined, { enabled: lives && grown && history.data?.items.length === 0 })).data?.find((f) => f.livesHere && f.people.length < 2 && !f.vehicles.length)
  // What could not be fetched must not look as if it were not there.
  const missing = [tickets, bills, parcels, notices, passes].filter((q) => q.isError && q.data === undefined)

  // Whoever is drawn is on the way to this door. A child who wants to go out alone is not.
  const drawn = (visits: { id: string; kind: VisitKind }[], state: Actor['state']) => visits.flatMap(({ id, kind }): Actor[] => (kind === 'child_exit' ? [] : [{ id, kind, state }]))
  const actors: Actor[] = [
    ...drawn([...ringing.filter((v) => v.societyId === society.id), ...watched], 'waiting'),
    ...drawn(coming, 'coming'),
    ...moving.map((x): Actor => ({ id: x.id, kind: 'crew', state: x.status === 'on_the_way' ? 'coming' : 'here' })),
    ...drawn(inside.slice(0, 1), 'here'),
  ].slice(0, 4)

  const alerts = useAlertsCard()
  const light = lights[dayPart(now)]
  const hello = { morning: t('Good morning', 'सुप्रभात'), afternoon: t('Good afternoon', 'नमस्ते'), evening: t('Good evening', 'शुभ संध्या') }[greeting(now)]
  const loading = tickets.isPending || bills.isPending
  const cards: ReactNode[] = [
    ...ringing.map((v) => <NowCard key={v.id} icon={BellRinging} tone="bay" live title={t(`${visitorName(v)} is at the gate`, `गेट पर ${visitorName(v)}`)} sub={toAnswer(v, society.id, t)} onClick={() => openRing(v.id)} />),
    ...watched.map((v) => <NowCard key={v.id} icon={BellRinging} tone="bay" live title={t(`${visitorName(v)} is at the gate`, `गेट पर ${visitorName(v)}`)} sub={t('A grown-up at home has to answer', 'जवाब घर के किसी बड़े को देना है')} to="/resident/gate" />),
    checkIn.data?.on && !checkIn.data.done && <CheckInCard key="well" />,
    ...urgent.map((n) => <NowCard key={n.id} icon={Megaphone} tone="stop" title={n.title} sub={n.needsAck ? t('Please confirm you have read this', 'कृपया पढ़कर पुष्टि करें') : t('Urgent notice', 'ज़रूरी सूचना')} to={`/resident/society/notices/${n.id}`} />),
    ...toConfirm.map((x) => <Asking key={x.id} ticket={x} />),
    ...moving.map((x) => <MovingCard key={x.id} ticket={x} />),
    ...(parcels.data ?? []).slice(0, 2).map((p) => (
      <NowCard key={p.id} icon={Package} tone="bay" title={t(`${p.courier} parcel at the gate`, `गेट पर ${p.courier} का पार्सल`)} sub={t('Show this code to collect it', 'लेने के लिए यह कोड दिखाएं')} to="/resident/gate?tab=parcels" end={<span className="text-2xl font-[780] [font-stretch:92%] t-num">{p.code}</span>} />
    )),
    first && <BillCard key="bill" bill={bills.data!} first={first} more={later.length > 0} many={flats.length > 1} grown={grown} />,
    settling && <NowCard key="settling" icon={UsersThree} tone="enamel" title={<>{t('Who else lives in ', '')}<span className="whitespace-nowrap">{settling.label}</span>{t('?', ' में और कौन रहता है?')}</>} sub={t('Add your family and vehicles, and the gate knows them', 'परिवार और गाड़ियां जोड़ें, गेट उन्हें पहचानेगा')} to="/resident/home" />,
    lives && grown && alerts.show && <AlertsCard key="alerts" alerts={alerts} />,
    ...others.slice(0, 2).map((x) => <NowCard key={x.id} icon={categoryIcon(x.category)} title={titleOf(x, t)} sub={saysNow(x, t)} end={<TimeLeft ticket={x} />} to={`/resident/complaints/${x.id}`} />),
    pulse.data?.due && !ringing.length && <NowCard key="pulse" icon={Star} title={t('How is life here?', 'यहां रहना कैसा लग रहा है?')} sub={t('One question, once every three months', 'तीन महीने में एक सवाल')} to="/resident/society/pulse" />,
  ].filter(Boolean)

  const today = (
    <div className="space-y-6">
      {(guests.length > 0 || next.length > 0 || (helpers.data?.items.length ?? 0) > 0) && (
        <Section title={next.some((v) => istDay(v.startsAt) !== istDay(now)) ? t('Today and tomorrow', 'आज और कल') : t('Today', 'आज')}>
          <Rows>
            {guests.slice(0, 3).map((p) => (
              <Row key={p.id} lead={<Tile icon={HandHeart} tone="enamel" />} title={p.name} sub={t('Expected. The pass is with the gate.', 'आने वाले हैं। गेट पर पास है।')} end={<span className="font-[720] [font-stretch:90%] t-num">{p.code.slice(0, 3)} {p.code.slice(3)}</span>} to="/resident/gate?tab=passes" chevron={false} />
            ))}
            {next.map((v) => (
              <Row key={v.key} lead={<Tile icon={CalendarCheck} tone="go" />} title={t(v.first.amenity, placeHi(v.first.amenity))} sub={whole(`${day(v.startsAt)}, ${span(v)}`)} end={v.first.status === 'pending' ? <span className="t-small text-bay-text">{t('Waiting for the office', 'ऑफिस से मंज़ूरी बाकी')}</span> : undefined} to={`/resident/society/bookings?id=${v.first.id}`} />
            ))}
            {helpers.data?.items.slice(0, 4).map((h) => <HelperRow key={h.linkId} helper={h} />)}
          </Rows>
        </Section>
      )}
      {fresh.length > 0 && (
        <Section title={t('Notice board', 'सूचना पट्ट')} action={<SeeAll to="/resident/society/notices" />}>
          <Rows>
            {fresh.map((n) => (
              <Row key={n.id} title={<span className="flex items-center gap-2">{!n.readAt && <Lamp tone="enamel" />}{n.title}</span>} sub={<span className="line-clamp-2">{n.body}</span>} to={`/resident/society/notices/${n.id}`} />
            ))}
          </Rows>
        </Section>
      )}
    </div>
  )

  return (
    <div className="mx-auto w-full max-w-6xl">
      <header className={cx('relative overflow-hidden', wide ? 'mx-6 mt-5 rounded-card' : '')}>
        <HomeScene home={{ ...home, tower: home.tower }} tree={society.tree as TreeId} actors={actors} parcels={parcels.data?.length ?? 0} at={now} className={wide ? 'h-[19rem]' : 'h-[20.5rem] pt-[var(--safe-top)]'} />
        <div className={cx('absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4 pt-[calc(1rem+var(--safe-top))]', light.dark ? 'text-white' : 'text-[#14201a]')}>
          <div className="min-w-0 pl-1">
            <p className="t-label opacity-85">{hello},</p>
            <h1 className="line-clamp-2 text-[1.75rem] font-[800] leading-[1.05] [font-stretch:114%] [overflow-wrap:anywhere]">{me.user.name.split(' ')[0]}</h1>
          </div>
          <div className={cx('flex items-center gap-1.5', light.dark ? '[&>button:first-child]:text-white [&>button:first-child:hover]:bg-white/15' : '[&>button:first-child]:text-[#14201a]')}>
            <TopActions />
          </div>
        </div>
      </header>

      <div className={cx('relative space-y-6 px-4 pb-8 md:px-6', wide ? 'mt-6 grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-6 space-y-0' : '-mt-5')}>
        <div className="space-y-6">
          <QuickActions onInvite={() => setInvite(true)} canInvite={lives && grown} lives={lives} />
          <Section title={cards.length || missing.length ? t('Right now', 'अभी') : undefined}>
            {loading ? (
              <SkeletonRows rows={2} />
            ) : (
              <ul className="space-y-2.5">
                <AnimatePresence initial={false} mode="popLayout">
                  {cards.map((c) => (
                    <motion.li key={(c as { key: string }).key} layout initial={{ opacity: 0, y: -18, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 60, transition: { duration: 0.16 } }} transition={spring.calm}>
                      {c}
                    </motion.li>
                  ))}
                </AnimatePresence>
                {missing.length > 0 && (
                  <li className="card">
                    <Trouble compact error={missing[0]!.error} retry={() => missing.forEach((q) => void q.refetch())} />
                  </li>
                )}
                {!cards.length && !missing.length && (
                  <li className="card flex items-center gap-4 p-5">
                    <CheckCircle size={38} weight="duotone" className="shrink-0 text-go-text" aria-hidden />
                    <div>
                      <p className="t-heading">{t('All quiet', 'सब ठीक है')}</p>
                      <p className="t-label text-ink-2">{t('Nothing needs you right now.', 'अभी आपको कुछ करने की ज़रूरत नहीं।')}</p>
                    </div>
                  </li>
                )}
              </ul>
            )}
          </Section>
          {!wide && today}
        </div>
        {wide && today}
      </div>
      {grown && <InviteSheet open={invite} onClose={() => setInvite(false)} />}
    </div>
  )
}

/** The four things people open the app for, always in the same place. Whoever has let the flat has bills and tenants instead of guests. */
function QuickActions({ onInvite, canInvite, lives }: { onInvite: () => void; canInvite: boolean; lives: boolean }) {
  const go = useGo()
  const { t } = useWords()
  const items: { icon: Icon; label: string; run: () => void; sos?: boolean }[] = [
    canInvite ? { icon: Plus, label: t('Invite', 'बुलाएं'), run: onInvite } : lives ? { icon: IdentificationCard, label: t('Gate', 'गेट'), run: () => go('/resident/gate', 'tab') } : { icon: CurrencyInr, label: t('Bills', 'बिल'), run: () => go('/resident/bills', 'tab') },
    { icon: Wrench, label: t('Complain', 'शिकायत'), run: () => go('/resident/complaints/new') },
    lives ? { icon: CalendarCheck, label: t('Book', 'बुकिंग'), run: () => go('/resident/society/bookings') } : { icon: House, label: t('My flat', 'मेरा फ्लैट'), run: () => go('/resident/home') },
    { icon: Siren, label: 'SOS', run: () => go('/resident/sos'), sos: true },
  ]
  return (
    <div className="grid grid-cols-4 rounded-card bg-card p-2 shadow-lift">
      {items.map((i) => (
        <button key={i.label} type="button" onClick={() => { haptic('tap'); i.run() }} className="flex flex-col items-center gap-1.5 rounded-2xl py-2.5 transition-transform active:scale-90">
          <span className={cx('grid size-12 place-items-center rounded-[34%] text-white enamelled', i.sos ? 'bg-stop' : 'bg-enamel')}>
            <i.icon size={25} weight="bold" aria-hidden />
          </span>
          <span className="t-label">{i.label}</span>
        </button>
      ))}
    </div>
  )
}

const SeeAll = ({ to }: { to: string }) => {
  const go = useGo()
  const { t } = useWords()
  return (
    <Button size="s" tone="ghost" onClick={() => go(to)}>
      {t('See all', 'सभी देखें')}
    </Button>
  )
}

function NowCard({ icon, tone = 'off', live, title, sub, end, to, onClick }: { icon: Icon; tone?: 'off' | 'enamel' | 'go' | 'stop' | 'bay'; live?: boolean; title: ReactNode; sub?: ReactNode; end?: ReactNode; to?: string; onClick?: () => void }) {
  const go = useGo()
  return (
    <button type="button" onClick={() => (to ? go(to) : onClick?.())} className={cx('flex w-full items-center gap-3.5 rounded-card bg-card p-4 text-left transition-transform duration-100 active:scale-[0.985]', live ? 'shadow-[inset_0_0_0_2.5px_var(--bay)]' : 'shadow-[inset_0_0_0_1px_var(--line)]')}>
      <Tile icon={icon} tone={tone} size={46} />
      <span className="min-w-0 flex-1">
        <span className="block font-[680] leading-snug [overflow-wrap:anywhere]">{title}</span>
        {sub && <span className="mt-0.5 block t-label text-ink-2">{sub}</span>}
      </span>
      {end ?? <CaretRight size={18} weight="bold" className="shrink-0 text-ink-3" aria-hidden />}
    </button>
  )
}

const QUIET_DAYS = 7
/** Whether to say that this phone will not ring. "Later" is respected for a week. */
function useAlertsCard() {
  const api = useApi()
  const { data } = useQuery(api.auth.status.queryOptions(undefined, { staleTime: Infinity }))
  const push = usePush(data?.pushKey)
  const [later, setLater] = useStored('alerts-later', 0)
  const silent = push.state === 'off' || push.state === 'needs-install' || push.state === 'blocked'
  return { ...push, show: silent && Date.now() - later > QUIET_DAYS * 86_400_000, later: () => setLater(Date.now()) }
}

/** A gate that rings a silent phone is no gate. This is the one setting worth interrupting somebody for. */
function AlertsCard({ alerts }: { alerts: ReturnType<typeof useAlertsCard> }) {
  const { t } = useWords()
  const how = {
    'needs-install': t('On an iPhone, tap Share, then Add to Home Screen, and open the app from there.', 'iPhone पर Share दबाएं, फिर Add to Home Screen, और ऐप वहां से खोलें।'),
    blocked: t('This browser is blocking alerts. Allow notifications in its site settings.', 'ब्राउज़र ने अलर्ट रोके हैं। साइट सेटिंग में नोटिफ़िकेशन की अनुमति दें।'),
  }[alerts.state as string]
  return (
    <div className="rounded-card bg-card p-4 shadow-[inset_0_0_0_1px_var(--line)]">
      <div className="flex items-start gap-3.5">
        <Tile icon={BellSlash} tone="bay" size={46} />
        <div className="min-w-0 flex-1">
          <p className="font-[680] leading-snug">{t('This phone will not ring for the gate', 'गेट पर कोई आएगा तो यह फ़ोन नहीं बजेगा')}</p>
          <p className="mt-0.5 t-label text-ink-2">{how ?? t('Turn on alerts, and it rings even when the app is closed.', 'अलर्ट चालू करें, तो ऐप बंद होने पर भी बजेगा।')}</p>
        </div>
      </div>
      <div className={cx('mt-3.5 grid gap-2.5', how ? 'grid-cols-1' : 'grid-cols-2')}>
        <Button tone="slab" onClick={alerts.later}>{t('Later', 'बाद में')}</Button>
        {!how && <Button busy={alerts.busy} onClick={() => void alerts.turnOn()}>{t('Turn on', 'चालू करें')}</Button>}
      </div>
    </div>
  )
}

/** Someone is coming to fix something, or is at it now. Name, face, phone and the clock. */
function MovingCard({ ticket: x }: { ticket: Ticket }) {
  const go = useGo()
  const { t } = useWords()
  return (
    <button type="button" onClick={() => go(`/resident/complaints/${x.id}`)} className="flex w-full items-center gap-3.5 rounded-card bg-card p-4 text-left shadow-[inset_0_0_0_1px_var(--line)] transition-transform duration-100 active:scale-[0.985]">
      <span className="relative">
        <Avatar name={x.assignee?.name ?? '?'} size={46} />
        <span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full bg-card"><Lamp tone={x.status === 'on_the_way' ? 'bay' : 'enamel'} live size={11} /></span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-[680] leading-snug">{saysNow(x, t)}</span>
        <span className="mt-0.5 block t-label text-ink-2 [overflow-wrap:anywhere]">{titleOf(x, t)}</span>
      </span>
      <TimeLeft ticket={x} />
    </button>
  )
}

/** What is wanted first and by when, with the way to pay it. */
function BillCard({ bill: d, first, more, many, grown }: { bill: Out['billing']['myBills']; first: Part; more: boolean; many: boolean; /** A child sees what is due and does not pay it. */ grown: boolean }) {
  const { t } = useWords()
  const [sum, last] = [rupees(first.paise), t(fmtDate(first.dueOn), dateHi(fmtDate(first.dueOn)))]
  const late = first.daysLate
  const when = late > 0
    ? more ? t(`${sum} of it is ${late} ${late === 1 ? 'day' : 'days'} late`, `इसमें से ${sum} की तारीख ${late} दिन पहले निकल गई`) : t(`${late} ${late === 1 ? 'day' : 'days'} past the due date`, `अंतिम तारीख ${late} दिन पहले थी`)
    : first.dueOn === istDay()
      ? more ? t(`${sum} of it is due today`, `इसमें से ${sum} की आज आखिरी तारीख है`) : t('Due today', 'आज आखिरी दिन है')
      : more ? t(`${sum} of it by ${last}`, `इसमें से ${sum}, ${last} तक`) : t(`Due ${last}`, `अंतिम तारीख ${last}`)
  const others = d.flats.filter((f) => f.unitId !== d.unitId && f.outstandingPaise > 0)
  return (
    <NowCard
      icon={CurrencyInr}
      tone={late > 0 ? 'stop' : 'enamel'}
      title={<>{t(`${rupees(d.toPayPaise)} to pay`, `${rupees(d.toPayPaise)} बाकी`)}{many && <Plate label={d.unit} size="s" className="ml-2 align-[0.1em]" />}</>}
      sub={<>{when}{others.map((f) => <span key={f.unitId} className="block">{t(`${rupees(f.outstandingPaise)} for ${f.unit} too`, `${f.unit} के ${rupees(f.outstandingPaise)} भी`)}</span>)}</>}
      to={`/resident/bills?${many ? `flat=${d.unitId}&` : ''}${grown ? 'pay=pay' : ''}`}
      end={grown && <span className="rounded-xl bg-enamel px-4 py-2.5 font-[680] text-white enamelled">{t('Pay', 'भुगतान')}</span>}
    />
  )
}

/** The daily "I am fine" for senior residents. If it is not tapped by mid-morning, somebody calls. */
function CheckInCard() {
  const api = useApi()
  const { t } = useWords()
  const send = useAct(api.care.checkIn.mutationOptions(), { touch: ['care'], feel: 'yes', done: t('Lovely. Have a good day.', 'बहुत अच्छा। आपका दिन शुभ हो।') })
  return (
    <div className="rounded-card bg-bay-soft p-4 text-bay-text">
      <p className="flex items-center gap-2.5 t-heading"><Sun size={26} weight="fill" aria-hidden />{t('Good morning. All well?', 'सुप्रभात। सब ठीक?')}</p>
      <Button tone="bay" size="xl" full className="mt-3.5" busy={send.busy} onClick={() => void send.run()}>{t('I am fine', 'मैं ठीक हूं')}</Button>
    </div>
  )
}

function HelperRow({ helper: h }: { helper: Out['helpers']['mine']['items'][number] }) {
  const { t, time } = useWords()
  const words = h.state === 'inside' ? t(`In since ${time(h.inAt)}`, `${time(h.inAt)} से अंदर`) : h.state === 'left' ? t(`Left at ${time(h.outAt)}`, `${time(h.outAt)} पर गए`) : h.usualAt ? t(`Usually ${fmtClock(minutesOf(h.usualAt))}`, `आमतौर पर ${fmtClock(minutesOf(h.usualAt))}`) : t('Not in yet', 'अभी नहीं आए')
  return <Row lead={<Avatar name={h.name} photoId={h.photoId} />} title={h.name} sub={t(helperWords[h.kind].en, helperWords[h.kind].hi)} end={<span className="flex items-center gap-1.5 t-label text-ink-2"><Lamp tone={h.state === 'inside' ? 'go' : 'off'} />{words}</span>} to="/resident/helpers" chevron={false} />
}
