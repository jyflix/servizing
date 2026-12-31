import type { TicketStatus } from '@shared/tickets'
import { dueOf } from './clock'
import type { Item } from './words'

/** How wide a complaint opens beside the board. */
export const PANEL = '28.5rem'

export type Lane = 'new' | 'going' | 'hold' | 'check'
interface LaneInfo {
  id: Lane
  has: readonly TicketStatus[]
  en: string
  hi: string
  /** For the four segments of a phone. */
  short: { en: string; hi: string }
  /** What an empty one means. */
  clear: { en: string; hi: string }
}
export const LANES: readonly LaneInfo[] = [
  { id: 'new', has: ['new'], en: 'To give out', hi: 'सौंपने हैं', short: { en: 'New', hi: 'नए' }, clear: { en: 'Everything has somebody', hi: 'सब किसी न किसी के पास है' } },
  { id: 'going', has: ['assigned', 'accepted', 'on_the_way', 'in_progress'], en: 'With someone', hi: 'किसी के पास', short: { en: 'Going', hi: 'चालू' }, clear: { en: 'Nobody has a job right now', hi: 'अभी किसी के पास काम नहीं' } },
  { id: 'hold', has: ['on_hold'], en: 'On hold', hi: 'रुके हुए', short: { en: 'Held', hi: 'रुके' }, clear: { en: 'Nothing is waiting', hi: 'कुछ रुका हुआ नहीं' } },
  { id: 'check', has: ['resolved'], en: 'To be confirmed', hi: 'पुष्टि बाकी', short: { en: 'Check', hi: 'जांच' }, clear: { en: 'Nothing left to confirm', hi: 'कोई पुष्टि बाकी नहीं' } },
]
export const laneOf = (s: TicketStatus): Lane | null => LANES.find((l) => l.has.includes(s))?.id ?? null

const urgent = (x: Item) => (x.priority === 'emergency' ? 0 : 1)
const time = (d: Date | null, none: number) => d?.getTime() ?? none
/** Emergencies, then whatever runs out first. Held work by when it should start again, finished work by how long it has waited. */
const order: Record<Lane, (a: Item, b: Item) => number> = {
  new: (a, b) => urgent(a) - urgent(b) || dueOf(a).getTime() - dueOf(b).getTime(),
  going: (a, b) => urgent(a) - urgent(b) || dueOf(a).getTime() - dueOf(b).getTime(),
  hold: (a, b) => time(a.holdUntil, Infinity) - time(b.holdUntil, Infinity) || dueOf(a).getTime() - dueOf(b).getTime(),
  check: (a, b) => time(a.resolvedAt, 0) - time(b.resolvedAt, 0),
}

export function intoLanes(items: Item[]): Record<Lane, Item[]> {
  const lanes: Record<Lane, Item[]> = { new: [], going: [], hold: [], check: [] }
  for (const x of items) {
    const lane = laneOf(x.status)
    if (lane) lanes[lane].push(x)
  }
  for (const l of LANES) lanes[l.id].sort((a, b) => order[l.id](a, b) || a.number - b.number)
  return lanes
}
