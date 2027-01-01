import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { useBase } from '@/app/base'
import { useMe, useSociety } from '@/app/me'
import { useApi } from '@/lib/api'
import { now as clock } from '@/lib/clock'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Page } from '@/ui/Page'
import { DeskRaise } from './DeskRaise'
import { DraftSlip, SlipSoFar, type Spot } from './DraftSlip'
import { categoriesFor, onlyOneAt, placesFor } from './places'
import { promiseFor, useRules } from './promise'
import { titleFrom, useAnswers, useMadePage, useRaise } from './raise'
import { blankDraft, canPickTime, Details, slotFor, type Draft } from './RaiseDetails'
import { likeIt, Same } from './RaiseSame'
import { What, Where, Which } from './RaiseSteps'
import { Urgent } from './RaiseUrgent'

/** Reporting a problem. The office gets one form with everything on it; everyone else gets one question at a time. */
export function RaisePage() {
  const me = useMe()
  return me.can('ticket.raiseForOthers') ? <DeskRaise /> : <Raise />
}

/** Four taps and a photo: where, what, which, send. The answers print onto the slip as they are given. */
function Raise() {
  const api = useApi()
  const base = useBase()
  const me = useMe()
  const society = useSociety()
  const { t } = useWords()
  const wide = useWide()
  const rules = useRules()
  const a = useAnswers()
  const page = useMadePage()
  const [draft, setDraft] = useState<Draft>(blankDraft)
  const [now] = useState(clock)
  const { role } = me.active
  const resident = role === 'resident'
  // Also the flat somebody owns and does not live in: an empty one has nobody else to speak for it.
  const homes = resident ? me.homes.filter((h) => h.status === 'active').sort((a, b) => Number(b.livesHere) - Number(a.livesHere)) : []
  const home = homes.find((h) => h.unitId === a.unit)
  const spot: Spot | null = home ? { unit: home.label, place: '' } : a.place ? { place: a.place } : null
  const problem = spot && a.category && a.sub ? { category: a.category, sub: a.sub } : null

  // Guards and crew see the whole place, so they point at any tower. A society that is still being set up has none to show, and then
  // the tower is written with the place.
  const towers = useQuery(api.auth.societyTowers.queryOptions({ societyId: society.id }, { enabled: !resident, staleTime: Infinity }))
  const amenities = useQuery(api.amenities.list.queryOptions(undefined, { staleTime: 5 * 60_000 }))
  const groups = useMemo(() => placesFor(resident ? [...new Set(me.homes.filter((h) => h.status === 'active').map((h) => h.tower))] : (towers.data?.map((x) => x.name) ?? []), society.gates, amenities.data ?? []), [resident, me.homes, towers.data, society.gates, amenities.data])
  const common = useQuery(api.tickets.common.queryOptions({}, { enabled: !home }))
  const shared = spot && !home ? (common.data?.items ?? []) : []
  const same = problem && !home && !a.other ? likeIt(shared, problem, spot!.place) : []
  const known = new Map(a.category && spot && !home ? a.category.subs.flatMap((s) => likeIt(shared, { category: a.category!, sub: s }, spot.place).slice(0, 1).map((x) => [s.id, x.followers] as const)) : [])

  const raise = useRaise((made) => a.leave(page(made)))
  const send = () => {
    if (!spot || !problem) return
    const at = clock()
    void raise.run({
      category: problem.category.id, sub: problem.sub.id, unitId: home?.unitId, place: home ? '' : spot.place, photoIds: draft.photos, ...titleFrom(problem.sub, draft.words),
      slot: canPickTime(spot, problem) ? (slotFor(draft, at) ?? undefined) : undefined,
      contact: draft.name || draft.phone ? { name: draft.name, phone: draft.phone || undefined } : undefined,
    })
  }

  const step = !spot ? 'where' : !a.category ? 'what' : !a.sub ? 'which' : a.sub.priority === 'emergency' ? 'urgent' : same.length ? 'same' : 'details'
  const was = useRef(a.depth)
  const forward = a.depth >= was.current
  was.current = a.depth
  // The button that was pressed is gone with its question, so the focus moves to the next one, as soon as that is there: it waits until the last has left.
  const first = useRef(true)
  const question = useCallback((el: HTMLDivElement | null) => {
    if (el && !first.current) el.focus({ preventScroll: true })
    if (el) first.current = false
  }, [])
  const back = role === 'resident' ? `${base}/complaints` : base
  if (a.leaving) return <Page title=" "> </Page>
  if (step === 'urgent') return <Urgent spot={spot!} problem={problem!} busy={raise.busy} onSend={send} back={back} />

  const title = {
    where: t('Where is the problem?', 'दिक्कत कहां है?'),
    what: t('What is it about?', 'किस चीज़ की है?'),
    which: a.category ? t(a.category.en, a.category.hi) : '',
    same: t('Is it this one?', 'क्या यही है?'),
    details: t('Add a photo and send', 'फ़ोटो जोड़ें और भेजें'),
  }[step]
  const promise = problem ? promiseFor(problem.category.id, problem.sub.priority, new Date(now), rules, slotFor(draft, now)) : null
  return (
    <Page className={wide ? '!max-w-[64rem]' : undefined} title={title} back={back}>
      {/* A question slides in from the side. Clipped here, or the phone would think the page had grown wider and lose its tab bar. */}
      <div className="@container relative -mx-4 overflow-x-clip px-4">
        <div className={wide ? 'grid items-start gap-x-10 gap-y-5 @min-[50rem]:grid-cols-[minmax(0,1fr)_21rem]' : 'space-y-5'}>
          {/* A tablet has no room for the whole slip beside the questions. */}
          {spot && <div className={wide ? '@min-[50rem]:hidden' : undefined}><SlipSoFar spot={spot} category={a.category} sub={a.sub} onWhere={() => a.answer({}, ['unit', 'place', 'category', 'sub', 'other'])} onWhat={() => a.answer({}, a.sub ? ['sub', 'other'] : ['category', 'sub', 'other'])} /></div>}
          <div className="@container min-w-0">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={step} ref={question} tabIndex={-1} role="group" aria-label={title} initial={{ opacity: 0, x: forward ? 40 : -40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.07 } }} transition={spring.base} className="min-w-0 outline-none">
                {step === 'where' && (
                  <Where
                    homes={homes}
                    groups={groups}
                    askTower={!resident && !towers.data?.length}
                    onHome={(unit) => a.answer({ unit })}
                    onPlace={(place) => {
                      const only = onlyOneAt(place)
                      a.answer(only ? { place, category: only } : { place })
                    }}
                  />
                )}
                {step === 'what' && <What categories={categoriesFor(home ? null : spot!.place)} onPick={(c) => a.answer({ category: c.id })} />}
                {step === 'which' && <Which category={a.category!} priced={Boolean(home)} known={known} onPick={(s) => a.answer({ sub: s.id })} />}
                {step === 'same' && <Same list={same} onDifferent={() => a.answer({ other: '1' })} onJoined={() => a.leave(`${base}/complaints/${same[0]!.id}`)} />}
                {step === 'details' && <Details spot={spot!} problem={problem!} draft={draft} onDraft={setDraft} busy={raise.busy} onSend={send} resident={resident} />}
              </motion.div>
            </AnimatePresence>
          </div>
          {wide && (
            <aside className="hidden @min-[50rem]:block sticky top-[calc(4.5rem+var(--strip,0px))]">
              <DraftSlip spot={spot} problem={problem} promise={promise} />
            </aside>
          )}
        </div>
      </div>
    </Page>
  )
}
