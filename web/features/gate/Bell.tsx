import { useQuery } from '@tanstack/react-query'
import { AnimatePresence } from 'motion/react'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MINUTE } from '@shared/time'
import { nextVisitStatus, type VisitStatus } from '@shared/visits'
import type { GateScene } from '@/art/GateScene'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { now as clock } from '@/lib/clock'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { useLive } from '@/lib/live'
import { LATE } from '@/lib/patience'
import { alarm as loud } from '@/lib/sound'
import { dismiss, toast } from '@/lib/toast'
import { useHeld } from '@/lib/urgent'
import { RingContext, type Ringing } from './ringing'
import { RingScreen, sayEnded, sceneOf, type Answer, type Ended } from './RingScreen'
import { callOf, isRinging, whoseTurn } from './turn'
import { visitorName } from './words'

/** How long it says what became of the question before the screen goes back. */
const SAID_MS = 1900
/** How long there is a line for whoever was put away. After that the guard has rung again, or done something else. */
const WAY_BACK_MS = 3 * MINUTE

/**
 * The most important thing the app does. Someone is standing at the gate: take over the screen, say who, and make both answers one thumb
 * away. Every phone in the flat shows this, and all of them clear the moment anyone answers.
 *
 * It stands around the pages of every role. Somebody who works in the office of one society and lives in another is at home for whoever
 * comes there, whatever the app is on.
 */
export function Bell({ children }: { children: ReactNode }) {
  const me = useMe()
  const api = useApi()
  const { t } = useWords()
  const rung = me.hats.some((h) => h.role === 'resident') && (!me.viaLink || me.active.role === 'resident')
  const q = useQuery(api.gate.ringing.queryOptions(undefined, { enabled: rung, staleTime: 0, refetchInterval: 60_000 }))
  // Once it is answered it stays answered. On a slow line the list that says so comes long after the news, and until then the old one would
  // ask, and ring, a second time.
  const [over, setOver] = useState<ReadonlySet<string>>(new Set())
  const list = useMemo(() => (q.data ?? []).filter((v) => !over.has(v.id)), [q.data, over])
  const ready = !rung || (q.isSuccess && !q.isFetching)
  const Scene = useScene(rung)

  const [away, setAway] = useState<ReadonlySet<string>>(new Set())
  /** The one that somebody has opened themselves. It keeps its turn when another visitor comes in between, and has to wait then. */
  const [wanted, setWanted] = useState<string | null>(null)
  /** Opened by a tap just now, so nobody is taken by surprise. */
  const [tapped, setTapped] = useState<string | null>(null)
  /** Answers of this phone that are on their way. Each on its own: one that hangs on a bad line must not hold up the next. */
  const [going, setGoing] = useState<ReadonlyMap<string, { visit: Ringing; answer: Answer }>>(new Map())
  /** The one that was answered a moment ago. Nobody else takes its place before it is known what came of it, unless that takes long. */
  const [held, setHeld] = useState<Ringing | null>(null)
  const [ended, setEnded] = useState<Ended | null>(null)
  const met = useRef(new Set<string>())
  const before = useRef<string | null>(null)

  // An SOS comes first: one at home, one of their own, and the button while somebody has just opened it. The ring stands behind it, and comes
  // up after that. Only over the page of the button it comes as well when it is asked for there.
  const alarm = useHeld('alarm')
  const calling = useHeld('calling')
  const button = useHeld('button')
  const now = clock()
  const { first, after } = whoseTurn(list, { now, away, met: met.current, wanted, shown: before.current, held: button, sent: going })
  // Until it has been read what came of it, nobody else takes its place either.
  const shown = alarm || calling ? null : (ended?.visit ?? held ?? first)

  const [tick, beat] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const goes = list.filter((v) => isRinging(v, clock()))
    for (const v of goes) met.current.add(callOf(v))
    if (!goes.length) return
    const timer = setTimeout(beat, Math.min(...goes.map((v) => v.ringUntil!.getTime())) - clock() + 50)
    return () => clearTimeout(timer)
  }, [list, tick])

  // It goes for everybody who rings, also behind the question that somebody reads at the moment.
  const heard = alarm || calling ? [] : list.filter((v) => isRinging(v, now) && !away.has(callOf(v)) && !going.has(v.id) && (!button || v.id === wanted))
  const calls = heard.map(callOf).join()
  useEffect(() => {
    if (!calls) return
    const ring = () => {
      loud.bell()
      haptic('yes')
    }
    ring()
    const timer = setInterval(ring, 3400)
    return () => clearInterval(timer)
  }, [calls])

  // The guard sees "Meera is looking at it" as soon as this appears.
  const seen = useAct(api.gate.seen.mutationOptions(), { quiet: true, feel: 'none', byItself: true })
  const told = useRef(new Set<string>())
  useEffect(() => {
    before.current = shown?.id ?? null
    if (!shown) return
    if (tapped !== shown.id) setTapped(null)
    const call = callOf(shown)
    if (ended || going.has(shown.id) || told.current.has(call)) return
    told.current.add(call)
    void seen.run({ visitId: shown.id })
  }, [shown, ended, going]) // eslint-disable-line react/exhaustive-deps

  const nameOf = (id: string) => {
    const v = going.get(id)?.visit ?? list.find((x) => x.id === id)
    return v ? visitorName(v) : ''
  }
  const decide = useAct(api.gate.decide.mutationOptions(), { touch: ['gate'], feel: 'yes', done: () => null, about: ({ visitId }) => nameOf(visitId) })
  const release = (id: string) => setHeld((v) => (v?.id === id ? null : v))
  /** What became of it, as it was said here: from the answer to the tap or from the news, whichever is here first. */
  const known = useRef(new Map<string, Ended>())
  const finish = (e: Ended, answered: boolean) => {
    const { id } = e.visit
    const said = known.current.get(id)
    // A yes is not the last word: somebody else at home can still say no to it. Then every phone that has shown the yes says that too.
    if (said && (said.state !== 'allowed' || e.state === 'allowed')) return
    known.current.set(id, e)
    setOver((o) => new Set(o).add(id))
    release(id)
    if (before.current === id) setEnded(e)
    // They have put it away since, or somebody else is asked about by now.
    else if (answered || said) toast(`${visitorName(e.visit)}: ${sayEnded(e, t)}`, { tone: answered ? 'good' : 'plain' })
  }
  const sending = useRef(new Set<string>())
  /** A yes that somebody else has given while the no of this phone was on its way. The no still counts, so this is only told when that gets lost. */
  const meanwhile = useRef(new Map<string, Ended>())
  const reply = async (visit: Ringing, answer: Answer) => {
    const { id } = visit
    if (sending.current.has(id)) return
    sending.current.add(id)
    setGoing((g) => new Map(g).set(id, { visit, answer }))
    setHeld(visit)
    const free = setTimeout(release, LATE, id)
    const done = await decide.run({ visitId: id, answer })
    clearTimeout(free)
    sending.current.delete(id)
    setGoing((g) => new Map([...g].filter(([of]) => of !== id)))
    release(id)
    const other = meanwhile.current.get(id)
    meanwhile.current.delete(id)
    if (done) finish({ visit, state: sceneOf(done.status), by: null }, true)
    else if (other) finish(other, true)
  }
  useEffect(() => {
    if (!ended) return
    setWanted((id) => (id === ended.visit.id ? null : id))
    const timer = setTimeout(() => setEnded(null), SAID_MS)
    return () => clearTimeout(timer)
  }, [ended])
  useEffect(() => {
    if (wanted && ready && !list.some((v) => v.id === wanted)) setWanted(null)
  }, [wanted, ready, list])

  // This phone's own answer can come back as news before the server has said "done" to the tap.
  const mine = me.user.name
  useLive('ring_end', (e) => {
    const id = String(e.data?.visitId)
    takeDown(id)
    const status = e.data?.status as VisitStatus
    // The ring has stopped, and it can still be answered.
    if (status === 'no_reply') return
    const own = going.get(id)
    const visit = own?.visit ?? (shown?.id === id ? shown : (list.find((v) => v.id === id) ?? known.current.get(id)?.visit))
    const by = e.data?.decidedBy as string | null
    let became: Ended | null = null
    // Nobody here has answered, and the guard did not wait any longer.
    if (visit && status === 'inside') became = { visit, state: 'allowed', by: null, unasked: true }
    else if (visit && (status === 'approved' || status === 'denied' || status === 'leave_at_gate')) became = { visit, state: sceneOf(status), by: by && by !== mine ? by.split(' ')[0]! : null }
    if (own && became && nextVisitStatus(status, own.answer)) return void meanwhile.current.set(id, became)
    if (own) decide.heard({ visitId: id, answer: own.answer })
    if (became) return finish(became, Boolean(own))
    setOver((o) => new Set(o).add(id))
    release(id)
  })

  const open = useCallback((id: string) => {
    setTapped(id)
    setWanted(id)
  }, [])
  const putAway = (v: Ringing) => {
    setAway((a) => new Set(a).add(callOf(v)))
    if (wanted === v.id) setWanted(null)
    // An answer that is on its way goes on trying. The screen is free again.
    release(v.id)
  }
  // The pages of a resident have a line for whoever still waits. In any other role this is the way back, once the next question is out of the way.
  const unlisted = me.active.role !== 'resident' || Boolean(me.waiting)
  const left = unlisted && !shown && !alarm && !calling ? list.filter((v) => away.has(callOf(v)) && !going.has(v.id)) : []
  const back = left[0]?.id
  const line = !left.length ? '' : left.length > 1 ? t(`${left.length} visitors are still at your gate`, `${left.length} लोग अभी आपके गेट पर हैं`) : t(`${visitorName(left[0]!)} is still at the gate`, `${visitorName(left[0]!)} अभी गेट पर हैं`)
  useEffect(() => {
    if (!back) return
    const id = toast(line, { ms: WAY_BACK_MS, action: { label: t('Answer', 'जवाब दें'), run: () => open(back) } })
    return () => dismiss(id)
  }, [back, line]) // eslint-disable-line react/exhaustive-deps

  const up = shown !== null || alarm
  const value = useMemo(() => ({ list, ready, open, up }), [list, ready, open, up])
  return (
    <RingContext value={value}>
      {children}
      {createPortal(
        <AnimatePresence>
          {shown && (
            <RingScreen
              key={shown.id}
              visit={shown}
              Scene={Scene}
              ringing={!ended && isRinging(shown, now)}
              asked={tapped === shown.id}
              going={going.get(shown.id)?.answer ?? null}
              ended={ended}
              after={first && first.id !== shown.id && !going.has(first.id) ? after + 1 : after}
              elsewhere={shown.societyId !== me.society?.id}
              onAnswer={(answer) => void reply(shown, answer)}
              onHide={() => putAway(shown)}
            />
          )}
        </AnimatePresence>,
        document.body,
      )}
    </RingContext>
  )
}

/** The picture is a file of its own, and is fetched before anybody comes. The question does not wait for it. */
function useScene(on: boolean): typeof GateScene | null {
  const [scene, setScene] = useState<{ Scene: typeof GateScene } | null>(null)
  useEffect(() => {
    if (!on) return
    let timer: number | undefined
    const load = () => void import('@/art/GateScene').then(({ GateScene: Scene }) => setScene({ Scene }), () => (timer = window.setTimeout(load, 10_000)))
    load()
    return () => window.clearTimeout(timer)
  }, [on])
  return scene?.Scene ?? null
}

/** The question also lies among the alerts of this phone, with buttons that would do nothing now. News about the visit has the same tag, and no visit in its data. */
function takeDown(visitId: string): void {
  void navigator.serviceWorker
    ?.getRegistration()
    .then((r) => r?.getNotifications({ tag: `visit-${visitId}` }))
    .then((alerts) => alerts?.forEach((n) => (n.data as { visitId?: string } | null)?.visitId && n.close()))
    .catch(() => {})
}
