import { TRPCClientError } from '@trpc/client'
import { observable } from '@trpc/server/observable'
import { describe, expect, it } from 'vitest'
import { oneTap, tapEnded, tapFor } from './tap'

const M = 60_000
const what = (path: string, input: object) => `${path} ${JSON.stringify(input)}`

describe('the number of a tap', () => {
  it('is a new one each time, once there has been an answer', () => {
    const w = what('gate.ringAgain', { visitId: 'vis_1' })
    const first = tapFor(w)
    tapEnded(w, first, 'done')
    const second = tapFor(w)
    expect(second).not.toBe(first)
    tapEnded(w, second, 'refused')
    expect(tapFor(w)).not.toBe(second)
  })

  it('stays the same while the first is on its way, and when its answer got lost', () => {
    const w = what('gate.askFlat', { unitIds: ['unt_a'], kind: 'delivery' })
    const first = tapFor(w, 0)
    expect(tapFor(w, 5_000)).toBe(first)
    tapEnded(w, first, 'lost', 10_000)
    expect(tapFor(w, 30_000)).toBe(first)
    tapEnded(w, first, 'lost', 40_000)
    expect(tapFor(w, 40_000 + 4 * M), 'minutes later it is meant anew').not.toBe(first)
  })

  it('does not come back when a slower try with it gives up after another one was answered', () => {
    const w = what('tickets.raise', { sub: 'leak' })
    const tap = tapFor(w, 0)
    expect(tapFor(w, 1_000)).toBe(tap)
    tapEnded(w, tap, 'done', 2_000)
    tapEnded(w, tap, 'lost', 40_000)
    expect(tapFor(w, 41_000)).not.toBe(tap)
  })

  it('is never used again for a call for help, which has its own way of being one', () => {
    const w = what('care.raiseSos', { kind: 'medical' })
    const first = tapFor(w, 0)
    tapEnded(w, first, 'lost', 1_000)
    expect(tapFor(w, 2_000)).not.toBe(first)
  })

  it('is not used again once something else at the gate has been done since', () => {
    const come = what('helpers.checkIn', { id: 'hlp_1' })
    const first = tapFor(come, 0)
    tapEnded(come, first, 'lost', 0)
    const gone = what('helpers.checkOut', { id: 'hlp_1' })
    tapEnded(gone, tapFor(gone, 1_000), 'done', 1_000)
    expect(tapFor(come, 2_000)).not.toBe(first)
  })

  it('but money for one flat stays one payment, whatever has been done for others', () => {
    const cash = what('billing.record', { unitId: 'unt_a', amountPaise: 5000 })
    const first = tapFor(cash, 0)
    tapEnded(cash, first, 'lost', 0)
    const other = what('billing.record', { unitId: 'unt_b', amountPaise: 700 })
    tapEnded(other, tapFor(other, 1_000), 'done', 1_000)
    expect(tapFor(cash, 2_000)).toBe(first)
    tapEnded(cash, first, 'lost', 2_000)
    const same = what('billing.record', { unitId: 'unt_a', amountPaise: 900 })
    tapEnded(same, tapFor(same, 3_000), 'done', 3_000)
    expect(tapFor(cash, 4_000)).not.toBe(first)
  })
})

describe('the link that hands it out', () => {
  /** Sends one change through the link. `answer` says what comes back, and the number it went out with is returned. */
  const send = (path: string, input: object, answer: 'yes' | 'no' | 'nothing', context = {}): Promise<string> =>
    new Promise((resolve) => {
      let tap = ''
      const link = oneTap({} as never)
      link({
        op: { id: 1, type: 'mutation', path, input, context, signal: null } as never,
        next: ((op: { context: { tap: string } }) => {
          tap = op.context.tap
          return observable((out) => {
            if (answer === 'yes') return void (out.next({ result: { data: 1 } } as never), out.complete())
            out.error(answer === 'no' ? new TRPCClientError('No', { result: { error: { message: 'No', code: -32600, data: { code: 'BAD_REQUEST' } } } } as never) : new TRPCClientError('fetch failed'))
          })
        }) as never,
      }).subscribe({ next: () => {}, error: () => resolve(tap), complete: () => resolve(tap) })
    })

  it('sends the same number again after an answer that never came', async () => {
    const first = await send('billing.record', { unitId: 'unt_x', amountPaise: 1 }, 'nothing')
    expect(first).toMatch(/^\w{16,64}$/)
    expect(await send('billing.record', { unitId: 'unt_x', amountPaise: 1 }, 'yes')).toBe(first)
    expect(await send('billing.record', { unitId: 'unt_x', amountPaise: 1 }, 'yes')).not.toBe(first)
  })
  it('and a new one after a no', async () => {
    const first = await send('gate.askFlat', { unitIds: ['unt_x'] }, 'no')
    expect(await send('gate.askFlat', { unitIds: ['unt_x'] }, 'yes')).not.toBe(first)
  })
  it('leaves a number that was brought along as it is', async () => {
    expect(await send('assets.handBack', { workId: 'wrk_1' }, 'nothing', { tap: 'kept_on_this_phone_1' })).toBe('kept_on_this_phone_1')
  })
})
