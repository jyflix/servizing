import { AirplaneTakeoff, CheckCircle, UsersThree, Wrench } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { plural } from '@shared/money'
import { daysBetween, istDay } from '@shared/time'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi } from '@/lib/api'
import { useParam } from '@/lib/nav'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Row, Rows, Section } from '@/ui/Surface'
import { leaveFace, reasonIn } from './AskLeave'
import { KeptBySociety } from './Attendance'
import { AwayChart, type LeaveItem } from './AwayChart'
import { LeaveSheet } from './LeaveSheet'
import { jobTitle, useDays } from './words'

/** Requests that need an answer first, each with the two facts that usually decide it. */
export function Leaves() {
  const me = useMe()
  const { t } = useDays()
  return me.can('leave.decide') ? <Desk /> : <KeptBySociety title={t('Leave', 'छुट्टी')} />
}

function Desk() {
  const api = useApi()
  const me = useMe()
  const { t } = useDays()
  const [id, setId] = useParam('id')
  const [many, setMany] = useState(12)
  const q = useQuery(api.team.leaves.queryOptions({}))
  const items = q.data?.items
  const open = items?.find((l) => l.id === id) ?? null
  // A message can outlive the request it was about: people take requests back.
  useEffect(() => {
    if (!id || !items || open) return
    toast(t('That request has been taken back.', 'वह अर्ज़ी वापस ले ली गई है।'))
    setId(null)
  }, [id, items, open]) // eslint-disable-line react/exhaustive-deps
  return (
    <Page title={t('Leave', 'छुट्टी')} wide actions={<TopActions />}>
      <Await
        query={q}
        skeleton={<div className="space-y-6"><Skeleton className="h-40 rounded-card" /><SkeletonRows rows={4} /></div>}
        isEmpty={(d) => !d.items.length}
        empty={<Empty icon={AirplaneTakeoff} title={t('Nobody has asked for leave', 'किसी ने छुट्टी नहीं मांगी')}>{t('Staff ask from My duty on their own phone. Their requests come here.', 'स्टाफ़ अपने फ़ोन से "मेरी ड्यूटी" में छुट्टी मांगते हैं। अर्ज़ी यहां आएगी।')}</Empty>}
      >
        {(d) => {
          // Whoever wants to go first needs the answer first.
          const waiting = d.items.filter((l) => l.status === 'pending').sort((a, b) => (a.fromDay < b.fromDay ? -1 : a.fromDay > b.fromDay ? 1 : a.createdAt.getTime() - b.createdAt.getTime()))
          const mine = waiting.filter((l) => l.canDecide)
          const others = waiting.filter((l) => !l.canDecide)
          const done = d.items.filter((l) => l.status !== 'pending')
          const cards = (list: LeaveItem[]) => (
            <ul className="space-y-3">
              <AnimatePresence initial={false} mode="popLayout">
                {list.map((l) => (
                  <motion.li key={l.id} layout exit={{ opacity: 0, x: 80, transition: { duration: 0.18 } }} transition={spring.calm}><Waiting leave={l} onOpen={() => setId(l.id)} /></motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )
          return (
            <>
              <AwayChart items={d.items} picked={id} onPick={setId} />
              <div className="grid items-start gap-6 min-[900px]:grid-cols-2">
                <div className="min-w-0 space-y-6">
                  <Section title={t('Waiting for you', 'आपके जवाब का इंतज़ार')} count={mine.length || undefined}>
                    {cards(mine)}
                    {!mine.length && <p className="card flex items-center gap-3.5 p-4 font-[620]"><CheckCircle size={28} weight="duotone" className="shrink-0 text-go-text" aria-hidden />{others.length ? t('Nothing waits for you.', 'आपके जवाब का कुछ बाकी नहीं।') : t('Every request has its answer.', 'हर अर्ज़ी का जवाब दे दिया है।')}</p>}
                  </Section>
                  {/* A supervisor's own, and those of the office. */}
                  {others.length > 0 && <Section title={me.active.role === 'admin' ? t('Your own, waiting for an answer', 'आपकी अपनी अर्ज़ी, जवाब बाकी') : t('Waiting for the admin', 'एडमिन के जवाब का इंतज़ार')} count={others.length}>{cards(others)}</Section>}
                </div>
                {done.length > 0 && (
                  <Section title={t('Answered', 'जवाब दिए गए')}>
                    <Rows>{done.slice(0, many).map((l) => <Answered key={l.id} leave={l} onOpen={() => setId(l.id)} />)}</Rows>
                    {done.length > many && <Button tone="ghost" full className="mt-2" onClick={() => setMany(many + 20)}>{t('Show older', 'और पुराने')}</Button>}
                  </Section>
                )}
              </div>
            </>
          )
        }}
      </Await>
      <LeaveSheet leave={open} all={items ?? []} onClose={() => setId(null)} />
    </Page>
  )
}

function Waiting({ leave: l, onOpen }: { leave: LeaveItem; onOpen: () => void }) {
  const { t, span, lang } = useDays()
  const starts = daysBetween(istDay(), l.fromDay)
  const rest = l.alsoAway.length - 2
  const away = rest > 1 ? t(`${l.alsoAway.slice(0, 2).join(', ')} and ${rest} more`, `${l.alsoAway.slice(0, 2).join(', ')} और ${rest} लोग`) : l.alsoAway.join(', ')
  const soon = starts < 0 ? t('Already begun', 'शुरू हो चुकी') : starts === 0 ? t('Starts today', 'आज से') : starts === 1 ? t('Starts tomorrow', 'कल से') : t(`In ${starts} days`, `${starts} दिन बाद`)
  return (
    <article className="card overflow-clip">
      <button type="button" onClick={onOpen} className="block w-full p-4 text-left active:bg-slab">
        <span className="flex items-start gap-3.5">
          <Avatar name={l.name} photoId={l.photoId} size={46} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3"><span className="font-[680] leading-snug [overflow-wrap:anywhere]">{l.name}</span><span className={starts <= 1 ? 'shrink-0 t-small font-[680] text-bay-text' : 'shrink-0 t-small text-ink-3'}>{soon}</span></span>
            <span className="block t-small text-ink-3">{l.role && jobTitle({ title: l.title, role: l.role }, lang)}</span>
            <span className="mt-2 block text-lg font-[720] leading-tight">{span(l.fromDay, l.toDay)}{l.days > 1 && <>, <span className="whitespace-nowrap font-[500] text-ink-2">{lang === 'hi' ? `${l.days} दिन` : plural(l.days, 'day')}</span></>}</span>
            <span className="mt-1 block text-ink-2 [overflow-wrap:anywhere]">{reasonIn(l.reason, lang)}</span>
          </span>
        </span>
      </button>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-t border-line px-4 py-3">
        <span className={`flex min-w-0 items-center gap-2 t-label ${l.alsoAway.length ? 'text-bay-text' : 'text-ink-2'}`}><UsersThree size={19} weight="duotone" className="shrink-0" aria-hidden />{away ? t(`${away} away too`, `${away} भी छुट्टी पर`) : t('Nobody else away', 'और कोई छुट्टी पर नहीं')}</span>
        <span className="flex items-center gap-2 t-label text-ink-2"><Wrench size={19} weight="duotone" className="shrink-0" aria-hidden />{l.openJobs ? t(plural(l.openJobs, 'open job'), `${l.openJobs} बाकी काम`) : t('No open jobs', 'कोई काम बाकी नहीं')}</span>
        <Button size="s" className="ml-auto" tone={l.canDecide ? 'enamel' : 'slab'} onClick={onOpen}>{l.canDecide ? t('Answer', 'जवाब दें') : t('Look', 'देखें')}</Button>
      </div>
    </article>
  )
}

function Answered({ leave: l, onOpen }: { leave: LeaveItem; onOpen: () => void }) {
  const { t, span, lang } = useDays()
  const face = leaveFace[l.status]
  return <Row lead={<Avatar name={l.name} photoId={l.photoId} />} title={l.name} sub={`${span(l.fromDay, l.toDay)} · ${reasonIn(l.reason, lang)}`} end={<Status tone={face.tone}>{t(face.en, face.hi)}</Status>} onClick={onOpen} />
}
