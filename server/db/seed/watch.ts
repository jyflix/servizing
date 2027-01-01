import type { LogKind } from '@shared/security'
import type { Gate } from './gate'
import type { Actor } from './complaints'
import type { Soc, Worker } from './people'
import type { Row } from './save'
import { shiftNow, type Rota } from './shifts'
import { later } from './tools'

// ── Rounds ───────────────────────────────────────────────────────────
const FOUND = ['A light is out near the lift', 'A tap was left running', 'The door was open. Locked it.', 'A bag was lying here. Handed it to the office.']
const WHY = ['It was raining hard', 'Called back to the gate', 'The room was locked']

/** The spots on the round, and the rounds walked. The stickers have short codes, so that they can be typed when there is nothing to scan. */
export function patrol(soc: Soc, rota: Rota): void {
  const { rows, clock, d, p } = soc
  const main = p.code === 'GUL'
  const spots = ['Main gate', ...(main ? ['Service gate'] : []), ...p.towers.map((t) => `Tower ${t.name} lobby`), 'Basement parking', 'Pump room', 'Generator room', 'Clubhouse', ...(main ? ["Children's play area"] : [])]
  const points = spots.map((name, sort) => ({ id: `chk_${p.code.toLowerCase()}_${sort + 1}`, societyId: soc.id, name, code: `CP-${p.code}-${String(sort + 1).padStart(2, '0')}`, sort }))
  rows.checkpoints.push(...points)

  const times = main ? ['00:20', '03:30', '11:15', '17:00', '21:30'] : ['01:10', '16:20']
  let n = 0
  for (let day = main ? -12 : -1; day <= 0; day++)
    for (const time of times) {
      const startedAt = later(clock.at(day, time), d.int(0, 6))
      const each = d.between(2.2, 3.4)
      const endedAt = later(startedAt, each * (points.length + 1))
      if (endedAt > clock.now) continue
      const walker = walkerAt(soc, rota, startedAt)
      const missed = ++n % 14 === 9 ? d.some(points.slice(2), d.int(1, 2)) : []
      const id = soc.newId('ptl')
      const names = missed.map((x) => x.name)
      const reason = missed.length ? d.pick(WHY) : ''
      rows.patrols.push({ id, societyId: soc.id, guardId: walker.userId, total: points.length, status: missed.length ? 'incomplete' : 'done', missed: names, reason, startedAt, endedAt })
      if (missed.length) soc.audit(endedAt, walker, 'patrol.incomplete', 'patrol', id, `${walker.name} ended a round without checking ${names.join(', ')}: ${reason}`)
      for (const [i, point] of points.filter((x) => !missed.includes(x)).entries()) {
        const problem = d.chance(0.02)
        rows.patrolScans.push({ id: soc.newId('scn'), patrolId: id, checkpointId: point.id, ok: !problem, note: problem ? d.pick(FOUND) : '', at: later(startedAt, each * (i + 0.7)) })
      }
    }
}
/** The guard who looks after the towers walks the round. The gate is never left alone. */
function walkerAt(soc: Soc, rota: Rota, at: Date): Worker {
  const { clock } = soc
  const time = clock.timeOf(at)
  const [shift, day] = time < 360 ? ['C', clock.offset(at) - 1] : time < 840 ? ['A', clock.offset(at)] : time < 1320 ? ['B', clock.offset(at)] : ['C', clock.offset(at)]
  return soc.staff.find((w) => w.post === 'Tower lobbies' && w.shift === shift && rota.came(w, day as number)) ?? rota.guardAt(at)
}

// ── The log book ─────────────────────────────────────────────────────
const HANDOVERS = [
  'All quiet. One parcel for D-301 is marked fragile, so please do not stack anything on it.', 'The barrier sticks if it is lifted twice quickly. Wait two seconds.', 'Two tankers came. A third one is expected in the evening.', 'The boy on the red cycle is from A-602. He may go out till 7 pm.',
  'Painters are working in C-1002 until Saturday. They leave by 6 pm.', 'The intercom to Tower D was not working. It is fine again.', 'A white car without a sticker stood in visitor parking all day. It has left now.',
]
const UNREAD = 'The hall key is with Alwyn from the helpdesk. A registered letter for C-302 is in the drawer: give it only to the family, against a signature. The barrier sticks if it is lifted twice quickly.'

export function keepLog(soc: Soc, rota: Rota): void {
  const { rows, clock, d } = soc
  const add = (at: Date, kind: LogKind, note: string, detail: Record<string, string> | null = null, by = rota.guardAt(at), more: Partial<Row<'logEntries'>> = {}) =>
    rows.logEntries.push({ id: soc.newId('log'), societyId: soc.id, kind, post: 'Main gate', note, detail, byUserId: by.userId, createdAt: at, ...more })
  // Every guard leaves a word for the next one. The last word before Suresh came on is still to be read.
  const turn = shiftNow(clock)
  const suresh = rota.span(turn.shift, turn.day).from
  for (let day = -4; day <= 0; day++)
    for (const time of ['06:00', '14:00', '22:00']) {
      const change = clock.at(day, time)
      if (change > suresh) continue
      const isLast = change.getTime() === suresh.getTime()
      const [from, to] = [rota.guardAt(later(change, -5)), rota.guardAt(later(change, 5))]
      add(later(change, -4), 'handover', isLast ? UNREAD : d.pick(HANDOVERS), null, from, isLast || from === to ? {} : { ackBy: to.userId, ackAt: later(change, d.int(2, 14)) })
    }
  const past = (day: number, time: string) => clock.at(day, time)
  add(past(-1, '18:20'), 'key_out', '', { key: 'Party hall', person: 'Alwyn Pinto' })
  add(past(-3, '10:05'), 'key_out', '', { key: 'Pump room', person: 'Santosh Rawat' })
  add(past(-3, '10:50'), 'key_in', '', { key: 'Pump room', person: 'Santosh Rawat' })
  for (const [day, time, litres] of [[-1, '11:40', '12000'], [-1, '16:05', '12000'], [-4, '12:15', '10000']] as const) add(past(day, time), 'tanker', '', { litres, vehicle: 'RJ14GB4410' })
  add(past(-2, '10:25'), 'material_in', 'For the kitchen work in C-1002', { item: '12 boxes of tiles, 6 bags of cement', vehicle: 'RJ14GC2087' })
  add(past(-2, '15:35'), 'material_out', 'Gate pass from the office seen', { item: 'Old sofa set', vehicle: 'RJ45GA0931' })
  add(past(-4, '19:10'), 'note', 'A dog bit a delivery rider near Tower B. First aid given, and he went home on his own.')
}

// ── Permits ──────────────────────────────────────────────────────────
export function permitWork(soc: Soc, gate: Gate): void {
  const { rows, clock, d } = soc
  const desk = soc.worker('pooja')
  const owners = soc.livedIn.filter((u) => u.occupancy === 'owner' && u.label !== 'B-904')
  const [kitchen, drill, sofa] = d.some(owners, 3)
  const leaving = soc.flats.find((u) => u.occupancy === 'tenant')!
  const arriving = soc.flats.find((u) => u.occupancy === 'vacant' && u.people[0]?.userId)!
  type Permit = Row<'permits'>
  const add = (flat: typeof kitchen, askedOn: number, p: Pick<Permit, 'kind' | 'fromDay' | 'toDay' | 'status'> & Partial<Permit>) => {
    const askedAt = clock.at(askedOn, '19:40')
    const isOpen = p.status === 'asked'
    const by = flat!.people.find((x) => x.userId)!.userId!
    rows.permits.push({ id: soc.newId('prm'), societyId: soc.id, unitId: flat!.id, code: gate.code(), askedBy: by, decidedBy: isOpen ? null : desk.userId, decidedAt: isOpen ? null : clock.at(askedOn + 1, '10:20'), createdAt: askedAt, ...p })
  }
  add(kitchen, -9, { kind: 'renovation', fromDay: clock.day(-6), toDay: clock.day(9), status: 'approved', detail: 'New kitchen: tiles, platform and cabinets', contractor: 'Rachna Interiors', contractorPhone: soc.phones.next(), workers: 4, decisionNote: 'Work from 10 am to 5 pm. No drilling on Sunday.' })
  add(arriving, -1, { kind: 'move_in', fromDay: clock.day(3), toDay: clock.day(3), status: 'asked', detail: 'My tenants are moving in. One truck.', contractor: 'Sathi Packers', vehicleNo: 'RJ14GD5512', workers: 5 })
  add(leaving, -4, { kind: 'move_out', fromDay: clock.day(6), toDay: clock.day(6), status: 'approved', detail: 'One small truck and two trips by car', contractor: 'Sathi Packers', workers: 3 })
  add(sofa, -3, { kind: 'goods_out', fromDay: clock.day(-2), toDay: clock.day(-2), status: 'done', detail: 'Old sofa set', vehicleNo: 'RJ45GA0931' })
  add(drill, -16, { kind: 'renovation', fromDay: clock.day(-13), toDay: clock.day(-9), status: 'rejected', detail: 'Changing the bathroom floor', contractor: 'Own mason', workers: 2, decisionNote: 'Two flats in this tower are being renovated already. Please choose a week after they finish.' })
}

// ── Incidents ────────────────────────────────────────────────────────
export function noteIncidents(soc: Soc, rota: Rota): void {
  const { rows, clock } = soc
  const anil = soc.worker('anil')
  const add = (day: number, time: string, i: Pick<Row<'incidents'>, 'kind' | 'severity' | 'title' | 'detail' | 'place'>, resolution = '') => {
    const at = clock.at(day, time)
    const closedAt = resolution ? later(at, 1320) : null
    const id = soc.newId('inc')
    rows.incidents.push({ id, societyId: soc.id, ...i, reportedBy: rota.guardAt(at).userId, status: resolution ? 'closed' : 'open', resolution, closedBy: closedAt && anil.userId, closedAt, createdAt: at })
    if (closedAt) soc.audit(closedAt, anil, 'incident.close', 'incident', id, `${anil.name} closed the incident "${i.title}": ${resolution}`)
  }
  add(-1, '19:25', { kind: 'parking', severity: 'low', title: 'Two cars scraped at the basement ramp', detail: 'Both owners were there. Photos are with the office. Each says the other was on the wrong side.', place: 'Basement ramp' })
  add(-11, '22:50', { kind: 'dispute', severity: 'medium', title: 'Argument over loud music', detail: 'Two families in Tower B. It ended when the music was turned down.', place: 'Tower B, seventh floor' }, 'Spoke to both families. They have agreed on 10 pm.')
  add(-20, '16:10', { kind: 'damage', severity: 'low', title: 'Delivery van hit the flower bed', detail: 'The kerb has cracked. The driver gave his number.', place: 'Main gate' }, 'The courier company paid for the kerb.')
  add(-34, '02:15', { kind: 'trespass', severity: 'high', title: 'Somebody climbed the back wall', detail: 'He ran when the torch fell on him. Nothing is missing.', place: 'Behind Tower D' }, 'Two lights and a camera are up on that side now. Police have been told.')
}

// ── SOS ──────────────────────────────────────────────────────────────
interface Alert {
  day: number
  time: string
  kind: Row<'sosAlerts'>['kind']
  drill?: boolean
  /** Seconds until somebody said "I am going", and minutes until it was over. */
  ack: number
  over: number
  outcome: string
  falseAlarm?: boolean
}
const ALERTS: Record<string, Alert[]> = {
  GUL: [
    { day: -5, time: '20:12', kind: 'other', ack: 31, over: 3, outcome: 'A child was playing with the phone.', falseAlarm: true },
    { day: -12, time: '21:14', kind: 'medical', ack: 24, over: 26, outcome: 'Chest pain. Taken to hospital in the society car. He is home and well.' },
    { day: -27, time: '11:00', kind: 'fire', drill: true, ack: 19, over: 11, outcome: 'Practice. Everyone was at the assembly point in nine minutes.' },
  ],
  NEE: [{ day: -3, time: '05:40', kind: 'medical', ack: 14, over: 32, outcome: 'Dizziness. The nurse checked her sugar and stayed with her.' }, { day: -18, time: '23:05', kind: 'medical', ack: 17, over: 41, outcome: 'A fall in the bathroom. No fracture. Grab bar fitted the next day.' }],
  CHA: [{ day: -9, time: '13:25', kind: 'medical', ack: 22, over: 28, outcome: 'Low blood pressure. Doctor on call came in ten minutes.' }],
  PAL: [{ day: -6, time: '00:35', kind: 'security', ack: 141, over: 34, outcome: 'A stranger was knocking on doors. He had come to the wrong tower.' }],
  JAC: [{ day: -14, time: '19:48', kind: 'lift', ack: 27, over: 14, outcome: 'Stuck between two floors for eleven minutes. Everyone is out and well.' }],
}
export function pastAlerts(soc: Soc, rota: Rota): void {
  const { rows, clock, d } = soc
  for (const a of ALERTS[soc.p.code] ?? []) {
    const at = clock.at(a.day, a.time)
    const guard = rota.guardAt(at)
    const flat = d.pick(soc.livedIn.filter((u) => u.label !== 'B-904'))
    const who: Actor & { name: string } = a.drill ? soc.office('admin') : { ...soc.member(flat), role: 'resident' }
    const ackAt = later(at, a.ack / 60)
    rows.sosAlerts.push({ id: soc.newId('sos'), societyId: soc.id, unitId: a.drill ? null : flat.id, place: a.drill ? 'Office' : flat.label, userId: who.userId, kind: a.kind, drill: a.drill ?? false, status: a.falseAlarm ? 'false_alarm' : 'resolved', ackBy: guard.userId, ackAt, endedBy: guard.userId, endedAt: later(at, a.over), outcome: a.outcome, createdAt: at })
  }
}

// ── "I am fine today" ────────────────────────────────────────────────
/** Morning check-ins where people live alone. A few always need a call, and today some may still be asleep. */
export function checkIn(soc: Soc): void {
  const { rows, clock, d } = soc
  if (!soc.settings.features.wellbeing) return
  const desk = soc.office('helpdesk')
  const seniors = soc.livedIn.flatMap((u) => u.people.filter((x) => x.senior && x.livesHere))
  for (const [i, person] of seniors.entries()) {
    for (let day = -6; day <= 0; day++) {
      const tapped = person.userId !== null && !d.chance(0.07) && !(day === 0 && i % 17 === 5)
      const at = clock.at(day, tapped ? d.int(372, 618) : d.int(641, 705))
      if (at > clock.now) continue
      rows.wellbeingChecks.push({ id: soc.newId('wel'), societyId: soc.id, residentId: person.residentId, day: clock.day(day), via: tapped ? 'app' : d.pick(['call', 'call', 'visit'] as const), byUserId: tapped ? person.userId : desk.userId, note: tapped ? '' : d.pick(['Was in the bath.', 'Out for a walk.', 'Phone was charging in the other room.', '']), at })
    }
  }
}
