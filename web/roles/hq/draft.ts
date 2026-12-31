import type { TreeId } from '@shared/catalog'
import { personName, phone } from '@shared/forms'
import { count, plural } from '@shared/money'
import { STATES } from '@shared/states'
import type { In } from '@/lib/api'
import type { Society } from './measures'

export interface TowerDraft {
  id: number
  name: string
  floors: number | null
  perFloor: number | null
  layout: string
  area: number | null
}
export interface Draft {
  step: Step
  name: string
  code: string
  /** False while the code still follows the name. */
  codeTyped: boolean
  kind: Society['kind']
  tree: TreeId | null
  city: string
  state: string
  address: string
  pincode: string
  towers: TowerDraft[]
  /** The tower being worked on. */
  at: number
  adminName: string
  adminPhone: string
}
export type Step = 0 | 1 | 2 | 3
export const steps = ['The place', 'Towers', 'The admin', 'Check'] as const
export const LAYOUTS = ['Studio', '1 BHK', '2 BHK', '3 BHK', '4 BHK'] as const

export const MOST = { floors: 60, perFloor: 40, towers: 40, flats: 3000 }
const AREA = [150, 20_000] as const

export const blank = (): Draft => ({
  step: 0, name: '', code: '', codeTyped: false, kind: 'family', tree: null, city: '', state: '', address: '', pincode: '',
  towers: [{ id: 1, name: 'A', floors: 10, perFloor: 4, layout: '2 BHK', area: null }], at: 1, adminName: '', adminPhone: '',
})
export const isBlank = (d: Draft): boolean => !d.name && !d.city && !d.adminName && !d.adminPhone && d.towers.length === 1

// ── Codes ────────────────────────────────────────────────────────────
const letters = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, '')
/** Three-letter codes this name could go by, the most natural first. */
export function codesFor(name: string, taken: Record<string, string>): string[] {
  const words = name.split(/\s+/).map(letters).filter(Boolean)
  const all = words.join('')
  if (all.length < 3) return []
  const [first = '', second = '', third = ''] = words
  const tail = first.slice(1).replace(/[AEIOU]/g, '')
  const found = [first.slice(0, 3), first[0]! + tail.slice(0, 2), first.slice(0, 2) + second.slice(0, 1), first.slice(0, 1) + second.slice(0, 2), first.slice(0, 1) + second.slice(0, 1) + third.slice(0, 1), all.slice(0, 3)]
  // Every name gets something, even when the good ones are gone.
  for (const last of 'XYZQW') found.push(first.slice(0, 2) + last)
  return [...new Set(found)].filter((c) => /^[A-Z]{3}$/.test(c) && !taken[c])
}

// ── Towers ───────────────────────────────────────────────────────────
export const flatsIn = (t: TowerDraft): number => (t.floors ?? 0) * (t.perFloor ?? 0)
export const flatsOf = (d: Draft): number => d.towers.reduce((n, t) => n + flatsIn(t), 0)
/** How the server will number them: floor, then place. */
export const labelOf = (t: Pick<TowerDraft, 'name'>, floor: number, place: number): string => `${t.name.trim() || '?'}-${floor}${String(place).padStart(2, '0')}`

/** The name after the last one: B after A, T5 after T4, and never one that is in use. */
export function nextName(towers: readonly TowerDraft[]): string {
  const used = new Set(towers.map((t) => t.name.trim().toUpperCase()))
  const last = towers[towers.length - 1]?.name.trim() ?? ''
  const numbered = /^(.*?)(\d+)$/.exec(last)
  if (numbered) for (let n = Number(numbered[2]) + 1; ; n++) if (!used.has(`${numbered[1]}${n}`.toUpperCase())) return `${numbered[1]}${n}`
  const start = /^[A-Y]$/i.test(last) ? last.toUpperCase().charCodeAt(0) + 1 : 65
  for (let c = start; c <= 90; c++) if (!used.has(String.fromCharCode(c))) return String.fromCharCode(c)
  for (let n = 1; ; n++) if (!used.has(`T${n}`)) return `T${n}`
}
const nextId = (towers: readonly TowerDraft[]) => Math.max(0, ...towers.map((t) => t.id)) + 1

/** Puts a copy of a tower after the last one. */
export function copyTower(d: Draft, from: TowerDraft, count = 1): Draft {
  const towers = [...d.towers]
  for (let i = 0; i < count && towers.length < MOST.towers; i++) towers.push({ ...from, id: nextId(towers), name: nextName(towers) })
  return { ...d, towers, at: towers[towers.length - 1]!.id }
}
export function dropTower(d: Draft, id: number): Draft {
  const i = d.towers.findIndex((t) => t.id === id)
  const towers = d.towers.filter((t) => t.id !== id)
  return { ...d, towers, at: d.at === id ? (towers[Math.min(i, towers.length - 1)]?.id ?? 0) : d.at }
}

// ── Mistakes ─────────────────────────────────────────────────────────
/** What is wrong with a field. `now` is for something plainly wrong, said as it is typed. The rest can wait until somebody moves on. */
export interface Problem {
  text: string
  now?: boolean
}
export type Problems = Record<string, Problem>

export function problemsOf(d: Draft, taken: { codes: Record<string, string>; ready: boolean }): [Problems, Problems, Problems, Problems] {
  const place: Problems = {}
  if (!d.name.trim()) place.name = { text: "Enter the society's name." }
  if (d.code && taken.codes[d.code]) place.code = { text: `${taken.codes[d.code]} already uses ${d.code}.`, now: true }
  else if (!/^[A-Z]{3}$/.test(d.code)) place.code = { text: 'The code is three letters, such as GUL.' }
  if (!d.tree) place.tree = { text: 'Choose a tree. It is how the society is told apart on the street.' }
  if (!d.city.trim()) place.city = { text: 'Enter the city.' }
  if (!d.state) place.state = { text: 'Choose the state.' }
  if (d.pincode && !/^\d{6}$/.test(d.pincode)) place.pincode = { text: 'A PIN code has six digits.', now: d.pincode.length > 6 || /\D/.test(d.pincode) }

  const towers: Problems = {}
  for (const t of d.towers) {
    const name = t.name.trim()
    if (!name) towers[`${t.id}.name`] = { text: 'Give it a name.' }
    else if (!/^[A-Z0-9][A-Z0-9 ]{0,11}$/i.test(name)) towers[`${t.id}.name`] = { text: 'Letters and numbers only, twelve at most.', now: true }
    else if (d.towers.some((x) => x.id !== t.id && x.name.trim().toLowerCase() === name.toLowerCase())) towers[`${t.id}.name`] = { text: `There is another tower ${name}.`, now: true }
    if (!t.floors) towers[`${t.id}.floors`] = { text: 'How many floors?', now: t.floors === 0 }
    else if (t.floors > MOST.floors) towers[`${t.id}.floors`] = { text: `${MOST.floors} floors at most.`, now: true }
    if (!t.perFloor) towers[`${t.id}.perFloor`] = { text: 'How many flats?', now: t.perFloor === 0 }
    else if (t.perFloor > MOST.perFloor) towers[`${t.id}.perFloor`] = { text: `${MOST.perFloor} a floor at most.`, now: true }
    if (!t.area) towers[`${t.id}.area`] = { text: 'Enter the area. Bills are worked out from it.' }
    else if (t.area < AREA[0] || t.area > AREA[1]) towers[`${t.id}.area`] = { text: 'From 150 to 20,000 square feet.', now: t.area > AREA[1] }
    if (!t.layout.trim()) towers[`${t.id}.layout`] = { text: 'What kind of flat?' }
  }
  if (flatsOf(d) > MOST.flats) towers.total = { text: `${plural(flatsOf(d), 'flat')} is too many for one society. The most is ${count(MOST.flats)}. Set up a second one for the rest.`, now: true }

  const admin: Problems = {}
  const person = personName.safeParse(d.adminName)
  if (!person.success) admin.adminName = { text: person.error.issues[0]!.message }
  if (!phone.safeParse(d.adminPhone).success) admin.adminPhone = { text: 'Enter a 10-digit mobile number.', now: d.adminPhone.replace(/\D/g, '').length > 12 }

  // Until the other societies are known a code cannot be promised.
  return [place, towers, admin, taken.ready ? {} : { taken: { text: 'Checking the code against your other societies.' } }]
}
export const firstTowerWithTrouble = (p: Problems): number | null => {
  const key = Object.keys(p).find((k) => k !== 'total')
  return key ? Number(key.split('.')[0]) : null
}

export const inputOf = (d: Draft): In['org']['createSociety'] => ({
  name: d.name.trim(), code: d.code, kind: d.kind, tree: d.tree!, city: d.city.trim(), state: d.state as (typeof STATES)[number], address: d.address.trim(), pincode: d.pincode,
  towers: d.towers.map((t) => ({ name: t.name.trim(), floors: t.floors!, perFloor: t.perFloor!, layout: t.layout.trim(), area: t.area! })),
  admin: { name: d.adminName.trim(), phone: d.adminPhone },
})
