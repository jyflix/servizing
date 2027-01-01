import { FileArrowUp, UsersThree } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBase } from '@/app/base'
import { useCodes, useMe, useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi, type Out } from '@/lib/api'
import { useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { ButtonLink } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { buildingsOf } from './Facade'
import { RequestCard } from './RequestCard'

export type Request = Out['people']['requests']['items'][number]
/** Long enough to see the light come on. The next request can be answered meanwhile. */
const STAYS = 2800

/** People at the door of the app. Letting one in puts the light on in their window. */
export function Requests() {
  const api = useApi()
  const me = useMe()
  const base = useBase()
  const society = useSociety()
  const [asked, setAsked] = useParam('id')
  const q = useQuery(api.people.requests.queryOptions())
  const flats = useQuery(api.people.flats.queryOptions())
  const permits = useQuery(api.security.permits.queryOptions({ only: 'open' }))
  /** Approved ones stay on screen for a moment after the server has let go of them. */
  const [welcomed, setWelcomed] = useState<Request[]>([])
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const welcome = useCallback((r: Request) => {
    setWelcomed((w) => [...w, r])
    timers.current.push(setTimeout(() => setWelcomed((w) => w.filter((x) => x.id !== r.id)), STAYS))
  }, [])
  const towers = useMemo(() => buildingsOf(flats.data ?? []), [flats.data])
  const list = useMemo(() => {
    const now = q.data?.items ?? []
    return [...now.filter((r) => !welcomed.some((w) => w.id === r.id)), ...welcomed].sort((a, b) => a.askedAt.getTime() - b.askedAt.getTime())
  }, [q.data, welcomed])
  const waiting = list.length - welcomed.length
  const codes = useCodes()
  const importing = me.active.role === 'admin' || me.active.role === 'hq'
  const known = !asked || !q.isSuccess || list.some((r) => r.id === asked)
  return (
    <Page title="Join requests" sub={waiting > 1 ? `${waiting}${q.data?.more ? ' or more' : ''} waiting, the longest wait first` : undefined} wide actions={<TopActions />}>
      {!known && <p className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-slab p-3.5 t-label text-ink-2" role="status">That request has already been answered.<button type="button" className="font-[660] text-enamel-text" onClick={() => setAsked(null)}>All right</button></p>}
      <Await
        query={q}
        skeleton={<div className="space-y-4">{[0, 1].map((i) => <Skeleton key={i} className="h-56 rounded-card" />)}</div>}
        isEmpty={() => !list.length}
        empty={
          <Empty icon={UsersThree} title="Nobody is waiting" action={<span className="flex flex-wrap justify-center gap-2.5"><ButtonLink to={`${base}/people`} tone="slab">Add someone to a flat</ButtonLink>{importing && <ButtonLink to={`${base}/people/import`} tone="slab" icon={FileArrowUp}>Import a sheet</ButtonLink>}</span>}>
            {codes
              ? `New residents sign in with their number, search for ${society.name} or its code ${society.code}, and name their flat. Their request lands here.`
              : 'Codes cannot be texted here, so a number alone lets nobody in. Add new residents to their flat and send each of them a joining link. Requests from people who are in the app already land here.'}
          </Empty>
        }
      >
        {() => (
          <ul className="space-y-4">
            <AnimatePresence initial={false} mode="popLayout">
              {list.map((r) => (
                <motion.li key={r.id} layout="position" initial={{ opacity: 0, y: -24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 90, transition: { duration: 0.2 } }} transition={spring.calm}>
                  <RequestCard request={r} tower={towers.find((t) => t.flats.some((f) => f.id === r.unitId))} welcomed={welcomed.some((w) => w.id === r.id)} pointed={asked === r.id} moving={permits.data?.items.find((p) => p.kind === 'move_in' && p.unitId === r.unitId)} onWelcome={welcome} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </Await>
    </Page>
  )
}
