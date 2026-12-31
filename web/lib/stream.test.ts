import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Stream, type LiveState } from './stream'

/** One line to the server that says only what it is told to. */
function line() {
  let out!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (out = c) })
  return { say: (text: string) => out.enqueue(new TextEncoder().encode(text)), hangUp: () => out.close(), answer: new Response(body, { headers: { 'content-type': 'text/event-stream' } }) }
}
const event = (area: string) => `data: ${JSON.stringify({ touch: [area] })}\n\n`

describe('the live line', () => {
  let lines: ReturnType<typeof line>[]
  let gone: boolean
  /** Asked, but nothing comes back, not even an error. */
  let mute: number
  let stream: Stream
  let heard: string[]
  let states: LiveState[]
  let missed: number
  const settle = () => vi.advanceTimersByTimeAsync(0)

  beforeEach(async () => {
    vi.useFakeTimers()
    vi.stubGlobal('document', { documentElement: { lang: 'en' } })
    ;[lines, gone, mute, heard, states, missed] = [[], false, 0, [], [], 0]
    vi.stubGlobal('fetch', async (_: string, { signal }: RequestInit) => {
      if (gone) throw new TypeError('Failed to fetch')
      if (mute > 0) return new Promise((_, fail) => (mute--, signal!.addEventListener('abort', () => fail(signal!.reason))))
      lines.push(line())
      return lines.at(-1)!.answer
    })
    stream = new Stream()
    stream.on((e) => heard.push(...e.touch))
    stream.onReopen(() => missed++)
    stream.onState = (s) => states.push(s)
    void stream.open()
    await settle()
  })
  afterEach(() => {
    stream.close()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('passes on what it hears, even when a message arrives in two pieces', async () => {
    lines[0]!.say(event('gate').slice(0, 9))
    lines[0]!.say(event('gate').slice(9) + event('billing'))
    await settle()
    expect(heard).toEqual(['gate', 'billing'])
    expect(states).toEqual(['joining', 'live'])
  })

  it('stays on a line that is quiet but alive', async () => {
    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(20_000)
      lines[0]!.say(': still here\n\n')
      await settle()
      stream.check()
    }
    expect(lines).toHaveLength(1)
  })

  it('leaves a line that has gone silent, and asks for what was missed', async () => {
    await vi.advanceTimersByTimeAsync(49_000)
    stream.check()
    expect(lines).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(2000)
    stream.check()
    await settle()
    expect(lines).toHaveLength(2)
    expect(missed).toBe(1)
    lines[1]!.say(event('gate'))
    await settle()
    expect(heard).toEqual(['gate'])
    expect(states.at(-1)).toBe('live')
  })

  it('asks again when a line opened without a signal never gets an answer', async () => {
    mute = 1
    stream.again()
    await vi.advanceTimersByTimeAsync(19_000)
    stream.check()
    expect([lines.length, states.at(-1)]).toEqual([1, 'offline'])
    await vi.advanceTimersByTimeAsync(2000)
    stream.check()
    await settle()
    expect([lines.length, states.at(-1), missed]).toEqual([2, 'live', 1])
  })

  it('says it is offline at once, keeps trying, and comes back by itself', async () => {
    gone = true
    stream.again()
    await settle()
    expect(states.at(-1)).toBe('offline')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(states.at(-1)).toBe('offline')
    gone = false
    await vi.advanceTimersByTimeAsync(16_000)
    expect(states.at(-1)).toBe('live')
    expect(missed).toBe(1)
  })
})
