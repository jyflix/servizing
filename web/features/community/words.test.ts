import { afterEach, describe, expect, it, vi } from 'vitest'
import { pickSlot } from './SlotGrid'
import { firstDay, nextAsk, onDay, onDayHi, ownWords, reason, toVisits, whole, type Booking, type Slot, type T } from './words'

const en: T = (e) => e
const hi: T = (_e, h) => h
/** A moment in Indian time. */
const ist = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:30`)

describe('the day a place opens on', () => {
  afterEach(() => vi.useRealTimers())
  const at = (clock: string) => vi.useFakeTimers({ now: ist('2026-12-31', clock) })
  const hall = { opensAt: '10:00', closesAt: '22:00', slotMinutes: 240, advanceDays: 60 }
  it('is today while a time is still ahead', () => {
    at('17:59')
    expect(firstDay(hall)).toBe('2026-12-31')
  })
  it('is tomorrow once the last time of today has begun', () => {
    at('18:00')
    expect(firstDay(hall)).toBe('2027-01-01')
  })
  it('counts midnight as the end of the day', () => {
    at('22:30')
    expect(firstDay({ ...hall, closesAt: '23:59', slotMinutes: 60 })).toBe('2026-12-31')
    at('23:00')
    expect(firstDay({ ...hall, closesAt: '23:59', slotMinutes: 60 })).toBe('2027-01-01')
  })
  it('knows a room that is given for a night, and a place that stays open past midnight', () => {
    at('12:05')
    expect(firstDay({ opensAt: '12:00', closesAt: '11:00', slotMinutes: 1440, advanceDays: 30 })).toBe('2027-01-01')
    at('23:30')
    expect(firstDay({ opensAt: '18:00', closesAt: '02:00', slotMinutes: 60, advanceDays: 7 })).toBe('2026-12-31')
  })
  it('stays on today where nobody can book ahead', () => {
    at('21:00')
    expect(firstDay({ ...hall, advanceDays: 0 })).toBe('2026-12-31')
  })
})

describe('tickets', () => {
  const booking = (id: string, from: string, to: string, more: Partial<Booking> = {}) =>
    ({ id, amenityId: 'court', unitId: 'b904', status: 'confirmed', people: 2, bookedBy: 'Meera', amountPaise: 100, startsAt: ist('2027-01-04', from), endsAt: ist('2027-01-04', to), ...more }) as Booking
  it('makes one ticket of hours that follow on, whatever order they come in', () => {
    const [v, ...rest] = toVisits([booking('b', '10:00', '11:00'), booking('a', '09:00', '10:00')])
    expect(rest).toHaveLength(0)
    expect(v).toMatchObject({ key: 'a', amountPaise: 200, startsAt: ist('2027-01-04', '09:00'), endsAt: ist('2027-01-04', '11:00') })
  })
  it('keeps apart what is not one visit', () => {
    expect(toVisits([booking('a', '09:00', '10:00'), booking('b', '10:00', '11:00', { status: 'pending' })])).toHaveLength(2)
    expect(toVisits([booking('a', '09:00', '10:00'), booking('b', '10:00', '11:00', { unitId: 'b1202' })])).toHaveLength(2)
    expect(toVisits([booking('a', '09:00', '10:00'), booking('b', '11:00', '12:00')])).toHaveLength(2)
  })
})

describe('picking times', () => {
  const slots = [9, 10, 11, 12].map((h) => ({ startsAt: ist('2027-01-04', `${String(h).padStart(2, '0')}:00`), endsAt: ist('2027-01-04', `${h + 1}:00`) })) as Slot[]
  const t = slots.map((s) => s.startsAt.getTime())
  it('joins neighbours, starts again elsewhere, and lets an end go', () => {
    expect(pickSlot(slots, [], t[1]!, 8)).toEqual([t[1]])
    expect(pickSlot(slots, [t[1]!], t[0]!, 8)).toEqual([t[0], t[1]])
    expect(pickSlot(slots, [t[0]!], t[2]!, 8)).toEqual([t[2]])
    expect(pickSlot(slots, [t[0]!, t[1]!, t[2]!], t[2]!, 8)).toEqual([t[0], t[1]])
    expect(pickSlot(slots, [t[0]!, t[1]!, t[2]!], t[1]!, 8)).toEqual([t[1]])
  })
  it('does not go past what the flat has left that week', () => {
    expect(pickSlot(slots, [t[0]!, t[1]!], t[2]!, 2)).toEqual([t[2]])
  })
})

describe('words', () => {
  it('puts a day into a sentence in both languages', () => {
    expect([onDay('Today'), onDay('Thu, 31 Dec')]).toEqual(['today', 'on Thu, 31 Dec'])
    expect([onDayHi('आज'), onDayHi('कल'), onDayHi('गुरु, 31 Dec')]).toEqual(['आज', 'कल', 'गुरु, 31 Dec को'])
  })
  it('names the month the question comes back', () => {
    expect([nextAsk('2026-Q4', en), nextAsk('2027-Q1', en), nextAsk('2026-Q4', hi)]).toEqual(['January 2027', 'April 2027', 'जनवरी 2027'])
  })
  it('gives reasons back in the language they were tapped in, and leaves typed words alone', () => {
    expect(ownWords('Lifts, repairs take too long. The B lift stopped twice.', hi)).toBe('लिफ्ट, मरम्मत में देर। The B lift stopped twice.')
    expect(ownWords('Lifts, repairs take too long', en)).toBe('Lifts, repairs take too long')
    expect(ownWords('The lawn is lovely. Thank you.', hi)).toBe('The lawn is lovely. Thank you.')
    expect(ownWords('', hi)).toBe('')
  })
  it('says the server’s reasons in Hindi, days included', () => {
    expect(reason('Bookings for Sat, 9 Jan open on Sat, 2 Jan.', hi)).toBe('शनि, 9 जनवरी की बुकिंग शनि, 2 जनवरी को खुलेगी।')
    expect(reason('B-904 has used its 1 booking here for that week. Cancel one, or choose a day from Mon, 4 Jan.', hi)).toContain('सोम, 4 जनवरी या उसके बाद')
    expect(reason('Something new the server says.', hi)).toBe('Something new the server says.')
  })
  it('never breaks a line between an hour and its am or pm', () => {
    expect(whole('Free tomorrow, 10:00 am')).toBe('Free tomorrow, 10:00\u00a0am')
  })
})
