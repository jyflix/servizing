import { CAB_COMPANIES, DELIVERY_COMPANIES } from '@shared/catalog'
import type { VisitKind } from '@shared/visits'
import { namePicker, type NamePicker } from './names'
import { visitorPlate, type Flat, type Soc, type Worker } from './people'
import type { Row } from './save'
import type { Rota } from './shifts'
import { earliest, later, nth } from './tools'

type Visit = Row<'visits'>
const SECOND = 1 / 60

/** How busy each hour of the day is, from midnight on. */
const BUSY: Record<VisitKind, number[]> = {
  delivery: [1, 0, 0, 0, 0, 0, 1, 5, 7, 6, 7, 9, 11, 11, 7, 6, 7, 9, 11, 14, 14, 11, 6, 2],
  cab: [2, 1, 1, 1, 2, 4, 5, 6, 8, 7, 5, 4, 4, 4, 4, 4, 5, 7, 8, 8, 6, 5, 4, 3],
  guest: [0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 5, 6, 6, 4, 3, 4, 6, 9, 11, 12, 9, 4, 1, 0],
  service: [0, 0, 0, 0, 0, 0, 0, 1, 4, 9, 11, 10, 8, 5, 7, 9, 8, 6, 2, 0, 0, 0, 0, 0],
  child_exit: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 5, 9, 7, 2, 0, 0, 0, 0],
}
const HOURS_OF = Object.fromEntries(Object.entries(BUSY).map(([kind, list]) => [kind, list.map((weight, hour) => [hour, weight] as const)])) as unknown as Record<VisitKind, (readonly [number, number])[]>
const STAY: Record<VisitKind, [number, number]> = { delivery: [3, 13], cab: [3, 14], guest: [45, 210], service: [25, 105], child_exit: [35, 110] }
const RIDERS = 'Rahul Vikas Aakash Irfan Deepu Sunny Monu Golu Sameer Lokesh Pintu Naveen Ravi Sonu Ajay Salman'.split(' ')
const REPAIRS = [['Urban Company', 'AC service'], ['Gas agency', 'Cylinder'], ['Internet', 'Router change'], ['RO service', 'Filter change'], ['AC service', 'Yearly service'], ['Urban Company', 'Sofa cleaning']] as const
/** The reasons the guard's screen offers. */
/** Why a guard let somebody in although nobody answered. */
const REASONS: Record<VisitKind, string[]> = {
  guest: ['Known relative, comes every week', 'Resident is with the visitor', 'Resident spoke on the intercom'],
  delivery: ['Medicines for an old couple', 'Resident spoke on the intercom', 'Resident met him in the lobby'],
  cab: ['Resident is waiting at the tower', 'Resident called from the lobby'],
  service: ['Gas smell reported from the flat', 'Resident spoke on the intercom', 'Came yesterday too, work not finished'],
  child_exit: ['Mother was standing at the gate'],
}
/** What they write where nobody checks. */
const POOR_REASONS = ['Comes every day', 'Nobody picked up', 'He was in a hurry', 'Long line at the gate', 'Known face']
const [deliveries, cabs] = [DELIVERY_COMPANIES.filter((c) => c !== 'Other'), CAB_COMPANIES.filter((c) => c !== 'Other')]

type Outcome = 'yes' | 'no' | 'at gate' | 'by phone' | 'override' | 'no answer'
interface Arrival {
  at: Date
  flat: Flat
  kind: VisitKind
  name: string
  company?: string
  note?: string
  people?: number
  vehicleNo?: string
  outcome: Outcome
  /** Who answered, when the story cares. */
  by?: string
  /** Minutes inside. Null while they still are. */
  stay: number | null
  phone?: string
  photoId?: string
}

/** Meera's guest this evening. Easy to remember, for whoever plays the guard. */
const PRIYA_CODE = '482913'

export class Gate {
  private readonly codes = new Set([PRIYA_CODE])
  private readonly visitors: NamePicker

  constructor(
    private readonly soc: Soc,
    private readonly rota: Rota,
  ) {
    this.visitors = namePicker(soc.d, soc.p.mix)
  }

  /** Six digits nobody else in the society has. */
  code(): string {
    for (;;) {
      const code = this.soc.d.digits(6)
      if (this.codes.has(code)) continue
      this.codes.add(code)
      return code
    }
  }

  /** One arrival with everything that followed. */
  arrive(a: Arrival): Visit {
    const { soc } = this
    const { d, rows } = soc
    const guard = this.rota.guardAt(a.at)
    const visit: Visit = {
      id: soc.newId('vis'), societyId: soc.id, unitId: a.flat.id, kind: a.kind, name: a.name, phone: a.phone ?? (d.chance(0.3) ? soc.phones.next() : null), company: a.company ?? '', vehicleNo: a.vehicleNo ?? '', people: a.people ?? 1, photoId: a.photoId ?? null, gate: 'Main gate', note: a.note ?? '',
      status: 'inside', guardId: guard.userId, askedAt: a.at, createdAt: a.at, ringUntil: null, rings: 1, passId: null, dropAt: null, seenAt: null, seenBy: null, decidedBy: null, decidedAt: null, decidedVia: null, overrideReason: '', enteredAt: null, leftAt: null, leftVia: null,
    }
    this.answer(visit, a, guard)
    rows.visits.push(visit)
    return visit
  }

  private answer(v: Visit, a: Arrival, guard: Worker) {
    const { soc } = this
    const { d } = soc
    const standing = a.kind === 'delivery' ? a.flat.gateRules?.delivery : a.kind === 'cab' ? a.flat.gateRules?.cab : 'ask'
    if (standing === 'allow' || standing === 'gate') {
      Object.assign(v, { rings: 0, decidedAt: a.at, decidedVia: 'pass' })
      return standing === 'gate' ? this.keep(v) : this.enter(v, a, later(a.at, 20 * SECOND))
    }
    const who = a.by ?? soc.member(a.flat).userId
    // Most people answer within a quarter of a minute.
    const wait = (6 + 34 * d.next() ** 2.2) * SECOND
    if (a.outcome === 'yes' || a.outcome === 'no' || a.outcome === 'at gate') Object.assign(v, { seenAt: later(a.at, d.between(2, 5) * SECOND), seenBy: who, decidedAt: later(a.at, wait), decidedBy: who, decidedVia: 'app' })
    switch (a.outcome) {
      case 'no':
        return Object.assign(v, { status: 'denied' })
      case 'at gate':
        return this.keep(v)
      case 'no answer':
        return Object.assign(v, { status: 'no_reply', ringUntil: later(a.at, 1), rings: 2 })
      case 'by phone':
        Object.assign(v, { decidedAt: later(a.at, d.between(1.2, 2.6)), decidedVia: 'call' })
        soc.audit(v.decidedAt!, guard, 'gate.call', 'visit', v.id, `${guard.name} phoned ${a.flat.label} about ${a.name}: allowed`)
        break
      case 'override':
        Object.assign(v, { decidedAt: later(a.at, d.between(1.4, 3.5)), decidedBy: guard.userId, decidedVia: 'override', overrideReason: d.pick(soc.p.code === 'PAL' ? POOR_REASONS : REASONS[a.kind]), rings: 2 })
        soc.audit(v.decidedAt!, guard, 'gate.override', 'visit', v.id, `${guard.name} let ${a.name} ${a.kind === 'child_exit' ? 'out of' : 'in to'} ${a.flat.label} without an answer: ${v.overrideReason}`)
        break
    }
    this.enter(v, a, later(v.decidedAt!, d.between(8, 45) * SECOND))
  }
  /** Left with the guard, who writes the parcel down. The rider is gone with that. */
  private keep(v: Visit) {
    Object.assign(v, { status: 'leave_at_gate', dropAt: 'gate', leftAt: later(v.decidedAt!, 2), leftVia: 'guard' })
  }
  private enter(v: Visit, a: Arrival, at: Date) {
    Object.assign(v, { enteredAt: at, status: a.stay === null ? 'inside' : 'left', ...(a.stay === null ? {} : { leftAt: later(at, a.stay), leftVia: 'guard' }) })
  }

  /** Somebody with a pass walks straight in. */
  private withPass(a: Arrival) {
    const { soc } = this
    const { d, rows } = soc
    const host = a.by ?? soc.member(a.flat).userId
    const id = soc.newId('pas')
    rows.passes.push({
      id, societyId: soc.id, unitId: a.flat.id, createdBy: host, kind: a.kind === 'child_exit' ? 'guest' : a.kind, name: a.name, company: a.company ?? '', vehicleNo: a.vehicleNo ?? '', code: this.code(), validFrom: later(a.at, -d.int(5, 70)), validTo: later(a.at, d.int(100, 300)), uses: 1, status: 'used', createdAt: later(a.at, -d.int(90, 1300)),
    })
    const v = this.arrive({ ...a, flat: { ...a.flat, gateRules: null }, by: host, outcome: 'yes' })
    Object.assign(v, { passId: id, rings: 0, askedAt: null, seenAt: null, seenBy: null, decidedAt: a.at, decidedVia: 'pass', enteredAt: a.at, leftAt: a.stay === null ? null : later(a.at, a.stay), dropAt: 'door' })
  }

  /** A stranger at the gate, of the kind that comes at that hour. */
  private stranger(kind: VisitKind, flat: Flat): Pick<Arrival, 'name' | 'company' | 'note' | 'people' | 'vehicleNo'> | null {
    const { d } = this.soc
    switch (kind) {
      case 'delivery':
        return { name: d.pick(RIDERS), company: d.pick(deliveries) }
      case 'cab':
        return { name: d.pick(RIDERS), company: d.pick(cabs), vehicleNo: visitorPlate(this.soc) }
      case 'service': {
        const [company, note] = d.pick(REPAIRS)
        return { name: d.pick(RIDERS), company, note }
      }
      case 'child_exit': {
        const child = flat.people.find((p) => p.child)
        return child ? { name: child.name.split(' ')[0]! } : null
      }
      case 'guest': {
        const c = this.visitors.community()
        return { name: this.visitors.full(c, d.chance(0.5) ? 'men' : 'women', this.visitors.surname(c)), people: d.draw([[1, 50], [2, 30], [3, 12], [4, 8]]), vehicleNo: d.chance(0.45) ? visitorPlate(this.soc) : '' }
      }
    }
  }

  /**
   * Weeks of ordinary traffic, long enough to hold one month against the last in the main society. Whoever came has also left
   * again: the people inside now belong to the story.
   */
  traffic(): void {
    const { soc } = this
    const { d, clock, p } = soc
    const { visitsADay, answered, overridden } = p.gate
    const homes = p.code === 'GUL' ? soc.livedIn.filter((u) => u.label !== 'B-904') : soc.livedIn
    // Refusals and rings without an answer stay on the guard's screen for six hours, so the last six had none.
    const quiet = clock.ago(6 * 60 + 5)
    let [rung, silent] = [0, 0]
    for (let day = p.code === 'GUL' ? -61 : -29; day <= 0; day++)
      for (let i = Math.round(visitsADay * d.between(0.88, 1.12)); i > 0; i--) {
        const kind = d.draw([['delivery', 50], ['guest', 18], ['cab', 15], ['service', 12], ['child_exit', p.kind === 'senior' ? 0 : 5]] as const)
        const at = clock.at(day, d.draw(HOURS_OF[kind]) * 60 + d.next() * 60)
        const stay = d.int(...STAY[kind])
        if (later(at, stay + 4) > clock.now) continue
        const flat = d.pick(homes)
        if (at > quiet && flat.gateRules?.delivery === 'gate') continue
        const who = this.stranger(kind, flat)
        if (!who) continue
        const arrival = { at, flat, kind, stay, ...who }
        if (d.chance({ guest: 0.24, cab: 0.1, service: 0.16, delivery: 0.04, child_exit: 0 }[kind])) {
          this.withPass({ ...arrival, outcome: 'yes' })
          continue
        }
        const asks = !flat.gateRules || (kind !== 'delivery' && kind !== 'cab') || flat.gateRules[kind] === 'ask'
        const isSilent = asks && at <= quiet && !nth(rung++, answered)
        const outcome: Outcome = isSilent ? (nth(silent++, overridden / (1 - answered)) ? 'override' : 'no answer') : at > quiet ? 'yes' : d.draw([['yes', 88], ['by phone', 6], ['no', 3], ['at gate', kind === 'delivery' ? 5 : 0]] as const)
        this.arrive({ ...arrival, outcome })
      }
  }

  /** Two or three visitors who are inside right now, for the smaller stories. */
  insideNow(): void {
    const { soc } = this
    const { d, clock } = soc
    const night = clock.minute < 450 || clock.minute > 1350
    const kinds: [VisitKind, number][] = night ? [['guest', d.int(190, 320)]] : [['guest', d.int(30, 100)], ['service', d.int(15, 70)], ['delivery', d.int(2, 9)]]
    for (const [kind, mins] of kinds) {
      const flat = d.pick(soc.livedIn.filter((u) => !u.gateRules))
      const who = this.stranger(kind, flat)!
      this.arrive({ at: clock.ago(mins), flat, kind, ...who, outcome: 'yes', stay: null })
    }
  }

  /** Parcels: some waiting, most collected. */
  parcels(held: [flat: Flat, courier: string, at: Date, pieces: number, note?: string][], collected: number): void {
    const { soc, rota } = this
    const { d, clock, rows } = soc
    const keep = (flat: Flat, courier: string, at: Date, pieces: number, note = ''): Row<'parcels'> => ({ id: soc.newId('par'), societyId: soc.id, unitId: flat.id, courier, pieces, note, code: d.digits(4), status: 'held', receivedBy: rota.guardAt(at).userId, receivedAt: at, collectedAt: null, collectedBy: '' })
    for (const p of held) rows.parcels.push(keep(...p))
    for (let i = 0; i < collected; i++) {
      const at = clock.at(-d.int(1, 10), d.int(600, 1230))
      const flat = i < 3 && soc.p.code === 'GUL' ? soc.flat('B-904') : d.pick(soc.livedIn)
      // The same evening or the next morning, while people are up.
      const collectedAt = earliest(clock.atWork(later(at, d.int(20, 640)), '07:10', '22:40'), clock.awake(3))
      rows.parcels.push({ ...keep(flat, d.pick(deliveries), at, d.draw([[1, 8], [2, 2]])), status: 'collected', collectedAt, collectedBy: soc.member(flat).name })
    }
  }
}

// ── Gulmohar Greens ──────────────────────────────────────────────────
type Entry = [day: number, time: string, kind: VisitKind, name: string, company: string, outcome: Outcome, by: 'meera' | 'dev', stay: number, note?: string]
/** A week at Meera's door. What has not happened yet today is left out. */
const AT_B904: Entry[] = [
  [0, '08:12', 'delivery', 'Sunny', 'Blinkit', 'yes', 'dev', 5], [0, '10:05', 'service', 'Javed', 'Urban Company', 'yes', 'meera', 64, 'Sofa cleaning'], [0, '13:20', 'delivery', 'Aakash', 'Zomato', 'yes', 'meera', 6], [0, '16:40', 'child_exit', 'Tara', '', 'yes', 'meera', 72], [0, '19:05', 'delivery', 'Pintu', 'Swiggy', 'yes', 'dev', 5],
  [-1, '09:40', 'delivery', 'Vikas', 'Amazon', 'at gate', 'meera', 0], [-1, '17:05', 'child_exit', 'Tara', '', 'yes', 'meera', 66], [-1, '18:40', 'guest', 'Ananya Kulkarni', '', 'yes', 'meera', 130], [-1, '20:15', 'delivery', 'Deepu', 'Swiggy', 'yes', 'dev', 6],
  [-2, '11:30', 'guest', 'Water filter salesman', '', 'no', 'meera', 0], [-2, '19:30', 'cab', 'Harpal', 'Uber', 'yes', 'dev', 7],
  [-3, '10:20', 'service', 'Raghu', 'Gas agency', 'by phone', 'meera', 15, 'Cylinder'], [-3, '16:45', 'child_exit', 'Tara', '', 'yes', 'dev', 80],
  [-4, '12:10', 'delivery', 'Lokesh', 'Flipkart', 'yes', 'meera', 4], [-4, '19:20', 'guest', 'Nandita and Rohan', '', 'yes', 'meera', 165],
  [-5, '08:05', 'delivery', 'Monu', 'BigBasket', 'yes', 'dev', 8], [-5, '21:05', 'delivery', 'Golu', 'Zepto', 'by phone', 'meera', 4],
  [-6, '13:00', 'delivery', 'Ravi', 'DTDC', 'at gate', 'meera', 0], [-6, '17:30', 'guest', 'Kavya Shenoy', '', 'yes', 'meera', 95],
]

/** Who Suresh has inside right now, who he is expecting and what is on his shelf. */
export function gulmoharGate(soc: Soc, gate: Gate): { parcelCode: string } {
  const { clock, rows } = soc
  const id = { meera: 'usr_meera', dev: 'usr_dev' }
  for (const [day, time, kind, name, company, outcome, by, stay, note] of AT_B904) {
    const at = clock.at(day, time)
    if (later(at, stay + 6) > clock.now) continue
    gate.arrive({ at, flat: soc.flat('B-904'), kind, name, company, outcome, by: id[by], stay, note, people: name.includes(' and ') ? 2 : 1, vehicleNo: kind === 'cab' ? visitorPlate(soc) : '' })
  }

  const asks = soc.livedIn.filter((u) => !u.gateRules && u.label !== 'B-904')
  const flats = soc.d.some(asks, 12)
  const inside = (i: number, kind: VisitKind, name: string, company: string, at: Date, more: Partial<Arrival> = {}) => gate.arrive({ at, flat: flats[i]!, kind, name, company, outcome: 'yes', stay: null, ...more })
  const night = clock.minute < 450 || clock.minute > 1350
  if (night) {
    // At this hour the ones inside came for dinner and stayed, or have just come from the airport.
    inside(0, 'cab', 'Mahaveer', 'Ola', clock.ago(47), { vehicleNo: 'RJ14PB6183', note: 'Waiting for the family to come down' })
    inside(1, 'guest', 'Sunanda Hegde', '', clock.last('20:35', 60), { people: 3, vehicleNo: 'RJ45CS2290' })
    inside(2, 'guest', 'Manjeet Kalra', '', clock.last('21:50', 30), { people: 2 })
    inside(3, 'cab', 'Ravi', 'Uber', clock.ago(6), { vehicleNo: 'RJ14PE7714' })
    inside(4, 'delivery', 'Golu', 'Zepto', clock.ago(4))
  } else {
    inside(0, 'delivery', 'Irfan', 'Amazon', clock.ago(41), { note: 'Six parcels for this tower' })
    inside(1, 'guest', 'Sunanda Hegde', '', clock.ago(95), { people: 3, vehicleNo: 'RJ45CS2290' })
    inside(2, 'service', 'Naseem', 'AC service', clock.ago(58), { note: 'Yearly service' })
    inside(3, 'guest', 'Manjeet Kalra', '', clock.ago(22), { people: 2 })
    inside(4, 'cab', 'Mahaveer', 'Uber', clock.ago(7), { vehicleNo: 'RJ14PB6183' })
    inside(5, 'delivery', 'Golu', 'Zepto', clock.ago(3))
  }

  // ── Expected today ─────────────────────────────────────────────────
  /** An evening that has nearly ended runs on past midnight. */
  const until = (time: string) => (clock.at(0, time) > later(clock.now, 45) ? clock.at(0, time) : clock.at(1, '01:30'))
  const pass = (flat: Flat, by: string, p: Pick<Row<'passes'>, 'kind' | 'name' | 'validFrom' | 'validTo'> & Partial<Row<'passes'>>) =>
    rows.passes.push({ id: soc.newId('pas'), societyId: soc.id, unitId: flat.id, createdBy: by, code: gate.code(), uses: 0, status: 'active', createdAt: clock.awake(200), ...p })
  const host = (flat: Flat) => soc.member(flat).userId
  const b904 = soc.flat('B-904')
  pass(b904, id.meera, { kind: 'guest', name: 'Priya Menon', code: PRIYA_CODE, note: 'Coming for dinner', validFrom: clock.at(0, '18:30'), validTo: until('23:00') })
  pass(flats[6]!, host(flats[6]!), { kind: 'party', name: "Kabir's birthday", validFrom: clock.at(0, '17:00'), validTo: until('22:30'), maxUses: 20, note: 'Clubhouse lawn' })
  pass(flats[7]!, host(flats[7]!), { kind: 'cab', name: 'Ola', company: 'Ola', validFrom: later(clock.now, -10), validTo: later(clock.now, 80) })
  const visit = (['13:00', '18:00'] as const).find((to) => clock.at(0, to) > later(clock.now, 30))
  if (visit) pass(flats[8]!, host(flats[8]!), { kind: 'service', name: 'RO service', company: 'RO service', note: 'Filter change', validFrom: clock.at(0, visit === '13:00' ? '10:00' : '15:00'), validTo: clock.at(0, visit) })
  pass(flats[9]!, host(flats[9]!), { kind: 'guest', name: 'Ammini Kurup', note: 'My mother, visiting for the week', validFrom: clock.at(-2, '09:00'), validTo: clock.at(4, '21:00'), maxUses: 12, uses: 0, createdAt: clock.at(-3, '20:10') })
  // What became of Meera's older ones.
  pass(b904, id.dev, { kind: 'cab', name: 'Airport cab', company: 'Uber', validFrom: clock.at(-5, '04:30'), validTo: clock.at(-5, '06:30'), status: 'cancelled', createdAt: clock.at(-6, '21:15') })
  pass(b904, id.meera, { kind: 'service', name: 'Piano tuner', validFrom: clock.at(-8, '11:00'), validTo: clock.at(-8, '14:00'), createdAt: clock.at(-9, '18:30') })

  gate.parcels(
    [[b904, 'Amazon', clock.awake(130), 2], [soc.flat('A-602'), 'Flipkart', clock.awake(48), 1], [soc.flat('D-301'), 'Blue Dart', clock.at(-1, '16:20'), 1, 'Fragile'], [soc.flat('C-302'), 'India Post', clock.at(-2, '12:10'), 1, 'Registered letter']],
    38,
  )
  return { parcelCode: rows.parcels.find((x) => x.unitId === b904.id && x.status === 'held')!.code }
}
