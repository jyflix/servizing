import { describe, expect, it } from 'vitest'
import { CATEGORIES, HANDOVER_STAGES, SKILLS } from './catalog'
import { receives, type LiveEvent, type Listener } from './live'
import { can, PERMISSIONS, ROLES } from './roles'
import { defaultSettings } from './settings'
import { addServiceMinutes, deadlines, heldAfterResume, nps, quarterOf, serviceMinutesBetween } from './sla'
import { atTime, HOUR, MINUTE } from './time'
import { isOpen, nextTicketStatus, resolveClock, ticketActions, TICKET_FLOW, TICKET_STATUSES, type TicketAction } from './tickets'
import { nextVisitStatus, VISIT_STATUSES } from './visits'

describe('service clock', () => {
  it('adds straight through for emergencies', () => {
    expect(addServiceMinutes(atTime('2026-12-31', '23:50'), 60, true)).toEqual(atTime('2027-01-01', '00:50'))
  })
  it('counts only the working day for ordinary jobs', () => {
    expect(addServiceMinutes(atTime('2026-12-30', '10:00'), 240, false)).toEqual(atTime('2026-12-30', '14:00'))
    expect(addServiceMinutes(atTime('2026-12-30', '19:50'), 30, false)).toEqual(atTime('2026-12-31', '08:20'))
    expect(addServiceMinutes(atTime('2026-12-30', '23:00'), 60, false)).toEqual(atTime('2026-12-31', '09:00'))
    expect(addServiceMinutes(atTime('2026-12-30', '03:00'), 60, false)).toEqual(atTime('2026-12-30', '09:00'))
    expect(addServiceMinutes(atTime('2026-12-30', '08:00'), 1440, false)).toEqual(atTime('2026-12-31', '20:00'))
  })
  it('lets a society set its own promise for ordinary jobs but never loosen an emergency', () => {
    const settings = defaultSettings()
    settings.helpdesk.sla.plumbing = { respond: 60, resolve: 300 }
    const from = atTime('2026-12-30', '09:00')
    expect(deadlines(from, 'plumbing', 'normal', settings).resolveBy).toEqual(atTime('2026-12-30', '14:00'))
    expect(deadlines(from, 'plumbing', 'emergency', settings).resolveBy).toEqual(atTime('2026-12-30', '10:00'))
  })
})

describe('time on hold', () => {
  const at = (d: string, t: string) => atTime(d, t)
  it('counts only working minutes between two instants', () => {
    expect(serviceMinutesBetween(at('2026-12-30', '19:00'), at('2026-12-31', '09:00'), false)).toBe(120)
    expect(serviceMinutesBetween(at('2026-12-30', '19:00'), at('2026-12-31', '09:00'), true)).toBe(840)
    expect(serviceMinutesBetween(at('2026-12-31', '09:00'), at('2026-12-30', '19:00'), false)).toBe(-120)
  })
  it('gives back exactly the counted time that was left, not a free night', () => {
    const resolveBy = at('2026-12-31', '12:00')
    const heldMs = heldAfterResume({ priority: 'normal', resolveBy, heldMs: 0, heldAt: at('2026-12-30', '19:00') }, at('2026-12-31', '09:00'))
    // One counted hour left that evening plus four next morning: five hours from resuming at nine is 2 pm.
    expect(new Date(resolveBy.getTime() + heldMs)).toEqual(at('2026-12-31', '14:00'))
  })
  it('does not rescue a job that was already late', () => {
    const resolveBy = at('2026-12-30', '12:00')
    const heldMs = heldAfterResume({ priority: 'high', resolveBy, heldMs: 0, heldAt: at('2026-12-30', '14:00') }, at('2026-12-30', '18:00'))
    expect(new Date(resolveBy.getTime() + heldMs)).toEqual(at('2026-12-30', '16:00'))
  })
})

describe('complaint flow', () => {
  it('never lets a worker close their own job', () => {
    for (const s of TICKET_STATUSES) expect(nextTicketStatus(s, 'close', 'worker')).toBeNull()
    expect(nextTicketStatus('in_progress', 'resolve', 'worker')).toBe('resolved')
    expect(nextTicketStatus('resolved', 'close', 'owner')).toBe('closed')
  })
  it('lets the owner reopen but not from the middle of work', () => {
    expect(nextTicketStatus('resolved', 'reopen', 'owner')).toBe('new')
    expect(nextTicketStatus('closed', 'reopen', 'owner')).toBe('new')
    expect(nextTicketStatus('in_progress', 'reopen', 'owner')).toBeNull()
  })
  it('has no dead ends while open', () => {
    for (const s of TICKET_STATUSES.filter(isOpen)) {
      const ways = new Set([...ticketActions(s, 'worker'), ...ticketActions(s, 'desk')])
      expect(ways.size, s).toBeGreaterThan(0)
    }
  })
  it('can reach closed from new', () => {
    const path: [TicketAction, 'desk' | 'worker' | 'owner'][] = [['assign', 'desk'], ['accept', 'worker'], ['travel', 'worker'], ['start', 'worker'], ['hold', 'worker'], ['resume', 'worker'], ['resolve', 'worker'], ['close', 'owner']]
    let at = 'new' as (typeof TICKET_STATUSES)[number]
    for (const [action, actor] of path) at = nextTicketStatus(at, action, actor)!
    expect(at).toBe('closed')
    expect(Object.keys(TICKET_FLOW)).toContain('decline')
  })
  it('stops the clock on hold', () => {
    const createdAt = atTime('2026-12-30', '09:00')
    const base = { status: 'in_progress' as const, createdAt, resolveBy: new Date(createdAt.getTime() + 4 * HOUR), heldAt: null, heldMs: 0, resolvedAt: null }
    expect(resolveClock(base, createdAt.getTime() + HOUR)).toMatchObject({ leftMs: 3 * HOUR, state: 'ok' })
    expect(resolveClock(base, createdAt.getTime() + 5 * HOUR).state).toBe('late')
    const held = { ...base, status: 'on_hold' as const, heldAt: new Date(createdAt.getTime() + HOUR) }
    expect(resolveClock(held, createdAt.getTime() + 9 * HOUR)).toMatchObject({ leftMs: 3 * HOUR, state: 'paused' })
    expect(resolveClock({ ...base, heldMs: 8 * HOUR }, createdAt.getTime() + 9 * HOUR)).toMatchObject({ leftMs: 3 * HOUR, state: 'ok' })
    expect(resolveClock({ ...base, resolvedAt: new Date(createdAt.getTime() + 30 * MINUTE) }).state).toBe('done')
  })
})

describe('gate flow', () => {
  it('only lets in what was approved', () => {
    for (const s of VISIT_STATUSES) expect(nextVisitStatus(s, 'let_in')).toBe(s === 'approved' ? 'inside' : null)
  })
  it('accepts a late answer after the ring gives up', () => {
    expect(nextVisitStatus('waiting', 'time_out')).toBe('no_reply')
    expect(nextVisitStatus('no_reply', 'approve')).toBe('approved')
    expect(nextVisitStatus('denied', 'approve')).toBeNull()
    expect(nextVisitStatus('inside', 'deny')).toBeNull()
  })
})

describe('permissions', () => {
  it('keeps money away from the gate and the crew', () => {
    for (const role of ['guard', 'technician'] as const) {
      expect(can(role, 'bill.view')).toBe(false)
      expect(can(role, 'expense.view')).toBe(false)
      expect(can(role, 'payment.record')).toBe(false)
    }
  })
  it('gives committee members oversight without running powers', () => {
    expect(can('resident', 'bill.view')).toBe(false)
    expect(can('resident', 'bill.view', true)).toBe(true)
    expect(can('resident', 'bill.manage', true)).toBe(false)
    expect(can('guard', 'bill.view', true)).toBe(false)
  })
  it('names only real roles', () => {
    for (const roles of Object.values(PERMISSIONS)) for (const r of roles) expect(ROLES).toContain(r)
  })
})

describe('live events', () => {
  const event: LiveEvent = { type: 'ring', orgId: 'o1', societyId: 's1', touch: ['gate'], to: { unitIds: ['u1'] } }
  const who = (over: Partial<Listener>): Listener => ({ orgId: 'o1', societyId: 's1', role: 'resident', userId: 'x', unitIds: [], livesIn: [], ...over })
  it('reaches only the flat it is for', () => {
    expect(receives(event, who({ unitIds: ['u1'] }))).toBe(true)
    expect(receives(event, who({ unitIds: ['u2'] }))).toBe(false)
    expect(receives(event, who({ unitIds: ['u1'], societyId: 's2' }))).toBe(false)
    expect(receives(event, who({ unitIds: ['u1'], orgId: 'o2' }))).toBe(false)
  })
  it('lets head office hear every society in its own organisation only', () => {
    const open: LiveEvent = { type: 'refresh', orgId: 'o1', societyId: 's1', touch: ['tickets'] }
    expect(receives(open, who({ role: 'hq', societyId: null }))).toBe(true)
    expect(receives(open, who({ role: 'hq', societyId: null, orgId: 'o2' }))).toBe(false)
  })
})

describe('catalogue and scores', () => {
  it('gives every complaint a real skill, both languages and unique ids', () => {
    expect(new Set(CATEGORIES.map((c) => c.id)).size).toBe(CATEGORIES.length)
    for (const c of CATEGORIES) {
      expect(SKILLS[c.skill]).toBeDefined()
      expect(new Set(c.subs.map((x) => x.id)).size).toBe(c.subs.length)
      for (const x of [c, ...c.subs]) expect(x.hi).toMatch(/[\u0900-\u097F]/)
    }
    expect(HANDOVER_STAGES.flatMap((h) => h.steps.map((x) => x.id)).length).toBe(12)
  })
  it('computes NPS and quarters', () => {
    expect(nps([])).toBeNull()
    expect(nps([10, 9, 8, 7, 6, 0])).toBe(0)
    expect(nps([10, 10, 9, 8])).toBe(75)
    expect(quarterOf(atTime('2026-12-31', '23:59'))).toBe('2026-Q4')
    expect(quarterOf(atTime('2027-01-01', '00:01'))).toBe('2027-Q1')
  })
})
