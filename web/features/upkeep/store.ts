import { Broom, Cube, Drop, Factory, Hammer, Lightning, PaintRoller, Pipe, Plant, type Icon } from '@phosphor-icons/react'
import type { In, Out } from '@/lib/api'

export type Item = Out['stock']['items']['items'][number]
export type Move = Out['stock']['history']['items'][number]
type Phrase = readonly [en: string, hi: string]

/** The shelves of the store. An item may also stand on a shelf that somebody named themselves. */
export const SHELVES: Record<string, { en: string; hi: string; icon: Icon }> = {
  electrical: { en: 'Electrical', hi: 'बिजली', icon: Lightning },
  plumbing: { en: 'Plumbing', hi: 'प्लंबिंग', icon: Pipe },
  carpentry: { en: 'Carpentry', hi: 'बढ़ईगिरी', icon: Hammer },
  civil: { en: 'Paint and cement', hi: 'पेंट और सीमेंट', icon: PaintRoller },
  plant: { en: 'Plant room', hi: 'प्लांट रूम', icon: Factory },
  cleaning: { en: 'Cleaning', hi: 'सफ़ाई', icon: Broom },
  garden: { en: 'Garden', hi: 'बगीचा', icon: Plant },
  water: { en: 'Water', hi: 'पानी', icon: Drop },
  general: { en: 'Everything else', hi: 'बाकी सब', icon: Cube },
}
export const shelfOf = (category: string) => SHELVES[category] ?? { en: category.replace(/^./, (c) => c.toUpperCase()), hi: category, icon: Cube }
export const UNITS_COUNTED = ['pc', 'metre', 'litre', 'kg', 'pack', 'roll', 'tube'] as const

/** What a shelf looks like when it is well filled: three times the level at which more is bought, or what is on it now. */
export const fullOf = (x: Pick<Item, 'qty' | 'reorderAt'>): number => Math.max(x.reorderAt * 3, x.qty, 1)
/** `empty` is nothing left, `low` is at or under the level where more is bought. */
export const levelOf = (x: Pick<Item, 'qty' | 'low'>): 'empty' | 'low' | 'fine' => (x.qty <= 0 ? 'empty' : x.low ? 'low' : 'fine')

/** Emptiest first, measured against its own level: five bulbs of the twelve we want are fewer than four locks of the two. */
export const byNeed = (a: Item, b: Item): number => {
  const share = (x: Item) => (x.qty <= 0 ? -1 : x.reorderAt ? x.qty / x.reorderAt : 99)
  return share(a) - share(b) || a.name.localeCompare(b.name, 'en', { numeric: true })
}
/** Enough to fill the shelf again. */
export const toBuy = (x: Pick<Item, 'qty' | 'reorderAt'>): number => Math.max(1, x.reorderAt * 3 - x.qty)

/** Why something is given out when it is not for a complaint. The English goes on record. */
export const OUT_REASONS: readonly Phrase[] = [
  ['Daily use', 'रोज़ के काम के लिए'],
  ['Repair in a common area', 'कॉमन एरिया की मरम्मत'],
  ['Broken or spoilt', 'टूट गया या खराब'],
]
export const WHY_COUNTED: readonly Phrase[] = [
  ['Counted the shelf', 'गिनती की'],
  ['Counted wrongly before', 'पहले गलत गिना था'],
  ['Broken or spoilt', 'टूटा या खराब'],
  ['Could not be found', 'नहीं मिला'],
]
/** The reason that goes on record when a move is taken back. */
export const MISTAKE = 'Entered by mistake'
/**
 * What takes a move back: as many the other way. It never sets a total, because somebody else may be at the counter in the same
 * moment, and what they took has to stay counted.
 */
export const undoOf = (delta: number): Pick<In['stock']['move'], 'reason' | 'qty' | 'note'> => ({ reason: delta < 0 ? 'returned' : 'given', qty: Math.abs(delta), note: MISTAKE })
/** A slip of the thumb is noticed within minutes, by whoever made it. Later than that it is a correction, and asks for its reason. */
export const canTakeBack = (m: Pick<Move, 'reason' | 'note' | 'by' | 'createdAt'>, me: string, now: number): boolean =>
  m.reason !== 'used' && m.note !== MISTAKE && m.by === me && now - m.createdAt.getTime() < 15 * 60_000

/** Newest first, without the slips: a move that was taken back, and the one that took it back, are nothing that happened to the shelf. */
function withoutSlips<M extends Pick<Move, 'delta' | 'note'>>(moves: readonly M[]): M[] {
  const undone: number[] = []
  return moves.filter((m) => {
    if (m.note === MISTAKE) return void undone.push(-m.delta)
    const i = undone.indexOf(m.delta)
    if (i >= 0) undone.splice(i, 1)
    return i < 0
  })
}
/**
 * How long the shelf lasts at the pace of the last weeks, in days. Null when too little has gone out to say, because a guess here
 * would be believed.
 */
export function lastsFor(qty: number, moves: readonly Pick<Move, 'delta' | 'reason' | 'note' | 'createdAt'>[], now: number): number | null {
  const gone = withoutSlips(moves).filter((m) => m.reason === 'used' || m.reason === 'given')
  const oldest = gone.at(-1)
  if (gone.length < 3 || !oldest) return null
  const days = (now - oldest.createdAt.getTime()) / 86_400_000
  if (days < 7) return null
  const perDay = gone.reduce((n, m) => n - m.delta, 0) / days
  return Math.floor(qty / perDay)
}
