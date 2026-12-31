import { fmtSpan, type DayStatus, type RosterShift, type Shift } from '@shared/duty'
import { istWeekday } from '@shared/time'
import type { Soc, Worker } from './people'
import { DAY_MINUTES, later, type Clock } from './tools'

/** In minutes from midnight of the day a shift starts on. A night runs into the next day. */
const HOURS: Record<Shift, [from: number, to: number]> = { A: [360, 840], B: [840, 1320], C: [1320, 1800], G: [540, 1080] }
/** For this long after a change of shift the people of the last one are still here, so that nobody the story needs has only just arrived. */
const HANDING_OVER = 45

interface Turn {
  shift: Shift
  /** The day it started on, counted from today. */
  day: number
}

/** The round-the-clock shift that is running, for the guard at the main gate. */
export function shiftNow(clock: Clock): Turn {
  const at = clock.minute - HANDING_OVER
  if (at >= HOURS.C[0]) return { shift: 'C', day: 0 }
  if (at >= HOURS.B[0]) return { shift: 'B', day: 0 }
  return at >= HOURS.A[0] ? { shift: 'A', day: 0 } : { shift: 'C', day: -1 }
}
/** The same for people who normally work in the daytime: outside those hours they are standing in for somebody. */
function dayShiftNow(clock: Clock): Turn {
  const inOfficeHours = clock.minute >= HOURS.G[0] + HANDING_OVER && clock.minute <= HOURS.G[1] + HANDING_OVER
  return inOfficeHours ? { shift: 'G', day: 0 } : shiftNow(clock)
}

interface Leave {
  who: string
  from: number
  to: number
  reason: string
  status: 'approved' | 'pending' | 'rejected'
  askedOn: number
  note?: string
}
const LEAVES: Leave[] = [
  { who: 'kishan', from: -1, to: 1, reason: "My sister's wedding in the village", status: 'approved', askedOn: -9 },
  { who: 'rafiq', from: 4, to: 6, reason: 'Family function in Tonk', status: 'pending', askedOn: -1 },
  { who: 'bharat', from: -6, to: -5, reason: 'Going home for two days', status: 'rejected', askedOn: -10, note: 'Two guards are already away on those days. Please choose the week after.' },
  { who: 'kamla', from: -13, to: -11, reason: "Daughter's exam in another city", status: 'approved', askedOn: -20 },
  { who: 'ramesh', from: -19, to: -19, reason: 'Fever', status: 'approved', askedOn: -19 },
  { who: 'deepak', from: -26, to: -25, reason: 'Work at the land records office', status: 'approved', askedOn: -30, note: 'Naresh will cover.' },
]

/** Who works when. Everything that says "Ramesh fixed it on Tuesday" asks here first whether Ramesh was in on Tuesday. */
export class Rota {
  private readonly changed = new Map<string, RosterShift>()
  private readonly away = new Map<string, { status: DayStatus; note: string; by: string | null }>()
  private readonly here = new Set<string>()
  /** Guards at the main gate, one for each shift, and who fills in when one of them is off. */
  private readonly gate: Worker[]
  private readonly reliever?: Worker

  constructor(
    private readonly soc: Soc,
    /** How many days of attendance to write. */
    private readonly days: number,
  ) {
    this.gate = soc.staff.filter((w) => w.role === 'guard' && w.post === 'Main gate' && w.shift !== 'G')
    this.reliever = soc.staff.find((w) => w.key === 'omveer')
    for (const w of soc.staff.filter((x) => ['ramesh', 'irfan', 'anil'].includes(x.key))) this.standIn(w)
    if (this.reliever) this.relieve(this.reliever)
  }

  /** What is planned for a person on a day. */
  cell(w: Worker, day: number): RosterShift {
    return this.changed.get(`${w.key} ${day}`) ?? ((day - w.off) % 7 === 0 ? 'OFF' : w.shift)
  }
  /** Whether they came to work on a day, in their usual hours. */
  came(w: Worker, day: number): boolean {
    return this.cell(w, day) === w.shift && !this.away.has(`${w.key} ${day}`)
  }
  /** Punched in and not out: the people who can be sent somewhere right now. */
  isHere(w: Worker): boolean {
    return this.here.has(w.key)
  }
  /** When a shift that started on a day begins and ends. */
  span(shift: Shift, day: number): { from: Date; to: Date } {
    const [from, to] = HOURS[shift]
    return { from: this.soc.clock.at(day, from), to: this.soc.clock.at(day, to) }
  }
  /** When the person now at work began today's shift. */
  began(w: Worker): Date {
    const turn = w.shift === 'G' ? dayShiftNow(this.soc.clock) : shiftNow(this.soc.clock)
    return this.span(turn.shift, turn.day).from
  }
  /** The guard at the main gate at a moment. */
  guardAt(at: Date): Worker {
    const time = this.soc.clock.timeOf(at)
    const [shift, back]: [Shift, number] = time < HOURS.A[0] ? ['C', 1] : time < HOURS.B[0] ? ['A', 0] : time < HOURS.C[0] ? ['B', 0] : ['C', 0]
    const day = this.soc.clock.offset(at) - back
    const usual = this.gate.find((w) => w.shift === shift) ?? this.gate[0]!
    return this.cell(usual, day) === 'OFF' && this.reliever ? this.reliever : usual
  }

  private standIn(w: Worker) {
    const { shift, day } = dayShiftNow(this.soc.clock)
    if (shift === w.shift) return
    this.changed.set(`${w.key} ${day}`, shift)
    // After a night at work the next day is theirs.
    if (shift === 'C') this.changed.set(`${w.key} ${day + 1}`, 'OFF')
  }
  private relieve(w: Worker) {
    for (let day = -this.days - 1; day <= 14; day++) {
      const missing = this.gate.find((g) => this.cell(g, day) === 'OFF')
      const afterNight = this.changed.get(`${w.key} ${day - 1}`) === 'C'
      if (this.cell(w, day) !== 'OFF') this.changed.set(`${w.key} ${day}`, missing?.shift ?? (afterNight ? 'B' : 'A'))
    }
  }

  /** Writes the leave requests, the roster up to Sunday and the attendance book. */
  write(): void {
    this.writeLeaves()
    const { rows, clock, id: societyId } = this.soc
    const lastDay = (7 - istWeekday(clock.now)) % 7
    for (const w of this.soc.staff)
      for (let day = 1 - this.days; day <= lastDay; day++) {
        const shift = this.cell(w, day)
        const atGate = w === this.reliever && this.gate.some((g) => g.shift === shift && this.cell(g, day) === 'OFF')
        rows.roster.push({ id: this.soc.newId('ros'), societyId, userId: w.userId, day: clock.day(day), shift, post: atGate ? 'Main gate' : (w.post ?? '') })
        if (day <= 0) this.punch(w, day, shift)
      }
  }

  private writeLeaves() {
    const { soc } = this
    const { rows, clock, id: societyId } = soc
    if (soc.p.code !== 'GUL') return
    const boss = soc.worker('anil')
    for (const l of LEAVES) {
      const w = soc.worker(l.who)
      const id = soc.newId('lve')
      const askedAt = clock.at(l.askedOn, l.askedOn === l.from ? '08:05' : '17:20')
      const decidedAt = l.status === 'pending' ? null : later(askedAt, 95)
      rows.leaves.push({ id, societyId, userId: w.userId, fromDay: clock.day(l.from), toDay: clock.day(l.to), reason: l.reason, status: l.status, decidedBy: decidedAt && boss.userId, decidedAt, decisionNote: l.note ?? '', createdAt: askedAt })
      if (decidedAt) soc.audit(decidedAt, boss, l.status === 'approved' ? 'leave.approve' : 'leave.reject', 'leave', id, `${boss.name} ${l.status === 'approved' ? 'approved' : 'did not approve'} leave for ${w.name}, ${fmtSpan(clock.day(l.from), clock.day(l.to))}${l.note ? `: ${l.note}` : ''}`)
      if (l.status === 'approved')
        for (let day = l.from; day <= l.to; day++) {
          this.away.set(`${w.key} ${day}`, { status: 'leave', note: l.reason, by: boss.userId })
          rows.attendance.push({ id: soc.newId('att'), societyId, userId: w.userId, day: clock.day(day), status: 'leave', note: l.reason, byUserId: boss.userId })
        }
    }
  }

  /** One person's day in the attendance book, as far as it has got. */
  private punch(w: Worker, day: number, shift: RosterShift) {
    const { rows, clock, d, id: societyId } = this.soc
    const key = `${w.key} ${day}`
    if (shift === 'OFF' || this.away.has(key)) return
    const { from, to } = this.span(shift, day)
    if (clock.now < from) return
    const row = { id: this.soc.newId('att'), societyId, userId: w.userId, day: clock.day(day) }
    const atGate = this.gate.includes(w) || w === this.reliever
    // One cleaner has not turned up today. By the afternoon her supervisor has rung her and written it down.
    const missingToday = w.key === 'sunita' && day === 0
    if (missingToday || (!atGate && day < -3 && d.chance(0.018))) {
      this.away.set(key, { status: 'absent', note: '', by: null })
      if (!missingToday || clock.minute >= 780) rows.attendance.push({ ...row, status: 'absent', note: missingToday ? 'Her phone is switched off' : '', byUserId: this.soc.office('supervisor').userId })
      return
    }
    const late = day < 0 && d.chance(0.055)
    const inAt = later(from, late ? d.int(17, 58) : -d.int(2, 14))
    // Whoever the story needs is still here while the next shift takes over.
    const handingOver = clock.now < later(to, HANDING_OVER)
    const outAt = later(to, d.int(1, 19))
    const gone = outAt <= clock.now && !handingOver
    if (!gone) this.here.add(w.key)
    rows.attendance.push({ ...row, status: late ? 'late' : 'present', inAt, outAt: gone ? outAt : null, metres: d.chance(0.94) ? d.int(3, 160) : null, note: '' })
  }
}

/** The end of a shift on its own day, for work that has to be over by then. */
export const shiftEnd = (shift: Shift): number => Math.min(HOURS[shift][1], DAY_MINUTES)
export const shiftStart = (shift: Shift): number => HOURS[shift][0]
