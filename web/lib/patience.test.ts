import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patiently } from './patience'

/** Never answers. Ends only when it is told to. */
const silence = (signal: AbortSignal) => new Promise<Response>((_, fail) => signal.addEventListener('abort', () => fail(new Error('given up'))))

describe('waiting for an answer', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it.each([
    ['a question', undefined, 20_000],
    ['a change', 'POST', 40_000],
  ])('gives up on %s after a while', async (_, method, ms) => {
    const end = vi.fn()
    patiently(silence, { method }).catch(end)
    await vi.advanceTimersByTimeAsync(ms - 1)
    expect(end).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(end).toHaveBeenCalledOnce()
  })

  it('hands on the answer, and stops when whoever asked no longer wants it', async () => {
    const answer = new Response('here')
    expect(await patiently(async () => answer)).toBe(answer)
    const asked = new AbortController()
    const end = vi.fn()
    patiently(silence, { signal: asked.signal }).catch(end)
    asked.abort()
    await vi.advanceTimersByTimeAsync(0)
    expect(end).toHaveBeenCalledOnce()
  })
})
