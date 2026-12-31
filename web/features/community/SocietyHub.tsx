import { CaretRight, CheckCircle, Phone } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { memo, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { TreeId } from '@shared/catalog'
import { fmtPhone } from '@shared/format'
import { count, plural } from '@shared/money'
import { dayPart, HOUR } from '@shared/time'
import { lights } from '@/art/light'
import { SocietyPortrait } from '@/art/Skyline'
import { useBase } from '@/app/base'
import { useMe, useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { placeHi } from '@/features/gate/placeWords'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { goto } from '@/lib/nav'
import { Avatar } from '@/ui/Avatar'
import { Skeleton } from '@/ui/Feedback'
import { Lamp } from '@/ui/Lamp'
import { Plate } from '@/ui/Plate'
import { Section } from '@/ui/Surface'
import { DateLeaf } from './NoticePaper'
import { PlaceCard } from './places'
import { Ticket } from './Ticket'
import { asksOf, onDay, toVisits, useHere } from './words'

/** Hundreds of windows, drawn again only when the hour moves them, and not with every answer that comes in below. */
const Portrait = memo(SocietyPortrait)

/** How far along the row of places someone was, so coming back from one finds it where it was. */
let stripAt = 0
const strip = (el: HTMLDivElement | null) => void (el && (el.scrollLeft = stripAt))

/**
 * The society as a place: its own towers and trees at the top, what has just come up under them, the courts and halls from
 * above, and then the rest of what the residents share.
 */
export function SocietyHub() {
  const api = useApi()
  const me = useMe()
  const society = useSociety()
  const wide = useWide()
  const now = useNow(60_000)
  const { t } = useWords()
  const base = useBase()
  const here = useHere()
  const light = lights[dayPart(now)]
  const towers = useQuery(api.auth.societyTowers.queryOptions({ societyId: society.id }, { staleTime: Infinity }))
  const homes = towers.data?.reduce((n, x) => n + x.floors * x.perFloor, 0) ?? 0
  const documents = useQuery(api.community.documents.queryOptions({}))
  const neighbours = useQuery(api.people.directory.queryOptions({}, { staleTime: 10 * 60_000 }))
  const spending = useQuery(api.expenses.whereItGoes.queryOptions({}))
  const polls = useQuery(api.community.polls.queryOptions({}))
  const waiting = useQuery(api.expenses.list.queryOptions({ status: 'pending' }, { enabled: me.active.committee })).data?.totals.pending ?? 0
  const places = useQuery(api.amenities.list.queryOptions())
  const open = polls.data?.open.length ?? 0
  const papers = documents.data?.items.length ?? 0
  const people = neighbours.data?.items ?? []

  const rest = (
    <Section title={t('Around the society', 'सोसाइटी में और')}>
      <ul className="ruled card overflow-clip">
        <Line to={`${here}/polls`} title={t('Polls', 'वोटिंग')} value={polls.data && (open ? t(`${open} open`, `${open} खुली`) : t('none open', 'अभी कोई नहीं'))} />
        <Line to={`${here}/documents`} title={t('Documents', 'दस्तावेज़')} value={documents.data && (papers ? t(`${papers}${documents.data.more ? '+' : ''} papers`, `${papers}${documents.data.more ? '+' : ''} कागज़`) : t('none yet', 'अभी नहीं'))} />
        <Line
          to={`${here}/directory`}
          title={t('Neighbours', 'पड़ोसी')}
          value={neighbours.data && (people.length ? <span className="flex items-center gap-2.5"><span className="flex -space-x-1.5">{people.slice(0, 3).map((p) => <Avatar key={p.id} name={p.name} size={28} className="shadow-[0_0_0_2px_var(--card)]" />)}</span>{count(people.length)}{neighbours.data.more && '+'}</span> : t('nobody listed yet', 'अभी कोई नहीं'))}
        />
        <Line to={`${base}/bills/where-it-goes`} title={t('Where the money goes', 'पैसा कहां जाता है')} value={spending.data && (spending.data.spentPaise ? t(`₹${(spending.data.perSqftPaise / 100).toFixed(2)} a sq ft`, `₹${(spending.data.perSqftPaise / 100).toFixed(2)} प्रति वर्ग फुट`) : null)} />
        {me.active.committee && <Line to={`${base}/committee`} title={t('Committee', 'कमेटी')} value={waiting ? <b className="font-[660] text-ink">{t(`${waiting} waiting for a yes`, `${waiting} को मंज़ूरी चाहिए`)}</b> : t('money, complaints, spending', 'पैसा, शिकायतें, खर्च')} />}
        {society.helpdesk.phone && (
          <li>
            <a href={`tel:${society.helpdesk.phone}`} className="flex min-h-15 items-center gap-3 px-4 py-3 transition-colors duration-100 hover:bg-slab/50 active:bg-slab">
              <span className="min-w-0 flex-1"><span className="block font-[640]">{t('Society office', 'सोसाइटी ऑफिस')}</span><span className="block text-ink-2 t-small">{t(society.helpdesk.hours, society.helpdesk.hours.replace(' to ', ' से '))}, <span className="t-num">{fmtPhone(society.helpdesk.phone)}</span></span></span>
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-go-soft text-go-text"><Phone size={20} weight="fill" aria-hidden /></span>
              <span className="sr-only">{t('Call', 'फ़ोन करें')}</span>
            </a>
          </li>
        )}
      </ul>
    </Section>
  )
  const book = (places.data?.length ?? 0) > 0 && (
    <Section title={t('Places to use', 'खेलने और मिलने की जगहें')} action={<More to={`${here}/bookings`}>{t('All bookings', 'सभी बुकिंग')}</More>}>
      <div ref={strip} onScroll={(e) => (stripAt = e.currentTarget.scrollLeft)} className={wide ? 'grid grid-cols-3 gap-x-4 gap-y-5' : 'scroll-x -mx-4 flex gap-3.5 px-4'}>
        {places.data!.slice(0, wide ? 6 : 8).map((a) => <div key={a.id} className={wide ? undefined : 'w-[9.75rem] shrink-0'}><PlaceCard place={a} compact /></div>)}
      </div>
    </Section>
  )

  return (
    <div className="mx-auto w-full max-w-6xl">
      {/* The words have a strip of sky to themselves: at some hour of the night the moon would stand right behind the name. */}
      <header className={cx('overflow-hidden', wide && 'mx-6 mt-5 rounded-card')} style={{ background: light.sky[0] }}>
        <div className={cx('relative z-[1] -mb-2 flex items-start justify-between gap-3 px-4 pt-[calc(1rem+var(--safe-top))]', light.dark ? 'text-white [&_button:first-child:hover]:bg-white/15' : 'text-[#14201a]')}>
          <div className="min-w-0 pl-1">
            <h1 className="text-[1.75rem] font-[800] leading-[1.05] [font-stretch:114%] [overflow-wrap:anywhere]">{society.name}</h1>
            <p className="mt-1 opacity-85 t-label">{society.city}{homes > 0 && t(`. ${count(homes)} homes in ${towers.data!.length} ${towers.data!.length === 1 ? 'tower' : 'towers'}`, `। ${towers.data!.length} टावर, ${count(homes)} घर`)}</p>
          </div>
          <div className={cx('flex shrink-0 items-center gap-1.5', light.dark ? '[&>button:first-child]:text-white' : '[&>button:first-child]:text-[#14201a]')}><TopActions /></div>
        </div>
        {towers.data ? <Portrait towers={towers.data} tree={society.tree as TreeId} seed={society.id} at={now} className="block h-[15.25rem] w-full" /> : <Skeleton className="h-[15.25rem] !rounded-none" />}
      </header>
      <div className={cx('relative px-4 pb-8 md:px-6', wide ? 'mt-7 grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] items-start gap-8' : '-mt-6 space-y-8')}>
        <div className="space-y-8">{wide ? <Section title={t('New for you', 'आपके लिए नया')}><WhatIsNew /></Section> : <WhatIsNew />}{book}</div>
        <div className="space-y-8"><MyHome />{rest}</div>
      </div>
    </div>
  )
}

const More = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} viewTransition onClick={() => goto('push')} className="flex min-h-11 items-center px-1 font-[640] text-enamel-text">{children}</Link>
)

/** The flat itself: who lives there, who works there, and what the office has allowed. It has no tab of its own, so it is found here. */
function MyHome() {
  const api = useApi()
  const base = useBase()
  const { t } = useWords()
  const me = useMe()
  const homes = me.homes.filter((h) => h.status === 'active')
  const lives = homes.some((h) => h.livesHere)
  const grown = me.can('gate.approve')
  const flats = useQuery(api.people.myHome.queryOptions(undefined, { enabled: homes.length > 0 })).data?.filter((f) => f.livesHere)
  const helpers = useQuery(api.helpers.mine.queryOptions({}, { enabled: lives })).data?.items.length
  const permits = useQuery(api.security.permits.queryOptions({ only: 'open' }, { enabled: homes.length > 0 })).data?.items
  if (!homes.length) return null
  const [people, cars] = [flats?.reduce((n, f) => n + f.people.length, 0) ?? 0, flats?.reduce((n, f) => n + f.vehicles.length, 0) ?? 0]
  const asked = permits?.filter((p) => p.status === 'asked').length ?? 0
  return (
    <Section title={t('My home', 'मेरा घर')} action={<span className="flex gap-1.5">{homes.slice(0, 3).map((h) => <Plate key={h.unitId} label={h.label} size="s" />)}</span>}>
      <ul className="ruled card overflow-clip">
        <Line to={`${base}/home`} title={lives ? t('Family and vehicles', 'परिवार और गाड़ियां') : t('My flat', 'मेरा फ्लैट')} value={lives ? flats && t(`${plural(people, 'person', 'people')}${cars ? `, ${plural(cars, 'vehicle')}` : ''}`, `${people} लोग${cars ? `, ${cars} गाड़ी` : ''}`) : t('let to tenants', 'किराये पर')} />
        {lives && <Line to={`${base}/helpers`} title={t('House help', 'घरेलू सहायक')} value={helpers !== undefined && (helpers ? t(plural(helpers, 'person', 'people'), `${helpers} लोग`) : grown ? t('add someone', 'जोड़ें') : t('nobody yet', 'अभी कोई नहीं'))} />}
        <Line to={`${base}/permits`} title={t('Moving and works', 'शिफ्टिंग और काम')} value={permits && (asked ? t('with the office', 'ऑफिस के पास') : permits.length ? t('approved', 'मंज़ूर') : grown ? t('ask for a permit', 'अनुमति लें') : t('nothing planned', 'कुछ तय नहीं'))} />
      </ul>
    </Section>
  )
}

/** One thing the residents share, with what is true about it today instead of a description. */
function Line({ to, title, value }: { to: string; title: string; value: ReactNode }) {
  return (
    <li>
      <Link to={to} viewTransition onClick={() => goto('push')} className="flex min-h-15 items-center gap-3 px-4 py-3 transition-colors duration-100 hover:bg-slab/50 active:bg-slab">
        <span className="shrink-0 font-[640]">{title}</span>
        <span className="min-w-0 flex-1 text-right text-ink-2 t-label [&>span]:justify-end">{value}</span>
        <CaretRight size={16} weight="bold" className="-mr-1 shrink-0 text-ink-3" aria-hidden />
      </Link>
    </li>
  )
}

/** Notices not read yet, a vote this flat has not given, and the next booking. */
function WhatIsNew() {
  const api = useApi()
  const me = useMe()
  const here = useHere()
  const { t, day, time, length } = useWords()
  const now = useNow(60_000)
  const notices = useQuery(api.community.notices.queryOptions({}))
  const polls = useQuery(api.community.polls.queryOptions({}))
  const mine = useQuery(api.amenities.mine.queryOptions())
  const pulse = useQuery(api.community.pulse.queryOptions())
  if (notices.isPending || polls.isPending || mine.isPending) return <div className="card h-44 p-5"><Skeleton className="h-4 w-1/3" /><Skeleton className="mt-6 h-5 w-4/5" /><Skeleton className="mt-3 h-4 w-2/3" /></div>

  const board = notices.data?.items ?? []
  const fresh = [...board.filter(asksOf), ...board.filter((n) => !n.readAt && !asksOf(n))]
  // The board starts with what is pinned, which can be weeks old.
  const latest = board.toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]
  const vote = polls.data?.open.find((p) => p.myFlats.some((f) => f.canVote && !f.optionId))
  const flat = vote?.myFlats.find((f) => f.canVote && !f.optionId)
  const next = toVisits(mine.data?.upcoming ?? [])[0]
  const item = 'block w-full px-4 py-3.5 text-left transition-colors duration-100 hover:bg-slab/50 active:bg-slab'
  const go = { viewTransition: true, onClick: () => goto('push') }
  return (
    <div className="space-y-3.5">
      <section className="card overflow-clip" aria-label={t('What is new', 'क्या नया है')}>
        <ul className="ruled">
          {fresh.slice(0, 3).map((n) => (
            <li key={n.id}>
              <Link to={`${here}/notices/${n.id}`} {...go} className={cx(item, 'flex items-start gap-3.5')}>
                <span className="min-w-0 flex-1">
                  <span className="block font-[720] leading-snug [overflow-wrap:anywhere]"><Lamp tone={asksOf(n) ? 'stop' : 'enamel'} size={10} className="mr-2 -translate-y-px" />{n.title}</span>
                  <span className={cx('mt-0.5 line-clamp-2 t-label', asksOf(n) ? 'font-[650] text-stop-text' : 'text-ink-2')}>{asksOf(n) === 'confirm' ? t('Please read it and confirm', 'कृपया पढ़कर पुष्टि करें') : n.body.replace(/\s*\n\s*/g, ' ')}</span>
                </span>
                {n.startsAt && <DateLeaf at={n.startsAt} size="s" />}
              </Link>
            </li>
          ))}
          {vote && flat && (
            <li>
              <Link to={`${here}/polls?id=${vote.id}`} {...go} className={cx(item, 'flex items-center gap-3.5')}>
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug [overflow-wrap:anywhere]"><span className="font-[720]">{vote.question}</span></span>
                  <span className="mt-0.5 block text-ink-2 t-label">{t(`${flat.unit} has not voted. `, `${flat.unit} का वोट बाकी है। `)}<span className={vote.closesAt.getTime() - now < 48 * HOUR ? 'font-[650] text-bay-text' : undefined}>{vote.closesAt.getTime() - now < 48 * HOUR ? t(`Closes in ${length(vote.closesAt.getTime() - now)}.`, `${length(vote.closesAt.getTime() - now)} में बंद।`) : t(`Open until ${onDay(day(vote.closesAt)).replace(/^on /, '')}.`, `${day(vote.closesAt)} तक।`)}</span></span>
                </span>
                <span className="shrink-0 rounded-xl bg-enamel px-4 py-2.5 font-[680] text-white enamelled">{t('Vote', 'वोट दें')}</span>
              </Link>
            </li>
          )}
          {pulse.data?.due && !fresh.length && (
            <li><Link to={`${here}/pulse`} {...go} className={cx(item, 'flex items-center gap-3')}><span className="min-w-0 flex-1"><span className="block font-[680]">{t('How is life here?', 'यहां रहना कैसा लग रहा है?')}</span><span className="block text-ink-2 t-label">{t('One question. It takes ten seconds.', 'एक सवाल। दस सेकंड लगेंगे।')}</span></span><CaretRight size={16} weight="bold" className="text-ink-3" aria-hidden /></Link></li>
          )}
          {!fresh.length && !vote && !pulse.data?.due && (
            <li className="flex items-center gap-3.5 px-4 py-4"><CheckCircle size={30} weight="duotone" className="shrink-0 text-go-text" aria-hidden /><span><span className="block font-[680]">{t('You are up to date', 'आपने सब देख लिया है')}</span><span className="block text-ink-2 t-label">{latest ? t(`Last notice: ${latest.title}`, `पिछली सूचना: ${latest.title}`) : t('Nothing on the notice board.', 'सूचना पट्ट खाली है।')}</span></span></li>
          )}
          <li><Link to={`${here}/notices`} {...go} className="flex min-h-12 items-center justify-between gap-3 px-4 font-[640] text-enamel-text hover:bg-slab/50 active:bg-slab">{t('Notice board', 'सूचना पट्ट')}<span className="flex items-center gap-1.5 font-[560] text-ink-2 t-label">{fresh.length > 0 ? t(`${fresh.length} not read`, `${fresh.length} बिना पढ़ी`) : board.length > 0 && t(plural(board.length, 'notice'), `${board.length} सूचनाएं`)}<CaretRight size={15} weight="bold" className="text-ink-3" aria-hidden /></span></Link></li>
        </ul>
      </section>
      {next && <Link to={`${here}/bookings?id=${next.first.id}`} {...go} aria-label={t(`Your next booking: ${next.first.amenity}, ${day(next.startsAt)}, ${time(next.startsAt)}`, `आपकी अगली बुकिंग: ${placeHi(next.first.amenity)}, ${day(next.startsAt)}, ${time(next.startsAt)}`)} className="block transition-transform duration-100 active:scale-[0.985]"><Ticket visit={next} /></Link>}
      {!me.homes.some((h) => h.status === 'active') && <p className="px-1 text-ink-2 t-label">{t('The office has not linked a flat to you yet, so votes and bookings are closed for now.', 'ऑफिस ने अभी आपको किसी फ्लैट से नहीं जोड़ा है, इसलिए वोट और बुकिंग बंद हैं।')}</p>}
    </div>
  )
}
