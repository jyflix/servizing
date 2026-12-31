import { ArrowBendUpRight, ArrowUUpLeft, CalendarCheck, CaretLeft, CaretRight, CheckCircle, PencilSimple, Plus, SkipForward, UserSwitch } from '@phosphor-icons/react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import type { Skill } from '@shared/catalog'
import { addDays, daysBetween, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { goto, useGo, useParam } from '@/lib/nav'
import { Button, IconButton } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Menu } from '@/ui/Menu'
import { Page } from '@/ui/Page'
import { Sheet } from '@/ui/Sheet'
import { Section } from '@/ui/Surface'
import { BackLine, GiveOnceSheet, usePutBack } from './HandedBack'
import { HeadAction } from './HeadAction'
import { MachinePicture } from './machineArt'
import { PlanSheet, type PlanAsk } from './PlanSheet'
import { PlanStrip } from './PlanStrip'
import { SkipSheet } from './SkipSheet'
import { keptOf, linesOf, type PlanLine } from './strip'
import { WhoPicker } from './WhoPicker'
import { first, nameOf, useUpkeepWords, whereOf, type Plan, type Work } from './words'

const WEEK = 7
/** How far back the plan can be looked at. */
const PAST = -364

/** The plan of the place: what was looked at, what is waiting, and which machine nobody has been to. */
export function Upkeep() {
  const api = useApi()
  const me = useMe()
  const go = useGo()
  const base = useBase()
  const words = useUpkeepWords()
  const { t, dated } = words
  const wide = useWide()
  const today = istDay(useNow(60_000))
  const [picked, setPicked] = useParam('plan')
  const [fresh, setFresh] = useState<PlanAsk | null>(null)
  // How many days the strip is moved. It stays in the address, so that reading an old check does not lead back to today.
  const [moved, setMoved] = useParam('days')
  const back = Math.min(28, Math.max(PAST, Math.trunc(Number(moved)) || 0))
  const setBack = (n: number) => setMoved(n ? String(n) : null)
  const length = wide ? 28 : 14
  const from = addDays(today, back - (length - WEEK - (wide ? 0 : -2)))
  const days = useMemo(() => Array.from({ length }, (_, i) => addDays(from, i)), [from, length])
  const until = days[length - 1]!
  const plans = useQuery(api.assets.plans.queryOptions({}))
  // Asked for week by week, so that a large society with several rounds a day is not cut off at what one answer can hold.
  const weeks = useQueries({ queries: Array.from({ length: length / WEEK }, (_, i) => api.assets.work.queryOptions({ from: addDays(from, i * WEEK), to: addDays(from, i * WEEK + WEEK - 1) }, { placeholderData: undefined })) })
  const waiting = useQuery(api.assets.work.queryOptions({ status: 'open' }))
  const runs = me.can('asset.manage')
  const ready = weeks.every((w) => w.data) && waiting.data
  const work = useMemo(() => {
    const all = [...weeks.flatMap((w) => w.data?.items ?? []), ...(waiting.data?.items ?? [])]
    return [...new Map(all.map((w) => [w.id, w])).values()].filter((w) => w.dueOn <= until)
  }, [weeks, waiting.data, until])
  const lines = useMemo(() => linesOf(plans.data?.items ?? [], work, today, until), [plans.data, work, today, until])
  const now = (waiting.data?.items ?? []).filter((w) => w.dueOn <= today)
  // Also before its day: somebody has said that they cannot do it, and wants an answer.
  const returned = (waiting.data?.items ?? []).filter((w) => w.back)
  const plan = plans.data?.items.find((p) => p.id === picked)
  // What the sheet was opened with. A refresh in the background must not empty a form that is being filled in, and closing it forgets.
  const [held, setHeld] = useState<PlanAsk | null>(null)
  if (plan && held?.plan?.id !== plan.id) setHeld({ plan })
  if (picked === null && held) setHeld(null)
  const open = (l: PlanLine) => {
    if (l.returned) go(`${base}/upkeep/${l.returned.id}`)
    else if (l.plan && runs) setPicked(l.plan.id)
    else if (l.plan?.assetId) go(`${base}/equipment/${l.plan.assetId}`)
  }

  return (
    <Page wide title={t('Upkeep', 'देखरेख')} actions={<>{runs && <HeadAction icon={Plus} label={t('Plan a check', 'जांच तय करें')} onClick={() => setFresh({ plan: null })} />}<TopActions /></>}>
      <Await
        query={plans}
        skeleton={<Waiting />}
        isEmpty={(d) => !d.items.length}
        empty={
          <Empty icon={CalendarCheck} title={t('Nothing is planned yet', 'अभी कोई जांच तय नहीं है')} action={runs && <Button icon={Plus} onClick={() => setFresh({ plan: null })}>{t('Plan the first check', 'पहली जांच तय करें')}</Button>}>
            {t('A plan says what to look at, how often, and who does it. The crew then finds it on their phone on the day.', 'प्लान बताता है कि क्या देखना है, कितने दिन में और कौन देखेगा। उस दिन टीम को फ़ोन में दिख जाता है।')}
          </Empty>
        }
      >
        {() =>
          !ready ? (
            weeks.find((w) => w.isError) ? <Await query={weeks.find((w) => w.isError)!}>{() => null}</Await> : <Waiting />
          ) : (
            <div className="space-y-7">
              <div className={cx(wide ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,27rem)] items-start gap-8' : 'space-y-6')}>
                <Headline now={now} returned={returned.length} lines={lines} from={from} today={today} whole={back === 0} />
                <Needed list={[...returned, ...now.filter((w) => !w.back)]} plans={plans.data?.items ?? []} />
              </div>
              <section>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <h2 className="px-1 t-heading">{back === 0 ? t('Day by day', 'दिन के हिसाब से') : `${from.slice(0, 7) === until.slice(0, 7) ? Number(from.slice(8)) : dated(from, false)} ${t('to', 'से')} ${dated(until, false)}`}</h2>
                  <div className="flex items-center gap-1">
                    {back !== 0 && <Button size="s" tone="ghost" onClick={() => setBack(0)}>{t('Today', 'आज')}</Button>}
                    <IconButton icon={CaretLeft} label={t('Earlier', 'पहले')} disabled={back <= PAST} onClick={() => setBack(back - length)} />
                    <IconButton icon={CaretRight} label={t('Later', 'बाद में')} disabled={back >= length} onClick={() => setBack(back + length)} />
                  </div>
                </div>
                <PlanStrip lines={lines} days={days} today={today} wide={wide} onPlan={open} />
                {(weeks.some((w) => w.data?.more) || plans.data?.more) && <p className="mt-2 px-1 text-ink-3 t-small">{t('There is more in these weeks than can be shown at once.', 'इन हफ़्तों में और भी जांच हैं जो यहां नहीं दिख रहीं।')}</p>}
              </section>
            </div>
          )
        }
      </Await>
      {runs && <PlanSheet ask={fresh ?? held} onClose={() => { setFresh(null); setPicked(null) }} />}
    </Page>
  )
}

function Headline({ now, returned, lines, from, today, whole }: { now: Work[]; returned: number; lines: PlanLine[]; from: string; today: string; whole: boolean }) {
  const words = useUpkeepWords()
  const { t, due } = words
  const late = now.filter((w) => w.late)
  const todays = now.length - late.length
  const { kept, of } = keptOf(lines, from, today)
  const next = lines.map((l) => l.next).filter((d): d is string => Boolean(d)).sort()[0]
  const [only] = late
  return (
    <div>
      <h2 className="t-display text-[clamp(1.75rem,1.2rem+2vw,2.5rem)]">
        {late.length === 1 ? t(`One check is ${due(only!.daysLeft)}`, `एक जांच में ${due(only!.daysLeft)}`) : late.length ? t(`${late.length} checks are late`, `${late.length} जांच में देर हो गई`) : todays ? (todays === 1 ? t('One check to do today', 'आज एक जांच करनी है') : t(`${todays} checks to do today`, `आज ${todays} जांच करनी हैं`)) : t('Nothing is late', 'कोई जांच बाकी नहीं')}
      </h2>
      <p className="mt-2 text-lg text-ink-2">
        {[returned ? t(`${returned === 1 ? 'One' : returned} could not be done and ${returned === 1 ? 'needs' : 'need'} an answer`, `${returned === 1 ? 'एक' : returned} नहीं हो पाई, जवाब चाहिए`) : '', late.length && todays ? t(`${todays} more ${todays === 1 ? 'is' : 'are'} due today`, `आज ${todays} और करनी हैं`) : !now.length && next ? t(`The next one is ${due(daysBetween(today, next))}`, `अगली ${due(daysBetween(today, next))}`) : '', whole && of > 9 ? t(`${kept} of ${of} in the last ${daysBetween(from, today)} days were done on their day`, `पिछले ${daysBetween(from, today)} दिनों की ${of} में से ${kept} अपने दिन पर हुईं`) : ''].filter(Boolean).join(t('. ', '। '))}
      </p>
    </div>
  )
}

/** More than these would push the plan itself off the screen. */
const FEW = 4
/** What a supervisor acts on: do it, give it to somebody, or say why not. */
function Needed({ list, plans }: { list: Work[]; plans: Plan[] }) {
  const words = useUpkeepWords()
  const { t, say, due, date } = words
  const me = useMe()
  const base = useBase()
  const go = useGo()
  const [skip, setSkip] = useState<Work | null>(null)
  const [give, setGive] = useState<Work | null>(null)
  const put = usePutBack()
  const [, setPlan] = useParam('plan')
  const [all, setAll] = useState(false)
  const runs = me.can('asset.manage')
  if (!list.length)
    return (
      <div className="card flex items-center gap-4 p-5">
        <CheckCircle size={38} weight="duotone" className="shrink-0 text-go-text" aria-hidden />
        <div><p className="t-heading">{t('Nothing is waiting', 'कुछ बाकी नहीं')}</p><p className="text-ink-2 t-label">{t('What comes up next is on the plan.', 'आगे क्या है, प्लान में देखें।')}</p></div>
      </div>
    )
  return (
    <Section title={t('Waiting to be done', 'करनी बाकी हैं')} count={list.length}>
      <ul className="card ruled">
        {list.slice(0, all ? 60 : FEW).map((w) => (
          <li key={w.id} className="flex items-start gap-2 py-3 pl-4 pr-1.5">
            <Link to={`${base}/upkeep/${w.id}`} viewTransition onClick={() => goto('push')} className="-my-1 flex min-w-0 flex-1 items-start gap-3 rounded-xl py-1">
              {w.kind && <MachinePicture kind={w.kind} height={34} className="mt-0.5 shrink-0" />}
              <span className="min-w-0">
                <span className="block font-[660] leading-snug">{nameOf(w, words)}</span>
                <span className="block text-ink-2 t-small">{w.asset ? `${say(w.title)}, ${whereOf(w, words)}` : whereOf(w, words)}</span>
                {w.back && <BackLine reason={w.back.reason} className="mt-1" />}
                <span className="mt-1 block t-small"><b className={cx('font-[680]', w.late ? 'text-stop-text' : 'text-enamel-text')}>{w.late ? due(w.daysLeft) : w.daysLeft ? date(w.dueOn) : t('Today', 'आज')}</b><span className="text-ink-2">, {w.back ? t(`${first(w.back.by ?? 'Somebody')} could not do it`, `${first(w.back.by ?? 'कोई')} नहीं कर पाए`) : w.status === 'in_progress' && w.assignee ? t(`${first(w.assignee)} is on it`, `${first(w.assignee)} कर रहे हैं`) : w.assignee ? first(w.assignee) : t(`any ${words.skill(w.skill ?? '').toLowerCase()}`, `कोई भी ${words.skill(w.skill ?? '')}`)}</span></span>
              </span>
            </Link>
            <Menu
              label={t(`More for ${nameOf(w, words)}`, `${nameOf(w, words)} के लिए`)}
              items={[
                { label: t('Do it now', 'अभी करें'), icon: CheckCircle, onClick: () => go(`${base}/upkeep/${w.id}?start=1`), hidden: !w.canDo },
                { label: t('Give it to someone', 'किसी को दें'), icon: UserSwitch, onClick: () => setGive(w), hidden: !runs || (!w.back && !w.planId) || w.status === 'in_progress' },
                { label: t('Back for today', 'आज ही रखें'), icon: ArrowUUpLeft, onClick: () => void put.run({ workId: w.id }), hidden: !runs || !w.back },
                { label: t('Change the plan', 'प्लान बदलें'), icon: PencilSimple, onClick: () => setPlan(w.planId), hidden: !runs || !w.planId },
                { label: t('Open the machine', 'मशीन का पेज खोलें'), icon: ArrowBendUpRight, onClick: () => go(`${base}/equipment/${w.assetId}`), hidden: !w.assetId },
                { label: t('Leave it out this time', 'इस बार छोड़ें'), icon: SkipForward, onClick: () => setSkip(w), hidden: !runs },
              ]}
            />
          </li>
        ))}
        {list.length > FEW && !all && <li><Button tone="ghost" full onClick={() => setAll(true)}>{t(`Show all ${list.length}`, `सभी ${list.length} दिखाएं`)}</Button></li>}
      </ul>
      {runs && <SkipSheet work={skip} onClose={() => setSkip(null)} />}
      {runs && <GiveSheet work={give?.back ? null : give} plan={plans.find((p) => p.id === give?.planId) ?? null} onClose={() => setGive(null)} />}
      {runs && <GiveOnceSheet work={give?.back ? give : null} onClose={() => setGive(null)} />}
    </Section>
  )
}

/** Naming somebody for this check, and for the ones after it: that is how plans work. */
function GiveSheet({ work, plan, onClose }: { work: Work | null; plan: Plan | null; onClose: () => void }) {
  const words = useUpkeepWords()
  const { t } = words
  const [kept, setKept] = useState(plan)
  if (plan && plan !== kept) setKept(plan)
  return (
    <Sheet open={Boolean(work && plan)} onClose={onClose} title={t('Who does it?', 'कौन करेगा?')} sub={kept ? t(`${nameOf(kept, words)}. This one, and every one after it.`, `${nameOf(kept, words)}। यह और इसके बाद की सब।`) : undefined}>
      {kept && <Give key={kept.id} plan={kept} onDone={onClose} />}
    </Sheet>
  )
}
function Give({ plan: p, onDone }: { plan: Plan; onDone: () => void }) {
  const api = useApi()
  const { t } = useUpkeepWords()
  const [who, setWho] = useState(p.assigneeId)
  const save = useAct(api.assets.savePlan.mutationOptions(), { touch: ['assets'], feel: 'yes', done: t('Given', 'दे दी'), onDone })
  return (
    <div className="space-y-4 pb-2">
      <WhoPicker skill={p.skill as Skill} value={who} onChange={setWho} />
      <Button size="l" full busy={save.busy} disabled={who === p.assigneeId} onClick={() => void save.run({ id: p.id, assetId: p.assetId, title: p.title, everyDays: p.everyDays, skill: p.skill as Skill, checklist: p.checklist, assigneeId: who, nextOn: p.nextOn, active: p.active })}>{t('Give it', 'दें')}</Button>
    </div>
  )
}

const Waiting = () => (
  <div className="space-y-6">
    <Skeleton className="h-10 w-96 max-w-full" />
    <Skeleton className="h-6 w-72 max-w-full" />
    <Skeleton className="h-[34rem] rounded-card" />
  </div>
)
