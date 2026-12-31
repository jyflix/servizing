import { Buildings, CurrencyInr, GearSix, IdentificationCard, Kanban, UsersFour, UsersThree, Wrench, type Icon } from '@phosphor-icons/react'
import { count } from '@shared/money'
import type { Permission } from '@shared/roles'
import { istDay } from '@shared/time'
import type { Out } from '@/lib/api'

export type Entry = Out['society']['audit']['items'][number]

/** Parts of the app as people think of them, and the actions that belong to each. */
export const parts = {
  money: { label: 'Money', icon: CurrencyInr, of: ['payment', 'bill', 'charge', 'expense', 'rates'] },
  people: { label: 'Residents', icon: Buildings, of: ['people', 'family', 'flat', 'vehicle', 'helper', 'permit', 'handover'] },
  staff: { label: 'Staff', icon: UsersThree, of: ['staff', 'attendance', 'leave', 'roster', 'admin'] },
  complaints: { label: 'Complaints', icon: Kanban, of: ['ticket'] },
  gate: { label: 'Gate', icon: IdentificationCard, of: ['gate', 'parcel', 'patrol', 'incident', 'checkpoint', 'care'] },
  machines: { label: 'Machines', icon: Wrench, of: ['asset', 'upkeep', 'licence', 'vendor', 'reading', 'stock'] },
  community: { label: 'Community', icon: UsersFour, of: ['notice', 'poll', 'document', 'booking', 'amenity', 'pulse'] },
  settings: { label: 'Settings', icon: GearSix, of: ['settings', 'society', 'report'] },
} satisfies Record<string, { label: string; icon: Icon; of: string[] }>
export type Part = keyof typeof parts
export const partOf = (action: string): Part => {
  const first = action.split('.')[0]!
  return (Object.keys(parts) as Part[]).find((p) => (parts[p].of as string[]).includes(first)) ?? 'settings'
}

/** Books that a society keeps to itself. Head office reads what was done in them, and has no page of them to open. */
const own: Record<string, Permission> = { stock: 'stock.use', user: 'attendance.manage', roster: 'attendance.manage', leave: 'attendance.manage', helper: 'helper.manage', booking: 'booking.manage' }

/** Where the thing itself can be seen, from the role's own home. Null when it has no page, is gone for good, or is not for this reader. */
export function pageOf({ entity, entityId: id, action }: Pick<Entry, 'entity' | 'entityId' | 'action'>, may: (p: Permission) => boolean): string | null {
  if (action.endsWith('.remove') && entity !== 'unit') return null
  if (own[entity] && !may(own[entity])) return null
  const pages: Record<string, string> = {
    ticket: `/complaints/${id}`, expense: `/expenses?id=${id}`, payment: `/payments?id=${id}`, invoice: `/bills/${id}`, visit: `/gate-log?visit=${id}`, unit: `/people/${id}`, membership: `/team/${id}`, leave: `/leaves?id=${id}`,
    notice: `/notices/${id}`, poll: '/polls', document: '/documents', booking: `/bookings?booking=${id}`, amenity: '/bookings/setup', licence: `/licences?id=${id}`, vendor: `/vendors?id=${id}`, asset: `/equipment/${id}`, work_order: `/upkeep/${id}`, upkeep_plan: `/upkeep?plan=${id}`,
    helper: `/helpers?check=${id}`, permit: `/permits?id=${id}`, incident: `/incidents?id=${id}`, patrol: '/patrols', sos: '/sos-history', handover: '/handovers', stock: `/stock?item=${id}`, user: '/attendance', roster: '/roster', reading: '/log-book', pulse: '/pulse', checkpoint: '/patrols',
  }
  if (entity === 'society') return action === 'settings.save' || action === 'society.update' ? '/settings' : action === 'rates.change' ? '/rates' : action.startsWith('bill') ? '/bills' : action.startsWith('people') ? '/people' : null
  return id && pages[entity] ? pages[entity] : null
}

/** Things done many times a day. One line each would bury the decisions between them. */
const routine: Record<string, (n: number) => string> = {
  'gate.call': (n) => `phoned ${count(n)} flats from the gate`,
  'attendance.mark': (n) => `wrote ${count(n)} entries in the attendance book`,
  'payment.confirm': (n) => `confirmed ${count(n)} payments`,
}
const ENOUGH_TO_FOLD = 3

export interface Line {
  id: string
  /** The newest of them. */
  entry: Entry
  /** The rest of a folded run, newest first, with the first one included. Empty for a line of its own. */
  folded: Entry[]
  text: string
}
export interface Day {
  day: string
  lines: Line[]
}

/** Days, newest first, with one person's routine of a day folded into one line where the newest of them stood. */
export function byDay(entries: readonly Entry[]): Day[] {
  const days: Day[] = []
  const runs = new Map<string, Entry[]>()
  const keyOf = (e: Entry) => `${istDay(e.at)}|${e.who}|${e.action}`
  for (const e of entries) if (routine[e.action]) runs.set(keyOf(e), [...(runs.get(keyOf(e)) ?? []), e])
  for (const e of entries) {
    const day = istDay(e.at)
    let here = days[days.length - 1]
    if (here?.day !== day) days.push((here = { day, lines: [] }))
    const run = runs.get(keyOf(e))
    if (run && run.length >= ENOUGH_TO_FOLD) {
      if (run[0] === e) here.lines.push({ id: e.id, entry: e, folded: run, text: `${e.who} ${routine[e.action]!(run.length)}` })
    } else here.lines.push({ id: e.id, entry: e, folded: [], text: e.summary })
  }
  return days
}
