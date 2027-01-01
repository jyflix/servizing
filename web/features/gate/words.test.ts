import { describe, expect, it } from 'vitest'
import { decidedLine, soFar, toAnswer, unaskedBy, visitWord } from './words'

type Standing = Parameters<typeof visitWord>[0]
const says = (v: Partial<Standing> & Pick<Standing, 'kind' | 'status'>) => visitWord({ dropAt: null, leftAt: null, leftVia: null, ...v }).en
const t = (en: string) => en

describe('the words for a visit', () => {
  const at = new Date('2026-12-10T16:00:00+05:30')

  it('say of a child that it is back only when a guard saw it come', () => {
    const child = { kind: 'child_exit', leftAt: at } as const
    expect(says({ ...child, status: 'left', leftVia: 'guard' })).toBe('Back')
    expect(says({ ...child, status: 'left', leftVia: 'system' })).toBe('Not seen coming back')
    expect(says({ ...child, status: 'inside', leftAt: null })).toBe('Out')
  })

  it('say of what the night has closed what nobody saw, and not that somebody went away', () => {
    expect(says({ kind: 'guest', status: 'left', leftAt: at, leftVia: 'guard' })).toBe('Left')
    expect(says({ kind: 'guest', status: 'left', leftAt: at, leftVia: 'system' })).toBe('Not seen leaving')
    expect(says({ kind: 'guest', status: 'cancelled' })).toBe('Went away')
    expect(says({ kind: 'guest', status: 'cancelled', leftVia: 'system' })).toBe('Not seen coming in')
    expect(says({ kind: 'child_exit', status: 'cancelled', leftVia: 'system' })).toBe('Not seen going out')
    expect(says({ kind: 'delivery', status: 'cancelled', dropAt: 'gate', leftVia: 'system' })).toBe('No parcel written down')
  })

  it('say that a parcel is kept once it has been written down, and not before', () => {
    expect(says({ kind: 'delivery', status: 'leave_at_gate', dropAt: 'gate' })).toBe('To be kept at the gate')
    expect(says({ kind: 'delivery', status: 'leave_at_gate', dropAt: 'gate', leftAt: at, leftVia: 'guard' })).toBe('Kept at the gate')
  })

  it('name who gave the answer', () => {
    const line = (v: Partial<Parameters<typeof decidedLine>[0]>) => decidedLine({ kind: 'delivery', status: 'approved', dropAt: null, decidedBy: 'Meera', decidedVia: 'app', ...v }, t)
    expect(line({})).toBe('Allowed by Meera')
    expect(line({ status: 'denied' })).toBe('Refused by Meera')
    // Whoever picks up the phone at home is not known.
    expect(line({ status: 'denied', decidedBy: null, decidedVia: 'call' })).toBe('Refused over the phone')
    expect(line({ status: 'leave_at_gate', dropAt: 'gate' })).toBe('Meera asked for it')
    // The rider took it along again: that is not what the flat had asked for.
    expect(line({ status: 'cancelled', dropAt: 'gate' })).toBe('Meera wanted it kept at the gate')
    expect(line({ status: 'inside', decidedBy: 'Suresh', decidedVia: 'override' })).toBe('Let in by the guard, Suresh')
    expect(line({ status: 'inside', kind: 'child_exit', decidedBy: 'Suresh', decidedVia: 'override' })).toBe('Let out by the guard, Suresh')
  })

  it('name the guard who let somebody through without an answer, and nobody when the flat had said yes', () => {
    const guard = { overrideReason: 'Emergency service', decidedVia: 'override', decidedBy: 'Suresh', guard: 'Ramesh' } as const
    expect(unaskedBy(guard)).toBe('Suresh')
    // An older entry, in which a "no" came after that and took its place.
    expect(unaskedBy({ ...guard, decidedVia: 'app', decidedBy: 'Meera' })).toBe('Ramesh')
    expect(unaskedBy({ ...guard, overrideReason: '', decidedVia: 'app', decidedBy: 'Meera' })).toBeNull()
  })

  it('count a party in heads, and a pass for many days in visits', () => {
    const pass = { kind: 'guest', uses: 0, came: 0, maxUses: 60 } as const
    expect(soFar({ ...pass, maxUses: 1, uses: 1 }, t)).toBeNull()
    expect(soFar(pass, t)).toBe('Not used yet')
    expect(soFar({ ...pass, uses: 1, came: 2 }, t)).toBe('Used once')
    expect(soFar({ ...pass, uses: 3, came: 6 }, t)).toBe('Used 3 times')
    // Two cars so far.
    expect(soFar({ kind: 'party', uses: 2, came: 7, maxUses: 10 }, t)).toBe('7 of 10 have come')
  })

  it('name the society of a ring at another home', () => {
    const ring = { societyId: 'neem', society: 'Neem Grove' }
    expect(toAnswer(ring, 'neem', t)).toBe('Tap to answer')
    expect(toAnswer(ring, 'mango', t)).toBe('Neem Grove. Tap to answer')
    expect(toAnswer(ring, undefined, t)).toBe('Neem Grove. Tap to answer')
  })
})
