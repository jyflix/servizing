import { describe, expect, it } from 'vitest'
import { MINUTE } from '@shared/time'
import { allAlerts, answersIn, fitting, ownAlert } from './words'

const now = Date.parse('2027-01-01T10:00:00Z')
const alert = (minutes: number, over: { own?: boolean } = {}) => ({ id: `${minutes}`, own: true, createdAt: new Date(now - minutes * MINUTE), ...over })

describe('the alert that stands big on the page of the button', () => {
  it("is one's own, and takes the button from nobody once it says nothing about now", () => {
    expect(ownAlert([alert(3)], now)?.id).toBe('3')
    expect(ownAlert([alert(31)], now)).toBeUndefined()
    expect(ownAlert(undefined, now)).toBeUndefined()
  })

  it('is no more theirs when they passed it on for somebody else', () => {
    expect(ownAlert([alert(3, { own: false })], now)).toBeUndefined()
    expect(ownAlert([alert(3, { own: false }), alert(4)], now)?.id).toBe('4')
  })
})

describe('whom to phone', () => {
  const lines = ['Main gate', 'Police', 'Fire brigade', 'City ambulance', 'Lift company', 'Dr Rao'].map((label, i) => ({ label, phone: `10${i}` }))
  const order = (kind: Parameters<typeof fitting>[1]) => fitting(lines, kind).map((n) => n.label)

  it('begins with whoever can do something about it', () => {
    expect(order('lift')[0]).toBe('Lift company')
    expect(order('fire')[0]).toBe('Fire brigade')
    expect(order('medical').slice(0, 2)).toEqual(['City ambulance', 'Main gate'])
    expect(order('security')[0]).toBe('Police')
  })

  it('leaves the rest as the office put it, and nobody out', () => {
    expect(order('other')).toEqual(lines.map((n) => n.label))
    expect(order('lift').slice(1)).toEqual(['Main gate', 'Police', 'Fire brigade', 'City ambulance', 'Dr Rao'])
  })
})

describe('what the alarm shows', () => {
  const at = (id: string, minutes: number, over: object = {}) => ({ id, societyId: 'here', status: 'active' as const, drill: false, createdAt: new Date(now - minutes * MINUTE), ...over })
  const ids = (list: { id: string }[]) => list.map((a) => a.id).join(' ')

  it('puts first what nobody has answered, then the real thing, then who waits longest', () => {
    const list = [at('answered', 9, { status: 'acknowledged' }), at('drill', 8, { drill: true }), at('new', 1), at('old', 5)]
    expect(ids(allAlerts(list, [], new Set(['here'])))).toBe('old new drill answered')
  })

  it('shows each alert once, and those of the family from where this person answers nobody', () => {
    const shared = at('both', 3)
    expect(ids(allAlerts([shared], [shared, at('at mother', 2, { societyId: 'there' })], new Set(['here'])))).toBe('both at mother')
  })

  it('counts every role a person has, unless they came by a joining link', () => {
    const hats = [{ id: 'a', role: 'resident', societyId: 'here' }, { id: 'b', role: 'supervisor', societyId: 'there' }, { id: 'c', role: 'accountant', societyId: 'third' }] as never
    const me = (over: object) => ({ can: () => false, society: { id: 'here' }, hats, viaLink: false, ...over }) as never
    expect([...answersIn(me({}))]).toEqual(['there'])
    expect([...answersIn(me({ can: () => true }))]).toEqual(['here', 'there'])
    expect([...answersIn(me({ can: () => true, viaLink: true }))]).toEqual(['here'])
  })
})
