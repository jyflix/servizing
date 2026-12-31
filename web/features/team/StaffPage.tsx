import { ArrowUUpLeft, CheckCircle, HandHeart, Lightning, Smiley, Sparkle, Star, UserMinus, type Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useParams } from 'react-router'
import { fmtPhone } from '@shared/format'
import { plural } from '@shared/money'
import { can, roleInfo } from '@shared/roles'
import { fmtDate } from '@shared/time'
import { OPEN_STATUSES } from '@shared/tickets'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TicketRow } from '@/features/tickets/face'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useMorph } from '@/lib/nav'
import { Avatar } from '@/ui/Avatar'
import { Button, ButtonLink } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Await, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Card, Facts, Row, Rows, Section, Tile } from '@/ui/Surface'
import { leaveFace, reasonIn } from './AskLeave'
import { MonthBook, useDayLine, WeekStrip } from './Days'
import type { Staff } from './ShiftRibbon'
import { RestoreSheet, StaffMenu, type Person } from './StaffManage'
import { first, jobTitle, skillWord, stateFace, useDays } from './words'

/** One person: reach them, see their week and month, what they have in hand and what residents say about them. */
export function StaffPage() {
  const { id = '' } = useParams()
  const api = useApi()
  const base = useBase()
  const wide = useWide()
  const { t } = useDays()
  const staff = useQuery(api.team.staff.queryOptions())
  const q = useQuery(api.team.person.queryOptions({ id }))
  // The list already knows enough to draw the top of the page, so it is there before the rest has arrived.
  const p = q.data ?? staff.data?.items.find((x) => x.id === id)
  return (
    <Page wide back={`${base}/team`} title={p?.name ?? t('Team', 'टीम')} actions={q.data && <StaffMenu person={q.data} staff={staff.data?.items ?? []} />}>
      <div className={cx('grid items-start gap-6', (p || q.isPending) && 'min-[900px]:grid-cols-[19.5rem_minmax(0,1fr)]')}>
        {p ? <Card className="p-5 min-[900px]:sticky min-[900px]:top-[calc(5rem+var(--strip,0px))]"><Identity person={p} />{wide && <About person={p} className="mt-5" />}</Card> : q.isPending && <Skeleton className="h-40 rounded-card min-[900px]:h-[26rem]" />}
        <Await query={q} skeleton={<div className="space-y-6"><Skeleton className="h-40 rounded-card" /><SkeletonRows rows={4} /></div>}>{(d) => <Record person={d} wide={wide} />}</Await>
      </div>
    </Page>
  )
}

function Identity({ person: p }: { person: Staff | Person }) {
  const base = useBase()
  const { t, lang, time, pick } = useDays()
  const morph = useMorph(`${base}/team/${p.id}`)
  const s = p.today && stateFace[p.today.state]
  const at = p.today?.outAt ?? p.today?.inAt
  return (
    <>
      <div className="flex items-center gap-4 min-[900px]:flex-col min-[900px]:items-start">
        <span style={morph}><Avatar name={p.name} photoId={p.photoId} size={76} /></span>
        <div className="min-w-0">
          <p className="t-heading">{jobTitle(p, lang)}</p>
          {p.status === 'suspended' ? <Status tone="stop" className="mt-2">{t('Suspended', 'निलंबित')}</Status> : s && <Status tone={s.tone} className="mt-2">{pick(s)}{at && t(` since ${time(at)}`, `, ${time(at)} से`)}</Status>}
        </div>
      </div>
      {p.status === 'active' && <CallButton phone={p.phone} name={p.name} full className="mt-5 min-h-13" />}
    </>
  )
}

function About({ person: p, className }: { person: Staff | Person; className?: string }) {
  const { t, lang, ago, shift, hours, pick, dated } = useDays()
  return (
    <Facts
      className={className}
      items={[
        [t('Mobile', 'मोबाइल'), <span key="m" className="t-num">{fmtPhone(p.phone)}</span>],
        [t('Role', 'भूमिका'), lang === 'hi' ? roleInfo[p.role].labelHi : roleInfo[p.role].label],
        [t('Skills', 'हुनर'), p.skills.map((k) => pick(skillWord(k))).join(', ')],
        [t('Post', 'जगह'), p.post],
        [t('Normal shift', 'आम शिफ्ट'), <span key="s">{shift(p.shift)}<span className="block t-small font-[500] text-ink-3">{hours(p.shift)}</span></span>],
        [t('On the team since', 'टीम में कब से'), dated(fmtDate(p.since))],
        [t('Last on the app', 'ऐप पर'), p.lastSeenAt ? ago(p.lastSeenAt) : p.joined ? null : t('Has not joined yet', 'अभी जुड़े नहीं')],
      ]}
    />
  )
}

function Record({ person: p, wide }: { person: Person; wide: boolean }) {
  const { t } = useDays()
  const line = useDayLine()
  const works = can(p.role, 'ticket.work')
  const [back, setBack] = useState(false)
  const me = useMe()
  const gone = p.status === 'suspended'
  const week = p.today && <Section title={t('This week', 'यह हफ़्ता')}><WeekStrip week={p.week} today={p.today.day}><span className="font-[680] text-ink">{t('Today.', 'आज।')}</span> {line(p.today)}</WeekStrip></Section>
  const month = <Section title={t('This month', 'यह महीना')}><MonthBook month={p.month} /></Section>
  const jobs = works && <Jobs person={p} />
  const rest = (
    <>
      {p.rounds && (p.rounds.done > 0 || p.rounds.incomplete > 0) && (
        <Section title={t('Patrol rounds this month', 'इस महीने की गश्त')}>
          <Card className="grid grid-cols-2 gap-4 p-4"><Figure n={p.rounds.done} label={t('finished', 'पूरी')} /><Figure n={p.rounds.incomplete} label={t('with points missed', 'जिनमें जगह छूटी')} /></Card>
        </Section>
      )}
      {(works || p.kudos.length > 0) && <Said person={p} />}
      <Leaves person={p} />
    </>
  )
  return (
    <div className="min-w-0 space-y-6">
      {gone && (
        <div className="flex flex-wrap items-center gap-4 rounded-card bg-stop-soft p-4">
          <Tile icon={UserMinus} tone="stop" />
          <p className="min-w-48 flex-1 text-stop-text"><span className="block font-[680]">{t(`${first(p.name)} is suspended and cannot open the app.`, `${first(p.name)} निलंबित हैं और ऐप नहीं खोल सकते।`)}</span>{works && t('Their open jobs went back to the board.', 'उनके बाकी काम बोर्ड पर वापस गए।')}</p>
          {me.can('staff.manage') && <Button tone="line" icon={ArrowUUpLeft} onClick={() => setBack(true)}>{t('Bring back', 'वापस लाएं')}</Button>}
          <RestoreSheet person={p} open={back} onClose={() => setBack(false)} />
        </div>
      )}
      {wide ? (
        <>
          {week}
          <div className="grid items-start gap-6 min-[1200px]:grid-cols-2">{month}<div className="min-w-0 space-y-6">{!gone && jobs}{rest}</div></div>
        </>
      ) : (
        // On a phone the open work comes first: that is what a supervisor on the move opens a person for.
        <>{!gone && jobs}{week}{month}{rest}<Card className="p-5"><About person={p} /></Card></>
      )}
    </div>
  )
}

const Figure = ({ n, label }: { n: string | number; label: string }) => (
  <p className="min-w-0"><span className="text-[1.75rem] t-figure">{n}</span> <span className="block pt-1 t-small text-ink-2">{label}</span></p>
)

function Jobs({ person: p }: { person: Person }) {
  const api = useApi()
  const base = useBase()
  const { t } = useDays()
  // The same lines as on the board. The person's own record leaves out what kind of job each one is.
  const q = useQuery(api.tickets.list.queryOptions({ assigneeId: p.userId, status: [...OPEN_STATUSES] }))
  return (
    <Section title={t('Jobs in hand', 'हाथ में काम')} count={p.openJobs || undefined}>
      <Await query={q} skeleton={<SkeletonRows rows={2} />} isEmpty={(d) => !d.items.length} empty={<Card className="flex items-center gap-3 p-4"><CheckCircle size={26} weight="duotone" className="text-go-text" aria-hidden /><p className="font-[600]">{t('Nothing open. Free to take a job.', 'कोई काम बाकी नहीं। नया काम ले सकते हैं।')}</p></Card>}>
        {(d) => <Rows>{d.items.map((x) => <TicketRow key={x.id} ticket={x} to={`${base}/complaints/${x.id}`} where />)}</Rows>}
      </Await>
      {p.done > 0 && (
        <Card className="mt-3 grid grid-cols-3 gap-4 p-4">
          <Figure n={p.done} label={t('done this month', 'इस महीने पूरे')} />
          <Figure n={p.onTimePct === null ? '' : `${p.onTimePct}%`} label={t('on time', 'समय पर')} />
          <Figure n={p.firstVisitPct === null ? '' : `${p.firstVisitPct}%`} label={t('on the first visit', 'पहली बार में')} />
        </Card>
      )}
    </Section>
  )
}

const thanks: Record<Person['kudos'][number]['kind'], { icon: Icon; en: string; hi: string }> = {
  quick: { icon: Lightning, en: 'Quick work', hi: 'फटाफट काम' },
  polite: { icon: Smiley, en: 'Very polite', hi: 'अच्छा व्यवहार' },
  neat: { icon: Sparkle, en: 'Neat work', hi: 'साफ़-सुथरा काम' },
  extra_mile: { icon: HandHeart, en: 'Went the extra mile', hi: 'उम्मीद से बढ़कर' },
}

/** Ratings and thank-you cards. An average of a few says more about luck than about the person, so it waits for five. */
function Said({ person: p }: { person: Person }) {
  const { t, ago, pick } = useDays()
  return (
    <Section title={t('What residents said', 'निवासियों ने क्या कहा')}>
      <Card className="overflow-clip">
        <div className="flex items-center gap-3.5 p-4">
          <Star size={30} weight={p.rating === null ? 'duotone' : 'fill'} className={p.rating === null ? 'text-ink-3' : 'text-bay'} aria-hidden />
          {p.rating !== null ? (
            <p className="leading-none"><span className="text-[1.75rem] t-figure">{p.rating.toFixed(1)}</span> <span className="t-label text-ink-2">{t(`from ${plural(p.ratings, 'rating')}`, `${p.ratings} रेटिंग से`)}</span></p>
          ) : (
            <p className="t-label text-ink-2">{p.ratings ? t(`${plural(p.ratings, 'rating')} so far. The average shows once there are five.`, `अभी ${p.ratings} रेटिंग। पांच होने पर औसत दिखेगा।`) : t('No ratings yet.', 'अभी कोई रेटिंग नहीं।')}</p>
          )}
        </div>
        {p.kudos.length > 0 && (
          <ul className="ruled border-t border-line">
            {p.kudos.slice(0, 5).map((k) => {
              const f = thanks[k.kind]
              return (
                <li key={k.id} className="flex items-start gap-3 px-4 py-3">
                  <Tile icon={f.icon} tone="go" size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="font-[620] leading-snug [overflow-wrap:anywhere]">{k.note || pick(f)}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 t-small text-ink-2">{k.unit && <Plate label={k.unit} size="s" />}{k.from}<span className="text-ink-3">{ago(k.createdAt)}</span></p>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </Section>
  )
}

function Leaves({ person: p }: { person: Person }) {
  const base = useBase()
  const me = useMe()
  const { t, span, lang } = useDays()
  const waiting = p.leaves.find((l) => l.status === 'pending')
  const open = me.can('attendance.manage')
  return (
    <Section title={t('Leave', 'छुट्टी')} action={waiting && open ? <ButtonLink size="s" to={`${base}/leaves?id=${waiting.id}`}>{t('Answer', 'जवाब दें')}</ButtonLink> : undefined}>
      {p.leaves.length ? (
        <Rows>
          {p.leaves.slice(0, 5).map((l) => (
            <Row key={l.id} title={span(l.fromDay, l.toDay)} sub={`${l.days > 1 ? `${lang === 'hi' ? `${l.days} दिन` : plural(l.days, 'day')}. ` : ''}${reasonIn(l.reason, lang)}`} end={<Status tone={leaveFace[l.status].tone}>{t(leaveFace[l.status].en, leaveFace[l.status].hi)}</Status>} to={open ? `${base}/leaves?id=${l.id}` : undefined} chevron={false} />
          ))}
        </Rows>
      ) : (
        <Card className="px-4 py-3.5 t-label text-ink-2">{t('No leave asked for so far.', 'अभी तक कोई छुट्टी नहीं मांगी।')}</Card>
      )}
    </Section>
  )
}
