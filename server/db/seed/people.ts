import { PERSONAS } from '@shared/personas'
import type { Role, StaffRole } from '@shared/roles'
import { defaultSettings, type SocietySettings } from '@shared/settings'
import type { Shift } from '@shared/duty'
import { addDays, daysBetween } from '@shared/time'
import { namePicker, type CommunityId, type NamePicker } from './names'
import type { Profile, StaffSpec } from './profiles'
import type { Row, Rows } from './save'
import { shiftNow } from './shifts'
import { later, type Clock, type Dice, type Phones } from './tools'

export interface Person {
  residentId: string
  /** Null for children and for grown-ups who do not use the app. */
  userId: string | null
  name: string
  phone: string | null
  relation: 'owner' | 'tenant' | 'family'
  child: boolean
  senior: boolean
  livesHere: boolean
}
/** Somebody who can answer in the app. */
export type Member = Person & { userId: string }
export interface Flat {
  id: string
  label: string
  towerId: string
  tower: string
  floor: number
  place: number
  area: number
  occupancy: 'owner' | 'tenant' | 'vacant'
  gateRules: { delivery: 'ask' | 'allow' | 'gate'; cab: 'ask' | 'allow' } | null
  /** Whoever speaks for the flat comes first. */
  people: Person[]
}
export interface Worker extends StaffSpec {
  userId: string
  membershipId: string
  phone: string
  lang: 'en' | 'hi'
  /** Their normal shift. The roster may say something else for one day. */
  shift: Shift
}

export const ORG_ID = 'org_vriksha'
const persona = (id: string) => PERSONAS.find((p) => p.id === id)!

/** One society while its rows are being made: who lives there, who works there, and what everything is called. */
export class Soc {
  readonly id: string
  readonly settings: SocietySettings
  readonly flats: Flat[] = []
  readonly staff: Worker[] = []
  /** Days since the society went live, or since its set-up began. */
  readonly age: number
  private readonly counts = new Map<string, number>()

  constructor(
    readonly p: Profile,
    readonly rows: Rows,
    readonly clock: Clock,
    readonly d: Dice,
    readonly phones: Phones,
    readonly names: NamePicker,
  ) {
    this.id = `soc_${p.code.toLowerCase()}`
    this.age = p.bills.months ? d.int(290, 460) : 46
    this.settings = settingsFor(p, clock, phones)
  }

  /** `tkt_gul_1`, `tkt_gul_2`: the same thing has the same address each time the demo starts. */
  newId(prefix: string): string {
    const n = (this.counts.get(prefix) ?? 0) + 1
    this.counts.set(prefix, n)
    return `${prefix}_${this.p.code.toLowerCase()}_${n}`
  }
  worker(key: string): Worker {
    return this.staff.find((w) => w.key === key)!
  }
  /** Whoever holds this seat first: the admin, the desk, the supervisor. */
  office(role: StaffRole): Worker {
    return this.staff.find((w) => w.role === role) ?? this.staff[0]!
  }
  flat(label: string): Flat {
    return this.flats.find((u) => u.label === label)!
  }
  get livedIn(): Flat[] {
    return this.flats.filter((u) => u.occupancy !== 'vacant')
  }
  /** Somebody in this flat who uses the app: usually the main contact, sometimes the partner. */
  member(flat: Flat): Member {
    const using = flat.people.filter((p): p is Member => p.userId !== null && p.livesHere)
    return using.length > 1 && this.d.chance(0.35) ? using[1]! : using[0]!
  }
  audit(at: Date, by: { userId: string; role: Role } | null, action: string, entity: string, entityId: string | null, summary: string, data?: Record<string, unknown>): void {
    this.rows.auditLog.push({ id: this.newId('aud'), orgId: ORG_ID, societyId: this.id, actorId: by?.userId ?? null, actorRole: by?.role ?? 'system', action, entity, entityId, summary, data: data ?? null, createdAt: at })
  }
}

/**
 * Days between the bill and its due date in Gulmohar Greens. Chosen so that this month's bill falls due a few days from
 * now, whatever day of the month the demo starts on.
 */
function dueDaysFor(clock: Clock): number {
  const date = Number(clock.today.slice(8))
  return [10, 15, 20, 25, 30].find((days) => days + 1 >= date + 2) ?? 30
}

function settingsFor(p: Profile, clock: Clock, phones: Phones): SocietySettings {
  const s = defaultSettings()
  const { perSqft, servicePct, capital, power, water, lateMonthlyPct } = p.bills
  return {
    ...s,
    gate: { ...s.gate, gates: p.code === 'GUL' ? ['Main gate', 'Service gate'] : ['Main gate'], phone: phones.next() },
    helpdesk: { ...s.helpdesk, phone: phones.next() },
    billing: {
      ...s.billing, fixedPaisePerSqft: perSqft, servicePct, capitalPaisePerSqft: capital, commonPowerPaise: power, waterPaise: water, dueDays: p.bills.dueDays || dueDaysFor(clock), lateMonthlyPct,
      prefix: p.code, upiId: `${p.tree}@example`, payee: p.name, bank: { account: '000011112222', ifsc: 'DEMO0000001' },
    },
    emergency: [...s.emergency, { label: 'Lift rescue', phone: phones.next() }],
    site: { lat: p.lat, lng: p.lng, radiusMetres: 300 },
    features: { wellbeing: p.kind === 'senior', childExit: p.kind !== 'senior' },
  }
}

// ── Buildings ────────────────────────────────────────────────────────
function build(soc: Soc) {
  const { p, rows, clock, d, age } = soc
  // Kadamb Rise is still being handed over. The others have been live for the better part of a year or more.
  const live = p.bills.months > 0
  const liveOn = live ? clock.day(-age) : null
  const createdAt = clock.at(live ? -age - 38 : -age, '11:20')
  rows.societies.push({ id: soc.id, orgId: ORG_ID, code: p.code, name: p.name, kind: p.kind, tree: p.tree, city: p.city, state: p.state, address: p.address, pincode: p.pincode, status: live ? 'live' : 'onboarding', settings: soc.settings, liveOn, createdAt })
  for (const [sort, t] of p.towers.entries()) {
    const towerId = `twr_${p.code.toLowerCase()}_${t.name.toLowerCase()}`
    rows.towers.push({ id: towerId, societyId: soc.id, name: t.name, floors: t.floors, perFloor: t.perFloor, sort })
    for (let floor = 1; floor <= t.floors; floor++)
      for (let place = 1; place <= t.perFloor; place++) {
        const number = `${floor}${String(place).padStart(2, '0')}`
        const { layout, area } = p.homes[place - 1]!
        const flat: Flat = { id: `unt_${p.code.toLowerCase()}_${t.name.toLowerCase()}${number}`, label: `${t.name}-${number}`, towerId, tower: t.name, floor, place, area, occupancy: 'vacant', gateRules: null, people: [] }
        soc.flats.push(flat)
        rows.units.push({ id: flat.id, societyId: soc.id, towerId, floor, place, number, label: flat.label, layout, areaSqft: area, handedOverOn: p.since ? addDays(`${p.since}-04-01`, d.int(0, 420)) : null, createdAt })
      }
  }
}

// ── Homes ────────────────────────────────────────────────────────────
type Newcomer = Omit<Person, 'residentId' | 'userId' | 'phone'> & { phone: string | null; userId?: string; onApp?: boolean; title?: string }

/** Puts people in a flat, each phone with an account of its own. They joined the app when the society did, or when they moved in. */
function settle(soc: Soc, flat: Flat, people: Newcomer[], movedInOn: string | null): void {
  const { rows, clock, d } = soc
  const since = Math.max(-soc.age, movedInOn ? daysBetween(clock.today, movedInOn) : -soc.age)
  const joinedAt = clock.at(Math.min(-2, since + d.int(0, soc.p.bills.months ? 40 : 3)), d.int(540, 1200))
  for (const [i, { onApp = false, title = '', ...who }] of people.entries()) {
    const residentId = soc.newId('res')
    const userId = who.phone ? (who.userId ?? soc.newId('usr')) : null
    // A second apart, so that a flat's people stay in this order.
    const createdAt = new Date(joinedAt.getTime() + i * 1000)
    flat.people.push({ ...who, residentId, userId })
    if (userId) {
      const membershipId = soc.newId('mem')
      const seenAt = onApp ? clock.ago(d.int(2, 4000)) : null
      rows.users.push({ id: userId, phone: who.phone!, name: who.name, createdAt, lastSeenAt: seenAt })
      rows.memberships.push({ id: membershipId, userId, orgId: ORG_ID, societyId: soc.id, role: 'resident', title, createdAt })
      if (seenAt) signedIn(soc, userId, membershipId, seenAt)
    }
    rows.residents.push({
      id: residentId, societyId: soc.id, unitId: flat.id, userId, name: who.name, phone: who.phone, relation: who.relation, primary: i === 0, child: who.child, senior: who.senior, inDirectory: d.chance(0.85), livesHere: who.livesHere,
      movedInOn: who.livesHere ? movedInOn : null, createdAt,
    })
  }
}

/** A phone that is signed in. The id is the fingerprint of a token nobody has, so it opens nothing. */
function signedIn(soc: Soc, userId: string, membershipId: string, seenAt: Date): void {
  const { d, clock } = soc
  const createdAt = later(seenAt, -d.int(1, 40) * 1440)
  soc.rows.sessions.push({ id: `${userId}-${d.digits(14)}`, userId, membershipId, userAgent: 'Mozilla/5.0 (Linux; Android 15; Mobile)', createdAt, lastSeenAt: seenAt, expiresAt: new Date(Math.max(createdAt.getTime(), clock.now.getTime() - 50 * 86_400_000) + 90 * 86_400_000) })
}

const adult = (name: string, relation: Person['relation'], phone: string | null, more: Partial<Newcomer> = {}): Newcomer => ({ name, relation, phone, child: false, senior: false, livesHere: true, ...more })

/** Everyone behind one door. In the main society nearly every grown-up has the app; elsewhere there is less to tell. */
function household(soc: Soc, relation: 'owner' | 'tenant'): Newcomer[] {
  const { d, names, phones, p } = soc
  const main = p.code === 'GUL'
  const c: CommunityId = names.community()
  const surname = names.surname(c)
  const usesApp = (share: number) => d.chance(main ? share : share * 0.7)
  if (p.kind === 'senior') {
    const alone = d.chance(0.44)
    const first = adult(names.full(c, alone && d.chance(0.64) ? 'elderWomen' : 'elderMen', surname), relation, phones.next(), { senior: alone || d.chance(0.3), onApp: usesApp(0.95) })
    return alone ? [first] : [first, adult(names.full(c, 'elderWomen', surname), 'family', d.chance(0.5) ? phones.next() : null, { onApp: usesApp(0.5) })]
  }
  if (relation === 'tenant' && d.chance(0.24)) {
    // Friends sharing a flat: each one is a tenant.
    const women = d.chance(0.5)
    return Array.from({ length: d.int(2, 3) }, (_, i) => {
      const own = i ? names.community() : c
      return adult(names.full(own, women ? 'women' : 'men', i ? names.surname(own) : surname), 'tenant', i < 2 || main ? phones.next() : null, { onApp: usesApp(0.8) })
    })
  }
  const lead = d.chance(0.72) ? ('men' as const) : ('women' as const)
  const people = [adult(names.full(c, lead, surname), relation, phones.next(), { onApp: usesApp(0.9) })]
  if (d.chance(0.92)) people.push(adult(names.full(c, lead === 'men' ? 'women' : 'men', surname), 'family', d.chance(main ? 0.85 : 0.35) ? phones.next() : null, { onApp: usesApp(0.75) }))
  for (let kids = d.draw([[0, 34], [1, 38], [2, 28]]); kids > 0; kids--) people.push(adult(names.full(c, d.chance(0.5) ? 'boys' : 'girls', surname), 'family', null, { child: true }))
  if (d.chance(main ? 0.24 : 0.12)) people.push(adult(names.full(c, d.chance(0.6) ? 'elderWomen' : 'elderMen', surname), 'family', main && d.chance(0.5) ? phones.next() : null, { senior: true }))
  return people
}

/** An owner who lives somewhere else. They keep the bills; the gate belongs to the tenant. */
function absentOwner(soc: Soc): Newcomer {
  const c = soc.names.community()
  return adult(soc.names.full(c, soc.d.chance(0.7) ? 'men' : 'women', soc.names.surname(c)), 'owner', soc.phones.next(), { livesHere: false, onApp: soc.d.chance(0.5) })
}

const MEERA_HOME = 'B-904'

/** Fills the flats. `kept` are flats the story needs somebody in. */
function moveIn(soc: Soc, kept: readonly string[]) {
  const { p, d, clock, rows, phones } = soc
  const free = d.shuffle(soc.flats.filter((u) => !kept.includes(u.label)))
  const empty = new Set(free.slice(0, soc.flats.length - Math.round(soc.flats.length * p.occupied)).map((u) => u.id))
  const homes = soc.flats.filter((u) => !empty.has(u.id))
  const let_ = new Set(d.shuffle(homes.filter((u) => !kept.includes(u.label))).slice(0, Math.round(homes.length * p.rented)).map((u) => u.id))
  const unitRow = new Map(rows.units.filter((u) => u.societyId === soc.id).map((u) => [u.id, u]))
  for (const flat of soc.flats) {
    const row = unitRow.get(flat.id)!
    if (empty.has(flat.id)) {
      // In a new society the builder still holds the empty flats. Elsewhere most have an owner who lives in another city.
      if (p.since && d.chance(0.8)) settle(soc, flat, [absentOwner(soc)], null)
      else row.handedOverOn = null
      continue
    }
    const rented = let_.has(flat.id)
    flat.occupancy = rented ? 'tenant' : 'owner'
    row.occupancy = flat.occupancy
    if (flat.label === MEERA_HOME && p.code === 'GUL') {
      const me = persona('resident')
      settle(soc, flat, [
        adult(me.name, 'owner', me.phone, { userId: 'usr_meera', title: me.title, onApp: true }),
        adult('Dev Krishnan', 'family', '5000000011', { userId: 'usr_dev', onApp: true }),
        adult('Tara Krishnan', 'family', null, { child: true }),
        adult('Lakshmi Raghavan', 'family', '5000000012', { userId: 'usr_lakshmi', senior: true }),
      ], '2021-08-14')
      continue
    }
    const movedInOn = p.since ? (rented ? clock.day(-d.int(40, 900)) : addDays(row.handedOverOn ?? `${p.since}-06-01`, d.int(10, 200))) : clock.day(-d.int(3, 38))
    if (!p.since) row.handedOverOn = addDays(movedInOn, -d.int(2, 9))
    settle(soc, flat, household(soc, rented ? 'tenant' : 'owner'), movedInOn)
    if (rented) settle(soc, flat, [absentOwner(soc)], null)
    // Standing answers for deliveries, and a landline first for people who would rather talk.
    if (d.chance(0.12)) flat.gateRules = { delivery: d.pick(['allow', 'allow', 'gate']), cab: d.pick(['ask', 'allow']) }
    row.gateRules = flat.gateRules
    if (d.chance(p.kind === 'senior' ? 0.2 : 0.04)) Object.assign(row, { homePhone: phones.next(), callFirst: true })
  }
}

// ── Vehicles ─────────────────────────────────────────────────────────
const CARS = [['Hatchback', false], ['Sedan', false], ['Compact SUV', false], ['SUV', false], ['Hatchback', false], ['Electric hatchback', true], ['Electric SUV', true], ['Seven-seater', false]] as const
const COLOURS = ['White', 'Silver', 'Grey', 'Red', 'Blue', 'Black', 'Brown']
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const plate = (soc: Soc) => `${soc.d.pick(soc.p.plates)}${soc.d.pick([...LETTERS])}${soc.d.pick([...LETTERS])}${soc.d.digits(4)}`

export function visitorPlate(soc: Soc): string {
  return plate(soc)
}

function park(soc: Soc) {
  const { d, rows, p } = soc
  let slot = 0
  const add = (flat: Flat, v: Pick<Row<'vehicles'>, 'kind' | 'model' | 'electric'>, colour = d.pick(COLOURS), number = plate(soc)) =>
    rows.vehicles.push({ id: soc.newId('veh'), societyId: soc.id, unitId: flat.id, number, colour, slot: v.kind === 'car' ? `P${flat.tower}-${String(++slot).padStart(3, '0')}` : '', ...v, createdAt: soc.clock.at(-d.int(20, 120), '12:00') })
  for (const flat of soc.livedIn) {
    if (flat.label === MEERA_HOME && p.code === 'GUL') {
      add(flat, { kind: 'car', model: 'Electric hatchback', electric: true }, 'Blue', 'RJ14CK4821')
      add(flat, { kind: 'scooter', model: 'Scooter', electric: false }, 'Red', 'RJ14SN2076')
      continue
    }
    const cars = p.code === 'GUL' ? d.draw([[0, 14], [1, 66], [2, 20]]) : p.kind === 'premium' ? d.int(0, 1) : Number(d.chance(0.4))
    for (let i = 0; i < cars; i++) {
      const [model, electric] = d.pick(CARS)
      add(flat, { kind: 'car', model, electric })
    }
    if (d.chance(p.code === 'GUL' ? 0.55 : 0.12)) add(flat, { kind: d.pick(['scooter', 'bike'] as const), model: '', electric: false })
  }
}

// ── The team ─────────────────────────────────────────────────────────
/** Hindi first for guards and crew where Hindi is spoken. The people a visitor can become start in English. */
const speaksHindi = (soc: Soc, spec: StaffSpec) => (spec.role === 'guard' || spec.role === 'technician') && soc.p.code !== 'CHA' && soc.p.code !== 'KAD' && !PERSONAS.some((p) => p.name === spec.name)

function hire(soc: Soc) {
  const { p, rows, clock, d, phones } = soc
  // Suresh works whichever shift is running, so that a visitor finds him at the gate at any hour. The other two share the rest.
  const turns: Shift[] = ['A', 'B', 'C']
  const gate = turns.indexOf(shiftNow(clock).shift)
  const atGate = ['suresh', 'mohan', 'devendra']
  for (const spec of p.staff) {
    const star = PERSONAS.find((x) => x.name === spec.name)
    const userId = star ? `usr_${spec.key}` : soc.newId('usr')
    const w: Worker = { ...spec, title: star?.title ?? spec.title, userId, membershipId: soc.newId('mem'), phone: star?.phone ?? phones.next(), lang: speaksHindi(soc, spec) ? 'hi' : 'en', shift: atGate.includes(spec.key) ? turns[(gate + atGate.indexOf(spec.key)) % 3]! : (spec.shift ?? 'G') }
    soc.staff.push(w)
    const since = clock.at(-d.int(p.since ? 160 : 24, p.since ? 1500 : 45), '10:15')
    const seenAt = clock.ago(d.int(1, 700))
    rows.users.push({ id: userId, phone: w.phone, name: w.name, lang: w.lang, createdAt: since, lastSeenAt: seenAt })
    rows.memberships.push({ id: w.membershipId, userId, orgId: ORG_ID, societyId: soc.id, role: w.role, title: w.title, skills: w.skills ?? [], shift: w.shift, post: w.post ?? '', createdAt: since })
    signedIn(soc, userId, w.membershipId, seenAt)
  }
}

/** The people who run every society. */
export function headOffice(rows: Rows, clock: Clock, phones: Phones): { userId: string; role: 'hq'; name: string } {
  rows.orgs.push({ id: ORG_ID, name: 'Vriksha Homes', createdAt: clock.at(-1400, '10:00') })
  const arjun = persona('hq')
  const people = [
    { userId: 'usr_arjun', name: arjun.name, phone: arjun.phone, title: arjun.title },
    { userId: 'usr_leena', name: 'Leena Thomas', phone: phones.next(), title: 'Head of operations' },
  ]
  for (const p of people) {
    const createdAt = clock.at(-1390, '10:30')
    rows.users.push({ id: p.userId, phone: p.phone, name: p.name, createdAt, lastSeenAt: clock.ago(95) })
    rows.memberships.push({ id: `mem_${p.userId.slice(4)}`, userId: p.userId, orgId: ORG_ID, societyId: null, role: 'hq', title: p.title, createdAt })
  }
  return { userId: 'usr_arjun', role: 'hq', name: arjun.name }
}

/** Some owners also sit on the committee, where they see the society's money. */
function elect(soc: Soc) {
  const owners = soc.livedIn.filter((u) => u.occupancy === 'owner' && u.label !== MEERA_HOME && u.people[0]!.userId)
  const chosen = new Set(soc.d.some(owners, soc.p.code === 'GUL' ? 5 : 3).map((u) => u.people[0]!.userId))
  for (const m of soc.rows.memberships) if (m.societyId === soc.id && m.role === 'resident' && chosen.has(m.userId)) m.committee = true
}

/** A whole society with everybody in it. `kept` are flats the story needs somebody in. */
export function populate(p: Profile, rows: Rows, clock: Clock, d: Dice, phones: Phones, kept: readonly string[] = []): Soc {
  const names = namePicker(d, p.mix, [...p.staff.map((s) => s.name), ...PERSONAS.map((x) => x.name), 'Dev Krishnan', 'Lakshmi Raghavan'])
  const soc = new Soc(p, rows, clock, d, phones, names)
  build(soc)
  hire(soc)
  moveIn(soc, kept)
  park(soc)
  elect(soc)
  return soc
}

/** Two people who have asked to be linked to a flat, and are waiting for the helpdesk. */
export function waitingToJoin(soc: Soc): void {
  const { rows, clock, phones } = soc
  const [empty, shared] = [soc.flats.find((u) => u.occupancy === 'vacant' && u.people.length)!, soc.flat('A-602')]
  // The second one is a relative of the people who live there.
  const surname = shared.people[0]!.name.split(' ').at(-1)
  for (const [flat, name, relation, askedAt] of [[empty, 'Nikhil Bhosale', 'tenant', clock.awake(1530)], [shared, `Zoya ${surname}`, 'family', clock.awake(290)]] as const) {
    const [userId, phone] = [soc.newId('usr'), phones.next()]
    rows.users.push({ id: userId, phone, name, createdAt: later(askedAt, -4), lastSeenAt: askedAt })
    rows.memberships.push({ id: soc.newId('mem'), userId, orgId: ORG_ID, societyId: soc.id, role: 'resident', createdAt: askedAt })
    rows.residents.push({ id: soc.newId('res'), societyId: soc.id, unitId: flat.id, userId, name, phone, relation, status: 'pending', createdAt: askedAt })
  }
}
