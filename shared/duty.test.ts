import { describe, expect, it } from 'vitest'
import { currentDuty, dayStatus, dutyState, minutesLate, punchOpens, shiftSpan, SHIFTS, type Duty, type RosterShift, type Shift } from './duty'
import { addDays, HOUR, istDay, MINUTE } from './time'

const shifts = Object.keys(SHIFTS) as Shift[]
const any: RosterShift[] = [...shifts, 'OFF']
const DAY = '2028-02-29'
const cell = (day: string, shift: RosterShift, usual: Shift): Duty => ({ day, shift, usual, rostered: true, status: null, inAt: null, outAt: null })

describe('a shift, whatever the roster around it', () => {
  it.each(shifts.flatMap((today) => shifts.map((usual) => ({ today, usual }))))('counts on the day it began: $today for somebody who usually works $usual', ({ today, usual }) => {
    const { from, to } = shiftSpan(DAY, today)
    for (const yesterday of any)
      for (const tomorrow of any)
        // They come between the opening of the shift and its end, a quarter of an hour apart.
        for (let at = from.getTime() - 4 * HOUR; at < to.getTime(); at += 15 * MINUTE) {
          const days = new Map([cell(addDays(DAY, -1), yesterday, usual), cell(DAY, today, usual), cell(addDays(DAY, 1), tomorrow, usual)].map((d) => [d.day, d]))
          const duty = (now: Date) => {
            const [before, on] = [addDays(istDay(now), -1), istDay(now)]
            return currentDuty(now, days.get(before) ?? cell(before, 'OFF', usual), days.get(on) ?? cell(on, 'OFF', usual))
          }
          const inAt = new Date(at)
          const mine = duty(inAt)
          const about = `after ${yesterday}, before ${tomorrow}, at ${inAt.toISOString()}`
          if (mine.day !== DAY) {
            // Another shift of theirs runs at this hour as well, and that one can be begun.
            expect(punchOpens(mine)! <= inAt, about).toBe(true)
            continue
          }
          const here: Duty = { ...mine, inAt, status: 'present' }
          days.set(DAY, here)
          // They leave on time, a minute late, or nearly six hours late.
          for (const late of [0, MINUTE, 5.9 * HOUR]) expect(duty(new Date(to.getTime() + late)).day, about).toBe(DAY)
          expect([dutyState(here, new Date(at + MINUTE)), dayStatus(here, inAt), minutesLate(here, inAt) > 0], about).toEqual(['on_duty', 'present', at - from.getTime() > 15 * MINUTE])
        }
  })
})
