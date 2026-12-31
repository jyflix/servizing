import { categoryOf, SLA, subOf, WORK_FROM, WORK_TO, type HoldReason } from '@shared/catalog'
import { rupees } from '@shared/money'
import type { Role } from '@shared/roles'
import { addServiceMinutes, deadlines, heldAfterResume } from '@shared/sla'
import { MINUTE } from '@shared/time'
import { ESCALATION, type Priority, type TicketSource } from '@shared/tickets'
import { lateLevel, why } from '../../modules/tickets.jobs'
import type { Flat, Member, Soc, Worker } from './people'
import type { Row } from './save'
import { shiftEnd, shiftStart, type Rota } from './shifts'
import { DAY_MINUTES, earliest, later, latest, nth } from './tools'
import { STORE, TROUBLES, type Spot, type Trouble } from './words'

export interface Actor {
  userId: string
  /** `system` when the app raised it from an upkeep check that this person did. */
  role: Role | 'system'
}
export interface Start {
  at: Date
  category: string
  sub: string
  title?: string
  detail?: string
  flat?: Flat
  /** Where in the shared areas, when it is not about a flat. */
  place?: string
  priority?: Priority
  source?: TicketSource
  by: Actor
  /** Who the crew should call. */
  contact?: Member
  assetId?: string
  slot?: { from: Date; to: Date }
  /** The builder pays, under the five-year defect period. */
  defect?: boolean
}
type Event = Row<'ticketEvents'>
export type Closing = 'owner' | 'desk' | 'office' | 'silence'
type Kind = Event['kind']

/**
 * One complaint as it unfolds. Every step changes the row the way the server does when somebody taps the button, and
 * leaves its line in the story, so what the demo shows is what the app would really have written.
 */
export class Story {
  readonly row: Row<'tickets'> & { createdAt: Date }
  private readonly events: Event[] = []
  /** Raised, or last reopened: the promise is counted from here. */
  private since: Date
  /** Up to when the app has looked whether it runs late. */
  private watched: Date

  constructor(
    private readonly soc: Soc,
    readonly number: number,
    private readonly start_: Start,
  ) {
    const { at, category, sub, flat, contact, slot, by } = start_
    const priority = start_.priority ?? subOf(category, sub)!.priority
    this.since = this.watched = at
    this.row = {
      id: `tkt_${soc.p.code.toLowerCase()}_${number}`, societyId: soc.id, number, unitId: flat?.id ?? null, place: start_.place ?? '', category, sub, title: start_.title ?? subOf(category, sub)!.en, detail: start_.detail ?? '', priority, status: 'new', source: start_.source ?? 'app',
      raisedBy: by.userId, contactName: contact?.name ?? '', contactPhone: contact?.phone ?? '', assetId: start_.assetId ?? null, slotFrom: slot?.from ?? null, slotTo: slot?.to ?? null, defect: start_.defect ?? false, ...this.promise(at, priority, slot?.to), closeCode: soc.d.digits(4), createdAt: at, updatedAt: at,
      assigneeId: null, respondedAt: null, startedAt: null, heldAt: null, resolvedAt: null, closedAt: null, rating: null, heldMs: 0, visits: 0, reopens: 0, escalation: 0,
    }
    this.event('created', at, by)
  }

  private promise(from: Date, priority: Priority, slotTo?: Date): { respondBy: Date; resolveBy: Date } {
    const due = deadlines(from, this.start_.category, priority, this.soc.settings)
    return { respondBy: due.respondBy, resolveBy: slotTo && slotTo > due.resolveBy ? slotTo : due.resolveBy }
  }
  private event(kind: Kind, at: Date, by: Actor | null, more: Partial<Event> = {}): string {
    const id = this.soc.newId('evt')
    this.events.push({ id, ticketId: this.row.id, actorId: by?.userId ?? null, actorRole: by?.role ?? 'system', kind, note: '', data: null, internal: false, createdAt: at, ...more })
    this.row.updatedAt = at
    return id
  }
  private get crew(): Actor {
    return this.soc.staff.find((w) => w.userId === this.row.assigneeId)!
  }
  private backFromHold(at: Date) {
    const { row } = this
    if (row.heldAt) row.heldMs = heldAfterResume({ priority: row.priority!, resolveBy: row.resolveBy, heldMs: row.heldMs!, heldAt: row.heldAt }, at)
    Object.assign(row, { heldAt: null, holdReason: '' })
  }

  /** `by` is left out when the app chose somebody by itself. */
  assign(at: Date, to: Worker, by?: Actor, reason = ''): this {
    this.watch(at)
    this.backFromHold(at)
    Object.assign(this.row, { status: 'assigned', assigneeId: to.userId })
    this.event('assigned', at, by ?? null, { data: { to: to.name, toUserId: to.userId, ...(by ? {} : { auto: true, reason }) } })
    return this
  }
  accept(at: Date): this {
    this.watch(at)
    Object.assign(this.row, { status: 'accepted', respondedAt: this.row.respondedAt ?? at })
    this.event('accepted', at, this.crew)
    return this
  }
  travel(at: Date): this {
    this.watch(at)
    Object.assign(this.row, { status: 'on_the_way', respondedAt: this.row.respondedAt ?? at })
    this.event('on_the_way', at, this.crew)
    return this
  }
  begin(at: Date): this {
    this.watch(at)
    const { row } = this
    Object.assign(row, { status: 'in_progress', respondedAt: row.respondedAt ?? at, startedAt: row.startedAt ?? at, visits: row.visits! + 1 })
    this.event('started', at, this.crew)
    return this
  }
  hold(at: Date, reason: HoldReason, note = '', until?: Date): this {
    this.watch(at)
    Object.assign(this.row, { status: 'on_hold', respondedAt: this.row.respondedAt ?? at, heldAt: at, holdReason: reason })
    this.event('held', at, this.crew, { note, data: { reason, until: until?.toISOString() ?? null } })
    return this
  }
  resume(at: Date): this {
    this.watch(at)
    this.backFromHold(at)
    const { row } = this
    Object.assign(row, { status: 'in_progress', visits: row.visits! + (row.startedAt ? 0 : 1), startedAt: row.startedAt ?? at })
    this.event('resumed', at, this.crew)
    return this
  }
  /** A part from the store. In a flat it also goes on the next bill. The move, the charge and this line share one id. */
  part(at: Date, key: string, qty = 1): this {
    const { soc, row } = this
    const item = STORE.find((x) => x.key === key)!
    const itemId = `itm_${soc.p.code.toLowerCase()}_${key}`
    const words = `${item.name}, ${qty} ${item.unit}`
    const amountPaise = row.unitId && !row.defect ? item.pricePaise * qty : 0
    const id = this.event('part', at, this.crew, { note: words, data: { itemId, name: item.name, qty, unit: item.unit, amountPaise } })
    soc.rows.stockMoves.push({ id, societyId: soc.id, itemId, delta: -qty, reason: 'used', ticketId: row.id, byUserId: this.crew.userId, createdAt: at })
    if (amountPaise) this.charge(id, at, `${words} × ${rupees(item.pricePaise)}, complaint #${this.number}`, amountPaise)
    return this
  }
  labour(at: Date): this {
    const { row } = this
    const sub = subOf(row.category, row.sub!)!
    if (!row.unitId || row.defect || !sub.labourPaise) return this
    const id = this.event('part', at, this.crew, { note: `Labour, ${rupees(sub.labourPaise)}`, data: { labour: true, amountPaise: sub.labourPaise } })
    this.charge(id, at, `Labour for "${sub.en}", complaint #${this.number}`, sub.labourPaise)
    return this
  }
  private charge(id: string, at: Date, label: string, amountPaise: number) {
    this.soc.rows.charges.push({ id, societyId: this.soc.id, unitId: this.row.unitId!, source: 'ticket', sourceId: this.row.id, label, amountPaise, taxable: true, createdBy: this.crew.userId, createdAt: at })
  }
  /** Fixed. With the resident's code it is closed in the same breath. */
  resolve(at: Date, fixNote: string, withCode = false): this {
    this.watch(at)
    Object.assign(this.row, { status: withCode ? 'closed' : 'resolved', resolvedAt: at, fixNote, ...(withCode ? { closedAt: at, closedWithCode: true } : {}) })
    this.event('resolved', at, this.crew, { note: fixNote })
    if (withCode) this.event('closed', new Date(at.getTime() + 1), this.crew, { data: { withCode: true } })
    return this
  }
  close(at: Date, how: Closing, by: Actor | null, note = ''): this {
    Object.assign(this.row, { status: 'closed', closedAt: at })
    const hours = this.soc.settings.helpdesk.autoCloseHours
    if (how === 'silence') this.event('closed', at, null, { note: `Closed by itself after ${hours} hours without an answer.`, data: { silence: true } })
    else this.event('closed', at, by, { note, data: how === 'office' ? { byOffice: true } : null })
    return this
  }
  reopen(at: Date, by: Actor, note: string): this {
    const { row, soc } = this
    const was = soc.staff.find((w) => w.userId === row.assigneeId)!
    this.since = this.watched = at
    Object.assign(row, {
      ...this.promise(at, row.priority!), status: 'new', assigneeId: null, respondedAt: null, startedAt: null, resolvedAt: null, closedAt: null, closedWithCode: false, fixNote: '', rating: null, ratingNote: '', slotFrom: null, slotTo: null, heldMs: 0, escalation: 0,
      reopens: row.reopens! + 1, closeCode: soc.d.digits(4),
    })
    this.event('reopened', at, by, { note, data: { was: was.name, wasUserId: was.userId } })
    return this
  }
  cancel(at: Date, by: Actor, note: string): this {
    this.watch(at)
    this.row.status = 'cancelled'
    this.event('cancelled', at, by, { note })
    return this
  }
  rate(at: Date, by: Actor, stars: number, note = '', thanks?: Row<'kudos'>['kind']): this {
    const { row, soc } = this
    Object.assign(row, { rating: stars, ratingNote: note })
    this.event('rated', at, by, { note, data: { stars, thanks: thanks ?? null } })
    if (thanks) soc.rows.kudos.push({ id: soc.newId('kud'), societyId: soc.id, toUserId: row.assigneeId!, fromUserId: by.userId, ticketId: row.id, kind: thanks, note, createdAt: at })
    return this
  }
  say(at: Date, by: Actor, note: string, internal = false): this {
    this.event('comment', at, by, { note, internal })
    return this
  }
  remind(at: Date, by: Actor): this {
    this.event('reminded', at, by)
    return this
  }

  /**
   * What the app said about lateness up to this moment. It looks once a minute and every level speaks once. Goes before each step
   * that stops the clock or sets it going, so that the app's own rule sees the complaint as it stood then.
   */
  private watch(until: Date) {
    const { row } = this
    const { updatedAt } = row
    const t = { ...(row as Required<typeof row>), clockFrom: this.since }
    for (const { level, tell } of ESCALATION) {
      if (level <= row.escalation! || lateLevel(t, until) < level) continue
      // When it got that far, to the second.
      let [before, after] = [this.watched.getTime(), until.getTime()]
      while (after - before > 1000) {
        const middle = (before + after) / 2
        if (lateLevel(t, new Date(middle)) < level) before = middle
        else after = middle
      }
      const at = earliest(new Date(Math.round(after) + (((this.number * 37) % 57) + 2) * 1000), until)
      this.event('escalated', at, null, { note: why(level, t, at), data: { level, tell } })
      row.escalation = level
    }
    row.updatedAt = updatedAt
    this.watched = until
  }

  /** Files the story as it stands now. */
  finish(): Row<'tickets'> {
    const { row, soc } = this
    this.watch(soc.clock.now)
    soc.rows.tickets.push(row)
    soc.rows.ticketEvents.push(...this.events.sort((a, b) => a.createdAt!.getTime() - b.createdAt!.getTime()))
    return row
  }
}

/** A complaint waiting for its number. They are numbered in the order they were raised, so all are known before the first is told. */
export interface Draft {
  start: Start
  tell: (s: Story) => void
}

/** Numbers the drafts and tells each story. */
export function tellAll(soc: Soc, drafts: Draft[]): Map<Draft, Row<'tickets'>> {
  const told = new Map<Draft, Row<'tickets'>>()
  drafts.sort((a, b) => a.start.at.getTime() - b.start.at.getTime())
  for (const [i, draft] of drafts.entries()) {
    const story = new Story(soc, i + 1, draft.start)
    draft.tell(story)
    told.set(draft, story.finish())
  }
  soc.rows.counters.push({ key: `${soc.id}:ticket`, value: drafts.length })
  return told
}

// ── Time that only runs in the working day ───────────────────────────
/** The moment so many counted minutes before another: the way back for `addServiceMinutes`. */
export function serviceBefore(soc: Soc, to: Date, minutes: number): Date {
  const { clock } = soc
  let day = clock.offset(to)
  let at = Math.min(clock.timeOf(to), WORK_TO)
  let left = minutes
  for (;;) {
    const room = Math.max(0, at - WORK_FROM)
    if (left <= room) return clock.at(day, at - left)
    left -= room
    day--
    at = WORK_TO
  }
}
const serviceAfter = (from: Date, minutes: number) => addServiceMinutes(from, minutes, false)

/** The first moment from `at` on when this person is at work, but never after `until`. */
function onShift(soc: Soc, rota: Rota, w: Worker, at: Date, until: Date): Date {
  const { clock, d } = soc
  for (let day = clock.offset(at); clock.at(day, 0) < until; day++) {
    if (!rota.came(w, day)) continue
    const opens = clock.at(day, shiftStart(w.shift) + d.int(3, 14))
    const from = latest(at, opens)
    if (clock.offset(from) === day && clock.timeOf(from) < shiftEnd(w.shift) - 5) return earliest(from, until)
  }
  return until
}

// ── Who and where ────────────────────────────────────────────────────
const urgent = (t: Trouble) => SLA[subOf(t.category, t.sub)!.priority].always

/** Who does this kind of work here: the specialist, or else whoever can do a bit of everything. The night crew only takes what cannot wait. */
function crewFor(soc: Soc, t: Trouble): Worker[] {
  const { skill } = categoryOf(t.category)
  const crew = soc.staff.filter((w) => w.role === 'technician' && (w.shift !== 'C' || urgent(t)))
  const can = (what: string) => crew.filter((w) => w.skills!.includes(what as never))
  const exact = can(skill)
  return exact.length ? [...exact, ...can('multi_skill').filter((w) => w.shift === 'C')] : can('multi_skill')
}

/** What can go wrong here: no lifts in a building of four floors, no pool among the seniors. */
const possible = (soc: Soc): Trouble[] => {
  const hasLifts = soc.p.towers[0]!.floors > 4
  return TROUBLES.filter((t) => (t.category !== 'lift' || hasLifts) && !(t.spots?.includes('pool') && soc.p.kind === 'senior'))
}

export function placeFor(soc: Soc, spot: Spot): string {
  const tower = soc.d.pick(soc.p.towers).name
  return {
    lobby: `Tower ${tower} lobby`, lift: `Tower ${tower}, lift ${soc.d.int(1, 2)}`, stairs: `Tower ${tower} stairs, floor ${soc.d.int(2, 4)}`, basement: 'Basement parking', club: 'Clubhouse', garden: 'Main garden', play: "Children's play area", gate: 'Main gate',
    pump: 'Pump room', terrace: `Tower ${tower} terrace`, pool: 'Swimming pool', parking: 'Visitor parking',
  }[spot]
}

export const asActor = (p: { userId: string }): Actor => ({ userId: p.userId, role: 'resident' })

/** Somebody notices something: the family in a flat, or for shared areas a neighbour, the guard on duty or the supervisor on a round. */
function whoRaises(soc: Soc, rota: Rota, t: Trouble, at: Date): Start & { owner: Actor } {
  const { d, p } = soc
  const [title, detail] = d.pick(t.says)
  const about = { at, category: t.category, sub: t.sub, title, detail: detail ?? '' }
  // Nothing in here may appear in Meera's list: she has a story of her own.
  const homes = p.code === 'GUL' ? soc.livedIn.filter((u) => u.label !== 'B-904') : soc.livedIn
  if (t.spots) {
    const place = placeFor(soc, d.pick(t.spots))
    const from = d.draw([['resident', 6], ['guard', 2], ['round', 2]] as const)
    const by: Actor = from === 'resident' ? asActor(soc.member(d.pick(homes))) : from === 'guard' ? rota.guardAt(at) : soc.office('supervisor')
    return { ...about, place, by, owner: by, source: from === 'resident' ? 'app' : from === 'guard' ? 'guard' : 'inspection' }
  }
  const flat = d.pick(homes)
  const contact = soc.member(flat)
  const phoned = d.chance(p.kind === 'senior' ? 0.35 : 0.14)
  // New buildings are still the builder's to put right.
  const defect = d.chance(p.code === 'KAD' ? 0.65 : p.code === 'JAC' ? 0.12 : 0)
  return { ...about, flat, contact, owner: asActor(contact), by: phoned ? soc.office('helpdesk') : asActor(contact), source: phoned ? d.pick(['phone', 'phone', 'walkin'] as const) : 'app', defect }
}

// ── What happened before ─────────────────────────────────────────────
const NOT_FIXED = ['It has started again.', 'It worked for a day and stopped.', 'The same problem is back.', 'It is better, but not fixed.']
const PRAISE: Record<number, string[]> = {
  5: ['Quick and clean work.', 'Very polite, and explained what was wrong.', 'Came before the promised time.', 'Left the place spotless.', 'Thank you. It took him ten minutes.'],
  4: ['Good work. Came a little late.', 'Fixed well.', 'Fine, thank you.'],
  3: ['Fixed, but we had to remind twice.', 'Work is fine. Nobody told us he was coming.'],
  2: ['Took far too long.', 'Left the floor dirty.'],
  1: ['Third time for the same thing.', 'Nobody came for days.'],
}
const ASKS: [string, string][] = [['Please come after 5 pm. Nobody is at home before that.', 'Noted. We will come after 5.'], ['Somebody is at home till 2 pm today.', 'Coming before noon.'], ['Please call before you come.', 'Sure, I will call.']]
type Again = 'reopened' | 'passed on' | null

/** A complaint that is over, worked out backwards from when it was fixed so that the shares in the profile come out right. */
function past(soc: Soc, rota: Rota, t: Trouble, w: Worker, day: number, onTime: boolean, wanted: Again, slow = false): Draft {
  const { d, clock } = soc
  const { resolve } = SLA[subOf(t.category, t.sub)!.priority]
  const always = urgent(t)
  const mins = Math.min(d.int(...t.mins), resolve * 0.6)
  // An emergency is over too soon to be passed from one person to another.
  const again = wanted === 'passed on' && resolve < 120 ? null : wanted
  const opens = Math.max(shiftStart(w.shift), always ? 0 : WORK_FROM + 20) + mins + (again === 'passed on' ? 75 : 25)
  const fixedAt = clock.at(day, d.int(opens, Math.max(opens + 5, shiftEnd(w.shift) - 12)))
  const least = Math.min(0.9, (mins + (again === 'passed on' ? 75 : always ? 15 : 45)) / resolve)
  // Most work is done well before its deadline.
  const used = onTime ? least + (0.92 - least) * d.next() ** (slow ? 0.3 : always ? 1 : 1.9) : d.between(1.18, 2.2)
  let raisedAt = always ? later(fixedAt, -resolve * used) : serviceBefore(soc, fixedAt, resolve * used)
  // Whatever is on the desk at opening time was sent in the evening before.
  if (!always && clock.timeOf(raisedAt) < WORK_FROM + 40) raisedAt = clock.at(clock.offset(raisedAt) - 1, d.int(WORK_TO + 5, WORK_TO + 150))

  const beganAt = later(fixedAt, -mins)
  const leftAt = later(beganAt, -d.int(3, 8))
  const ready = again === 'passed on' ? later(leftAt, -46) : later(leftAt, -2)
  // Urgent work is given out at once. The rest waits for the supervisor's next look at the list.
  const givenAt = earliest(always ? later(raisedAt, d.between(0.5, 4)) : serviceAfter(raisedAt, d.between(8, Math.min(150, resolve * used * 0.35))), later(ready, -2))
  const acceptedAt = onShift(soc, rota, w, later(givenAt, d.int(2, 26)), ready)
  // Waiting a day for a part moves everything before it one day back. The working day repeats, so the promise is kept or missed as before.
  const pause = again === null && !always && d.chance(0.12) && rota.came(w, day - 1) ? DAY_MINUTES : 0
  const back = (at: Date) => later(at, -pause)
  const stop = Math.min(9, mins / 3)

  const begin = whoRaises(soc, rota, t, back(raisedAt))
  const { owner } = begin
  const boss = soc.office(d.chance(0.3) ? 'helpdesk' : 'supervisor')
  const other = again === 'passed on' ? soc.staff.find((x) => x !== w && x.role === 'technician' && x.shift !== 'C' && x.skills!.includes('multi_skill') && rota.came(x, day)) : undefined

  const work = (s: Story) => {
    if (always && d.chance(0.75)) s.assign(back(givenAt), w, undefined, `${w.title}, here now, no open jobs`)
    else s.assign(back(givenAt), w, boss)
    if (begin.flat && acceptedAt.getTime() - givenAt.getTime() > 9 * MINUTE && d.chance(0.3)) {
      const [ask, reply] = d.pick(ASKS)
      s.say(later(back(givenAt), 3), owner, ask).say(later(back(givenAt), 7), boss, reply)
    }
    if (d.chance(0.86)) s.accept(back(acceptedAt))
    if (other) s.begin(later(leftAt, -44)).hold(later(leftAt, -26), 'vendor', `This needs ${other.name.split(' ')[0]}.`).assign(later(leftAt, -1), other, boss)
    if (other || (!pause && d.chance(0.8))) s.travel(leftAt)
    s.begin(back(beganAt))
    if (pause) s.hold(later(back(beganAt), stop), d.pick(['part', 'part', 'resident'] as const)).resume(later(beganAt, stop))
    if (soc.p.code === 'GUL') {
      if (t.parts && d.chance(0.6)) s.part(later(fixedAt, -2), d.pick(t.parts))
      if (d.chance(0.6)) s.labour(later(fixedAt, -1))
    }
    wrapUp(soc, s, { fixedAt, note: d.pick(t.fixes), flat: Boolean(begin.flat), owner, onTime })
  }
  if (again !== 'reopened') return { start: begin, tell: work }

  // It was fixed once before, and came back. The clock that counts is the second one.
  const firstFix = clock.atWork(later(raisedAt, -d.int(90, 700)), '10:30', '17:50')
  const firstMins = d.int(...t.mins)
  const firstRaised = serviceBefore(soc, firstFix, firstMins + d.int(60, 500))
  const first = rota.came(w, clock.offset(firstFix)) ? w : (crewFor(soc, t).find((x) => rota.came(x, clock.offset(firstFix))) ?? w)
  return {
    start: { ...begin, at: firstRaised },
    tell: (s) => {
      s.assign(later(firstRaised, 6), first, boss).accept(later(firstRaised, 14)).begin(later(firstFix, -firstMins)).resolve(firstFix, d.pick(t.fixes))
      work(s.reopen(raisedAt, owner, d.pick(NOT_FIXED)))
    },
  }
}

/** Finished, confirmed one way or another, and perhaps rated. */
function wrapUp(soc: Soc, s: Story, how: { fixedAt: Date; note: string; flat: boolean; owner: Actor; onTime: boolean }) {
  const { d, clock, p } = soc
  const { fixedAt, note, flat, owner } = how
  const tooLate = clock.ago(12)
  if (!flat) {
    const round = clock.atWork(later(fixedAt, d.int(70, 1300)), '09:40', '17:40')
    return void s.resolve(fixedAt, note).close(round > fixedAt && round < tooLate ? round : later(fixedAt, 8), 'desk', soc.office('helpdesk'), d.chance(0.4) ? 'Checked on the round.' : '')
  }
  const evening = clock.atWork(later(fixedAt, d.int(12, 900)), '08:00', '22:20')
  const answeredAt = evening > fixedAt ? evening : later(fixedAt, 9)
  const silentAt = later(fixedAt, soc.settings.helpdesk.autoCloseHours * 60 + d.int(1, 58))
  const drawn = d.draw([['code', 33], ['owner', 47], ['silence', 15], ['office', 5]] as const)
  const closing = (drawn === 'silence' ? silentAt : answeredAt) > tooLate ? 'code' : drawn
  const endedAt = closing === 'code' ? fixedAt : closing === 'silence' ? silentAt : answeredAt
  s.resolve(fixedAt, note, closing === 'code')
  if (closing !== 'code') s.close(endedAt, closing, closing === 'owner' ? owner : soc.office('helpdesk'), closing === 'office' ? 'Rang the family. They say it is fixed.' : '')

  const ratedAt = later(endedAt, d.int(2, 45))
  if (closing === 'silence' || ratedAt > clock.now || !d.chance(p.code === 'GUL' ? 0.88 : 0.66)) return
  const liked = d.draw(p.complaints.stars.map((weight, i) => [i + 1, weight] as const))
  const stars = how.onTime ? liked : Math.max(1, liked - d.int(0, 1))
  const thanks = stars === 5 && d.chance(0.26) ? d.pick(['quick', 'polite', 'neat', 'extra_mile'] as const) : undefined
  s.rate(ratedAt, owner, stars, thanks || d.chance(0.35) ? d.pick(PRAISE[stars]!) : '', thanks)
}

/** Everything that was raised and fixed in the months before. Today and yesterday belong to the story of the moment. */
export function history(soc: Soc, rota: Rota): Draft[] {
  const { d, clock } = soc
  const { fixed, openBefore, onTime, firstVisit } = soc.p.complaints
  const all = possible(soc)
  const everyday = all.map((t) => [t, t.weight] as const)
  const unhurried = everyday.filter(([t]) => !urgent(t))
  const monthAgo = clock.at(-30, clock.minute)
  const drafts = fixed.flatMap((n, stretch) =>
    Array.from({ length: n }, (_, i) => {
      const wasOpen = stretch === 0 && i < openBefore
      for (let tries = 0; ; tries++) {
        const t = d.draw(wasOpen ? unhurried : everyday)
        const [w, day] = [d.pick(crewFor(soc, t)), wasOpen ? -d.int(27, 29) : -d.int(stretch * 30 + 2, stretch * 30 + 29)]
        if (!rota.came(w, day) && tries < 60) continue
        // Counted from the other end, so that the late ones are not always the ones that needed two visits.
        const draft = past(soc, rota, t, w, day, nth(n - 1 - i, onTime[stretch]!), nth(i, firstVisit) ? null : i % 2 ? 'passed on' : 'reopened', wasOpen)
        if (!wasOpen || draft.start.at < monthAgo || tries > 60) return draft
      }
    }),
  )
  const homely = all.filter((t) => !t.spots && !urgent(t))
  for (let i = 0; i < Math.round(drafts.length / 40); i++) {
    const at = soc.clock.at(-d.int(4, 50), d.int(560, 1200))
    const begin = whoRaises(soc, rota, d.pick(homely), at)
    drafts.push({ start: begin, tell: (s) => void s.cancel(later(at, d.int(20, 150)), begin.owner, 'We sorted it out ourselves. Thank you.') })
  }
  return drafts
}

// ── What is going on now, in the smaller stories ─────────────────────
/** Open complaints for a society that has no script of its own. */
export function ongoing(soc: Soc, rota: Rota): Draft[] {
  const { d, clock, p } = soc
  const plan = p.complaints.open!
  const slow = possible(soc).filter((t) => subOf(t.category, t.sub)!.priority === 'normal')
  const boss = soc.office('supervisor')
  const list: Draft[] = []
  const add = (at: Date, tell: (s: Story, w: Worker, owner: Actor, t: Trouble) => void) => {
    const t = d.pick(slow)
    const begin = whoRaises(soc, rota, t, at)
    list.push({ start: begin, tell: (s) => tell(s, d.pick(crewFor(soc, t)), begin.owner, t) })
  }
  for (let i = 0; i < plan.late; i++) {
    // Late for more than a week, or since the last few days.
    const lateSince = clock.atWork(clock.ago(i < plan.lateSince ? d.int(8 * DAY_MINUTES, 13 * DAY_MINUTES) : d.int(260, 5 * DAY_MINUTES)), '09:00', '19:00')
    const at = serviceBefore(soc, lateSince, SLA.normal.resolve)
    add(at, (s, w, owner) => {
      // Where things go badly, some have not even been given to anybody.
      if (p.code === 'PAL' && i % 3 === 0) return void s.remind(serviceAfter(at, 1000), owner)
      s.assign(serviceAfter(at, d.int(60, 400)), w, boss)
      if (i % 2) s.accept(serviceAfter(at, d.int(410, 700)))
      if (d.chance(0.5)) s.remind(serviceAfter(at, 1300), owner)
    })
  }
  for (let i = 0; i < plan.going; i++) {
    const at = serviceBefore(soc, clock.now, d.int(130, 760))
    add(at, (s, w) => {
      s.assign(serviceAfter(at, d.int(10, 40)), w, boss)
      if (i % 3) s.accept(serviceAfter(at, d.int(45, 80)))
      if (i % 3 === 2 && rota.isHere(w)) s.begin(latest(serviceAfter(at, 90), clock.ago(35)))
    })
  }
  for (let i = 0; i < plan.fresh; i++) add(clock.awake(d.int(12, 170)), () => {})
  for (let i = 0; i < plan.held; i++) {
    const heldAt = clock.atWork(clock.ago(d.int(1500, 3900)), '10:00', '17:00')
    const at = serviceBefore(soc, heldAt, d.int(150, 500))
    add(at, (s, w) => void s.assign(later(at, 9), w, boss).accept(later(at, 21)).begin(later(heldAt, -20)).hold(heldAt, d.pick(['part', 'vendor', 'approval', 'resident'] as const), '', clock.at(d.int(1, 3), '17:00')))
  }
  for (let i = 0; i < plan.toConfirm; i++) {
    const fixedAt = clock.atWork(clock.ago(d.int(60, 1500)), '09:40', '18:00')
    const at = serviceBefore(soc, fixedAt, d.int(200, 900))
    add(at, (s, w, _owner, t) => void s.assign(later(at, 11), w, boss).accept(later(at, 24)).begin(later(fixedAt, -d.int(...t.mins))).resolve(fixedAt, d.pick(t.fixes)))
  }
  return list
}
