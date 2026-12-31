import { describe, expect, it } from 'vitest'
import type { MeNow } from '@/app/me'
import { sketch, withNow, type Known } from './lists'
import { reasonIn, type Detail } from './words'

const at = new Date('2026-12-31T10:00:00Z')
const row = (id: string, over: Partial<Known> = {}): Known =>
  ({ id, number: 1, title: 'Leaking tap or pipe', category: 'plumbing', sub: 'leak', place: '', unitId: 'b904', unit: 'B-904', priority: 'normal', status: 'assigned', assignee: { id: 'ramesh', name: 'Ramesh Kumar', phone: '5000000003' }, createdAt: at, clockFrom: at, resolveBy: at, dueAt: at, heldAt: null, heldMs: 0, resolvedAt: null, rating: null, photoId: null, ...over }) as Known
const detail = (id: string, over: Partial<Detail> = {}): Detail => ({ ...row(id), you: { worker: false, desk: false, owner: true }, events: [], ...over }) as unknown as Detail
const ids = (list: { id: string }[] | undefined) => list?.map((x) => x.id)

describe('what the lists hear from a complaint’s page', () => {
  it('changes the row where it stands, and adds nothing the row did not have', () => {
    const next = withNow('mine', { pages: [{ items: [row('a'), row('b')] }, { items: [row('c')] }] }, detail('c', { status: 'closed' }), false)
    expect(next.pages!.map((p) => ids(p.items))).toEqual([['a', 'b'], ['c']])
    expect(next.pages![1]!.items![0]).toMatchObject({ status: 'closed' })
    expect(next.pages![1]!.items![0]).not.toHaveProperty('events')
  })

  it('puts a new one first, once', () => {
    const once = withNow('mine', { items: [row('a')] }, detail('new'), true)
    expect(ids(once.items)).toEqual(['new', 'a'])
    expect(ids(withNow('mine', once, detail('new', { status: 'closed' }), true).items)).toEqual(['new', 'a'])
  })

  it('takes a shared area off its list once nothing is wrong there', () => {
    const shared = { items: [row('lift', { following: true }), row('lawn', { following: false })] }
    expect(ids(withNow('common', shared, detail('lift', { status: 'in_progress' }), false).items)).toEqual(['lift', 'lawn'])
    expect(ids(withNow('common', shared, detail('lift', { status: 'resolved' }), false).items)).toEqual(['lawn'])
  })

  it('moves a finished job to the end of the day, and lets go of one that was handed back', () => {
    const jobs = { open: [row('a'), row('b')], done: [row('z', { status: 'closed' })] }
    const mine = { worker: true, desk: false, owner: false }
    const done = withNow('jobs', jobs, detail('b', { status: 'resolved', you: mine }), false)
    expect([ids(done.open), ids(done.done)]).toEqual([['a'], ['b', 'z']])
    const handedBack = withNow('jobs', jobs, detail('a', { status: 'new', assignee: null, you: { ...mine, worker: false } }), false)
    expect([ids(handedBack.open), ids(handedBack.done)]).toEqual([['b'], ['z']])
  })
})

describe('a complaint’s page before its answer is there', () => {
  const me = (id: string, may: string[], homes: { unitId: string; livesHere: boolean }[] = []) => ({ user: { id }, homes: homes.map((h) => ({ ...h, status: 'active' })), can: (p: string) => may.includes(p) }) as unknown as MeNow

  it('has the next step ready for the person whose job it is', () => {
    const page = sketch(row('a', { status: 'accepted' }), me('ramesh', ['ticket.work']))
    expect(page.you.worker).toBe(true)
    expect(page.can).toEqual(expect.arrayContaining(['travel', 'hold', 'decline']))
    expect(sketch(row('a', { status: 'accepted', priority: 'emergency' }), me('ramesh', ['ticket.work'])).can).not.toContain('hold')
  })

  it('offers nothing to an owner who has let the flat, or to somebody else’s colleague', () => {
    expect(sketch(row('a'), me('yogesh', [], [{ unitId: 'b904', livesHere: false }])).can).toEqual([])
    expect(sketch(row('a'), me('irfan', ['ticket.work'])).can).toEqual([])
    expect(sketch(row('a'), me('meera', [], [{ unitId: 'b904', livesHere: true }])).can).toEqual(['cancel'])
  })
})

it('says in Hindi why somebody is where they are in the list', () => {
  const hi = (_: string, h: string) => h
  expect(reasonIn('Plumber, here now, 3 open jobs', hi)).toBe('प्लंबर, अभी यहां, 3 काम हाथ में')
  expect(reasonIn('Carpenter by trade, gone for the day, no open jobs', hi)).toBe('बढ़ई, घर जा चुके, कोई काम नहीं')
  expect(reasonIn('Plumber, here now, 1 open job', (en) => en)).toBe('Plumber, here now, 1 open job')
})
