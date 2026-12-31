import { isOpen, ticketActions, type TicketActor } from '@shared/tickets'
import type { MeNow } from '@/app/me'
import { firstOf, type Detail, type Item, type Job } from './words'

export type Known = Item & Partial<Pick<Job, 'detail' | 'contact'>> & { following?: boolean; raisedByMe?: boolean }
/** Every list in this area keeps its complaints in one of these. */
export interface Lists {
  items?: Known[]
  open?: Known[]
  done?: Known[]
  pages?: { items?: Known[] }[]
}
export const rowsOf = (d: Lists | undefined): Known[] => [...(d?.items ?? []), ...(d?.open ?? []), ...(d?.done ?? []), ...(d?.pages?.flatMap((p) => p.items ?? []) ?? [])]

/** A complaint's page as far as a list can tell. */
export function sketch(x: Known, me: MeNow): Detail {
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
export function withNow(name: string, d: Lists, now: Detail, add: boolean): Lists {
  const fresh = (x: Known): Known => (x.id === now.id ? ({ ...x, ...Object.fromEntries(Object.entries(now).filter(([k]) => k in x)) } as Known) : x)
  // Shared areas are listed while something is wrong there, and no longer.
  const stays = (x: Known) => name !== 'common' || x.id !== now.id || isOpen(x.status)
  const first = (list: Known[] = []) => (add && !list.some((x) => x.id === now.id) ? [now, ...list] : list).map(fresh).filter(stays)
  if (d.pages) return { ...d, pages: d.pages.map((p, i) => ({ ...p, items: i ? p.items?.map(fresh) : first(p.items) })) }
  if (d.items) return { ...d, items: first(d.items) }
  const jobs = [...(d.open ?? []), ...(d.done ?? [])].map(fresh).filter((x) => x.id !== now.id || now.you.worker)
  return { ...d, open: jobs.filter((x) => isOpen(x.status)), done: jobs.filter((x) => !isOpen(x.status)) }
}
