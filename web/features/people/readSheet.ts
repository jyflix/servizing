import * as f from '@shared/forms'
import type { Relation } from './words'

export type Column = 'tower' | 'flat' | 'name' | 'phone' | 'relation'
export const COLUMNS: Column[] = ['tower', 'flat', 'name', 'phone', 'relation']
export const columnWords: Record<Column, string> = { tower: 'Tower', flat: 'Flat', name: 'Name', phone: 'Mobile', relation: 'Owner, tenant or family' }
/** Where each thing stands in the sheet, counted from 0. Null when the sheet does not have it. */
export type Places = Record<Column, number | null>
export interface Cells {
  /** The row's number in their own sheet, headings and empty rows counted, so they can find it there. */
  line: number
  flat: string
  name: string
  phone: string
  relation: string
}

export interface Line {
  line: number
  cells: string[]
}
export type Editable = Exclude<keyof Cells, 'line'>

/** Cells copied from Excel or Sheets come with tabs, files with commas or semicolons. Quoted cells may hold any of them, and line breaks. */
export function splitText(text: string): Line[] {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const head = clean.slice(0, 4000)
  const count = (c: string) => head.split(c).length
  const cut = head.includes('\t') ? '\t' : count(';') > count(',') ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!
    if (quoted) {
      if (c !== '"') cell += c
      else if (clean[i + 1] === '"') { cell += '"'; i++ } else quoted = false
    } else if (c === '"' && cell === '') quoted = true
    else if (c === cut) { row.push(cell); cell = '' } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' } else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.map((r, i) => ({ line: i + 1, cells: r.map((x) => x.replace(/\s+/g, ' ').trim()) })).filter((r) => r.cells.some(Boolean))
}

const HEADS: [Column, RegExp][] = [
  ['phone', /mobile|phone|contact|whats|cell|^no\.?$|मोबाइल|फ़ोन|फोन/i],
  ['relation', /relation|type|status|role|category|occup|owner ?\/|own.*ten|संबंध/i],
  ['tower', /tower|block|wing|building|टावर|ब्लॉक/i],
  ['flat', /flat|unit|apart|house|door|villa|फ्लैट|फ़्लैट/i],
  ['name', /name|resident|member|person|नाम/i],
]
const KINDS: [Relation, RegExp][] = [
  ['owner', /^(owner|own|landlord|self|proprietor|मालिक|मकान मालिक)\b|^o$/i],
  ['tenant', /^(tenant|tenent|tennant|rent|rented|renter|lessee|on rent|किरायेदार)|^t$/i],
  ['family', /^(family|member|spouse|wife|husband|son|daughter|child|kid|mother|father|parent|brother|sister|relative|co-?owner|परिवार|पत्नी|पति)|^f$/i],
]
export const readRelation = (text: string): Relation | null => KINDS.find(([, r]) => r.test(text.trim()))?.[0] ?? null
const plain = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
const isPhone = (s: string) => f.phone.safeParse(s).success

/** Works out what each column holds: from its heading when there is one, else from what is in it. */
export function findPlaces(lines: readonly Line[], labels: readonly string[], towers: readonly string[]): { places: Places; headed: boolean } {
  const rows = lines.map((l) => l.cells)
  const top = rows[0] ?? []
  const places: Places = { tower: null, flat: null, name: null, phone: null, relation: null }
  const said = top.map((h) => HEADS.find(([, r]) => r.test(h))?.[0] ?? null)
  const headed = said.filter(Boolean).length >= 2 && !top.some(isPhone)
  if (headed) for (const [i, c] of said.entries()) if (c && places[c] === null) places[c] = i
  const body = rows.slice(headed ? 1 : 0, 80)
  const known = new Set(labels.map(plain))
  const names = new Set(towers.map(plain))
  const width = Math.max(0, ...rows.slice(0, 80).map((r) => r.length))
  const share = (i: number, test: (s: string) => boolean) => {
    const full = body.map((r) => r[i] ?? '').filter(Boolean)
    return full.length ? full.filter(test).length / full.length : 0
  }
  const free = () => Array.from({ length: width }, (_, i) => i).filter((i) => !Object.values(places).includes(i))
  const claim = (c: Column, test: (s: string) => boolean, least: number) => {
    if (places[c] !== null) return
    const best = free().map((i) => [i, share(i, test)] as const).sort((a, b) => b[1] - a[1])[0]
    if (best && best[1] >= least) places[c] = best[0]
  }
  claim('phone', isPhone, 0.5)
  claim('flat', (s) => known.has(plain(s)), 0.5)
  claim('relation', (s) => readRelation(s) !== null, 0.6)
  if (places.flat === null) {
    claim('tower', (s) => names.has(plain(s)), 0.6)
    claim('flat', (s) => /^\d{1,4}[A-Z]?$/i.test(s), 0.6)
  }
  claim('name', (s) => /[^\d\W]{2,}/u.test(s) || /[\u0900-\u097F]{2,}/.test(s), 0.6)
  return { places, headed }
}

/** The sheet as rows of the four things we need. */
export function pick(lines: readonly Line[], places: Places, headed: boolean, everyoneIs: Relation | null): Cells[] {
  const at = (r: string[], i: number | null) => (i === null ? '' : (r[i] ?? ''))
  return lines.slice(headed ? 1 : 0).map(({ line, cells: r }) => {
    const tower = at(r, places.tower)
    const flat = at(r, places.flat)
    return { line, flat: tower && flat && !plain(flat).startsWith(plain(tower)) ? `${tower.replace(/^(tower|block|wing)\s*/i, '')}-${flat}` : flat, name: at(r, places.name), phone: at(r, places.phone), relation: at(r, places.relation) || (everyoneIs ?? '') }
  })
}

export interface Judged {
  /** What goes to the server: tidied, with relations in its words. */
  send: Cells
  unitId: string | null
  problem: string | null
  /** The cell to look at. */
  where: Editable | null
  /** Set when a word was understood as something else: "Wife" is family. */
  readAs: string | null
}

/** Judges rows the way the server will, so that mistakes can be put right before anything is sent. */
export function judge(rows: readonly Cells[], flats: readonly { id: string; label: string }[]): Judged[] {
  const exact = new Map(flats.map((u) => [u.label.toUpperCase(), u]))
  const loose = new Map<string, { id: string; label: string }[]>()
  for (const u of flats) loose.set(plain(u.label), [...(loose.get(plain(u.label)) ?? []), u])
  const seen = new Map<string, number>()
  return rows.map((row, i) => {
    const bad = (where: Editable, problem: string): Judged => ({ send: row, unitId: null, problem, where, readAs: null })
    if (!row.flat.trim()) return bad('flat', 'The flat is missing')
    const close = exact.has(row.flat.trim().toUpperCase()) ? [exact.get(row.flat.trim().toUpperCase())!] : (loose.get(plain(row.flat)) ?? [])
    if (close.length > 1) return bad('flat', `Could be ${close.map((u) => u.label).join(' or ')}`)
    const flat = close[0]
    if (!flat) return bad('flat', `There is no flat ${row.flat.trim()}`)
    const name = f.personName.safeParse(row.name)
    if (!name.success) return bad('name', row.name.trim() ? name.error.issues[0]!.message.replace(/\.$/, '') : 'The name is missing')
    const phone = f.optionalPhone.safeParse(row.phone.trim())
    if (!phone.success) return bad('phone', 'Not a 10-digit mobile number')
    const relation = readRelation(row.relation)
    if (!relation) return bad('relation', row.relation.trim() ? 'Write owner, tenant or family' : 'Owner, tenant or family?')
    const key = phone.data ? `${flat.id}#${phone.data}` : `${flat.id}@${name.data.toLowerCase()}`
    const twin = seen.get(key)
    if (twin !== undefined) return bad(phone.data ? 'phone' : 'name', phone.data ? `Same number as row ${rows[twin]!.line}. Leave it empty for whoever shares it` : `Same person as row ${rows[twin]!.line}`)
    seen.set(key, i)
    return { send: { line: row.line, flat: flat.label, name: name.data, phone: phone.data ?? '', relation }, unitId: flat.id, problem: null, where: null, readAs: row.relation.trim().toLowerCase().startsWith(relation) ? null : relation }
  })
}

const quote = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
export const toCsv = (rows: readonly (readonly string[])[]): string => rows.map((r) => r.map(quote).join(',')).join('\r\n')
