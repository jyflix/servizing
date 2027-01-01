import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, describe, expect, it } from 'vitest'
import { refresh, refreshUrgent } from './refresh'

/** A page that reads `path`, and how often it has been answered. Answers wait until `answer` is called, where that is asked for. */
function reads(cache: QueryClient, path: string, waits = false) {
  const it = { times: 0, answer: () => {} }
  const queryFn = () => new Promise<number>((done) => {
    const say = () => done(++it.times)
    if (waits && it.times === 0) it.answer = say
    else say()
  })
  const stop = new QueryObserver(cache, { queryKey: [path.split('.'), { type: 'query' }], queryFn, staleTime: Infinity }).subscribe(() => {})
  return Object.assign(it, { stop })
}
const settle = () => new Promise((done) => setTimeout(done, 20))

describe('reading again', () => {
  const cache = new QueryClient()
  afterEach(() => cache.clear())

  it('is for the areas that have changed', async () => {
    const [board, bills] = [reads(cache, 'gate.board'), reads(cache, 'billing.myBills')]
    await settle()
    refresh(cache, ['gate'])
    await settle()
    expect([board.times, bills.times]).toEqual([2, 1])
    refresh(cache)
    await settle()
    expect([board.times, bills.times]).toEqual([3, 2])
    board.stop()
    bills.stop()
  })

  it('is for who rings and who calls for help when the live line has just been opened, and for nothing else', async () => {
    const all = ['gate.ringing', 'gate.board', 'care.active', 'care.mySos', 'gate.history', 'billing.myBills'].map((path) => reads(cache, path))
    await settle()
    refreshUrgent(cache)
    await settle()
    expect(all.map((q) => q.times)).toEqual([2, 2, 2, 2, 1, 1])
    all.forEach((q) => q.stop())
  })

  it('comes once more after a first answer that was on its way when something changed', async () => {
    const ringing = reads(cache, 'gate.ringing', true)
    await settle()
    refreshUrgent(cache)
    await settle()
    expect(ringing.times).toBe(0)
    ringing.answer()
    await settle()
    expect(ringing.times).toBe(2)
    ringing.stop()
  })
})
