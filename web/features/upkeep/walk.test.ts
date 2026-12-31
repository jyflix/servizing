import { describe, expect, it } from 'vitest'
import { walkOf } from './walk'

const at = (id: string, place: string | null, more: Partial<{ late: boolean; daysLeft: number; status: string; mine: boolean }> = {}) => ({ id, place, late: false, daysLeft: 0, status: 'due', mine: false, ...more })
const order = (list: ReturnType<typeof at>[]) => walkOf(list).map((s) => s.place)

describe('the walk', () => {
  it('does everything at one place before going to the next', () => {
    const stops = walkOf([at('a', 'Pump room'), at('b', 'Tower B'), at('c', 'Pump room')])
    expect(stops.map((s) => s.list.map((x) => x.id))).toEqual([['a', 'c'], ['b']])
  })
  it('starts in the plant rooms and takes the towers in turn, each with its terrace', () => {
    expect(order([at('1', 'Tower B terrace'), at('2', 'Tower C'), at('3', 'Main gate'), at('4', 'Tower B'), at('5', 'Generator room'), at('6', null), at('7', 'Swimming pool'), at('8', 'Near Tower D')])).toEqual(['Generator room', 'Main gate', 'Near Tower D', 'Swimming pool', 'Tower B', 'Tower B terrace', 'Tower C', null])
  })
  it('counts towers the way people do', () => {
    expect(order([at('1', 'Tower 10'), at('2', 'Tower 2')])).toEqual(['Tower 2', 'Tower 10'])
  })
  it('goes to what is late first, the longest overdue at the front', () => {
    expect(order([at('1', 'Pump room'), at('2', 'Tower D', { late: true, daysLeft: -1 }), at('3', 'Tower A', { late: true, daysLeft: -4 })])).toEqual(['Tower A', 'Tower D', 'Pump room'])
  })
  it('goes on where it was left', () => {
    expect(order([at('1', 'Tower A', { late: true, daysLeft: -4 }), at('2', 'Tower D', { status: 'in_progress', mine: true })])[0]).toBe('Tower D')
    expect(order([at('1', 'Tower A', { late: true, daysLeft: -4 }), at('2', 'Tower D', { status: 'in_progress' })])[0]).toBe('Tower A')
  })
  it('treats a place written in two ways as one', () => {
    expect(walkOf([at('1', 'Pump room'), at('2', 'pump room ')])).toHaveLength(1)
  })
})
