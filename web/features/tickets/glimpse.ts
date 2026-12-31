import { useQueryClient, type Query } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { isOpen, ticketActions, type TicketActor } from '@shared/tickets'
import { useMe, type MeNow } from '@/app/me'
import { firstOf, type Detail, type Item, type Job } from './words'

type Known = Item & Partial<Pick<Job, 'detail' | 'contact'>> & { following?: boolean; raisedByMe?: boolean }
/** Every list in this area keeps its complaints in one of these. */
interface Lists {
  items?: Known[]
  open?: Known[]
  done?: Known[]
  pages?: { items?: Known[] }[]
}
const rowsOf = (d: Lists | undefined): Known[] => [...(d?.items ?? []), ...(d?.open ?? []), ...(d?.done ?? []), ...(d?.pages?.flatMap((p) => p.items ?? []) ?? [])]
const ALL = { queryKey: [['tickets']] }

/**
 * What the list a complaint was opened from already knows about it. Its page starts with that, so the slip, the journey and the
 * next step arrive together with the page, and the photos and the story join them a moment later.
 */
export function useGlimpse(): (id: string) => Detail | undefined {
  const queryClient = useQueryClient()
  const me = useMe()
  return (id) => {
    const lists = queryClient.getQueryCache().findAll(ALL).sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    for (const q of lists) {
      const x = rowsOf(q.state.data as Lists | undefined).find((r) => r.id === id)
      if (x) return sketch(x, me)
    }
    return undefined
  }
}

function sketch(x: Known, me: MeNow): Detail {
  const you = {
    worker: x.assignee?.id === me.user.id && me.can('ticket.work'),
    desk: me.can('ticket.triage'),
    owner: x.raisedByMe || me.homes.some((h) => h.unitId === x.unitId && h.status === 'active' && h.livesHere),
  }
  const open = isOpen(x.status)
  const spends = (x.status === 'in_progress' || x.status === 'on_hold') && (you.worker || you.desk) && me.can('ticket.work')
  return {
    ...x,
    you,
    // The same table the server reads. Its own answer follows within a moment and has the last word.
    can: [...new Set((Object.keys(you) as TicketActor[]).filter((who) => you[who]).flatMap((who) => ticketActions(x.status, who)))].filter((a) => (a !== 'hold' || x.priority !== 'emergency') && (a !== 'assign' || x.status !== 'in_progress')),
    owner: x.assignee && { name: firstOf(x.assignee.name), phone: x.assignee.phone },
    detail: x.detail ?? '',
    contact: x.contact ?? null,
    photos: x.photoId ? [{ id: x.photoId, stage: 'issue', by: null, createdAt: x.createdAt }] : [],
    canRemind: you.owner && open,
    canAddParts: spends,
    // Only the list of shared areas says who raised what, and all of those can be followed.
    canFollow: open && x.raisedByMe === false,
    following: x.following ?? false, raisedByMe: x.raisedByMe ?? false, canRate: false,
    startedAt: null, fixNote: '', ratingNote: '', closedWithCode: false, asset: null, raisedBy: null, closeCode: null, remindAgainAt: null, labourPaise: null, closesItselfAt: null, reopenUntil: null,
    parts: [], charges: [], events: [], olderEvents: false,
  }
}

/** The same list with this complaint as it now stands: changed where it is, moved to where it belongs, or gone. */
function withNow(name: string, d: Lists, now: Detail, add: boolean): Lists {
  const fresh = (x: Known): Known => (x.id === now.id ? ({ ...x, ...Object.fromEntries(Object.entries(now).filter(([k]) => k in x)) } as Known) : x)
  // Shared areas are listed while something is wrong there, and no longer.
  const stays = (x: Known) => name !== 'common' || x.id !== now.id || isOpen(x.status)
  const first = (list: Known[] = []) => (add && !list.some((x) => x.id === now.id) ? [now, ...list] : list).map(fresh).filter(stays)
  if (d.pages) return { ...d, pages: d.pages.map((p, i) => ({ ...p, items: i ? p.items?.map(fresh) : first(p.items) })) }
  if (d.items) return { ...d, items: first(d.items) }
  const jobs = [...(d.open ?? []), ...(d.done ?? [])].map(fresh).filter((x) => x.id !== now.id || now.you.worker)
  return { ...d, open: jobs.filter((x) => isOpen(x.status)), done: jobs.filter((x) => !isOpen(x.status)) }
}

/**
 * Whatever happens on a complaint's page, the lists hear of it at once, so going back never shows what was true a minute ago.
 * One that was just raised joins the lists it belongs to.
 */
export function useTellLists(now: Detail | undefined, raised: boolean): void {
  const queryClient = useQueryClient()
  const fresh = useRef(raised)
  useEffect(() => {
    if (!now) return
    const holds = (q: Query) => rowsOf(q.state.data as Lists | undefined).some((x) => x.id === now.id)
    const nameOf = (q: Query) => (q.queryKey[0] as string[])[1] ?? ''
    const wants = (q: Query) => fresh.current && ['mine', 'board'].includes(nameOf(q))
    const lists = queryClient.getQueryCache().findAll({ ...ALL, predicate: (q) => q.state.data !== undefined && (holds(q) || wants(q)) })
    for (const q of lists) queryClient.setQueryData(q.queryKey, withNow(nameOf(q), q.state.data as Lists, now, wants(q)), { updatedAt: q.state.dataUpdatedAt })
    // This one is right now, but others may have moved as well: ask again when a list is next looked at.
    if (lists.length) void queryClient.invalidateQueries({ ...ALL, refetchType: 'none', predicate: (q) => lists.includes(q) })
  }, [now, queryClient])
}
