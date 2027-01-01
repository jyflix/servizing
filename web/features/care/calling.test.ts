import { TRPCClientError } from '@trpc/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Answer = 'yes' | 'nothing' | 'no'
/** A fresh page each time, whose line answers as told: `script` is one word for each try, and after how long. */
async function start(script: [Answer, number][]) {
  vi.resetModules()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('navigator', {})
  const c = await import('./calling')
  const tries: string[] = []
  const shown: string[] = []
  const raise = (_: string, tap: string) => {
    const [answer, after] = script[tries.length] ?? ['nothing', 1e9]
    tries.push(tap)
    return new Promise<never>((yes, no) =>
      setTimeout(() => (answer === 'yes' ? yes({ id: `for ${tap}` } as never) : no(answer === 'no' ? new TRPCClientError('Choose a society first.', { result: { error: { message: '', code: -32600, data: { code: 'BAD_REQUEST' } } } } as never) : new Error('fetch failed'))), after),
    )
  }
  /** What the page would show, told by the one thing it can look at. */
  let now: ReturnType<typeof c.useCall> = null
  const press = () => c.callForHelp('medical', { raise, arrived: (a) => void shown.push(a.id) })
  const look = () => (now = c.calling()) && (now.failed ? `nobody told${now.failed.why && `: ${now.failed.why}`}` : 'sending')
  return { press, look, stop: c.stopCalling, tries, shown }
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

describe('a call for help', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is one try when the line is good', async () => {
    const { press, look, tries, shown } = await start([['yes', 300]])
    press()
    expect(look()).toBe('sending')
    await pass(400)
    expect([look(), shown.length]).toEqual([null, 1])
    await pass(60_000)
    expect(tries).toHaveLength(1)
  })

  it('says after six seconds that nobody has been told, and tries again under the same number until it gets through', async () => {
    const { press, look, tries, shown } = await start([['nothing', 40_000], ['nothing', 100], ['yes', 200]])
    press()
    await pass(5900)
    expect(look()).toBe('sending')
    await pass(200)
    expect(look()).toBe('nobody told')
    await pass(5000 + 5000 + 400)
    expect([look(), tries.length, new Set(tries).size, shown.length]).toEqual([null, 3, 1, 1])
    // The first try gives up long after another one has been answered.
    await pass(60_000)
    expect([look(), tries.length]).toEqual([null, 3])
  })

  it('tries at once when the signal is back', async () => {
    const { press, look, tries } = await start([['nothing', 10], ['yes', 10]])
    press()
    await pass(100)
    window.dispatchEvent(new Event('online'))
    await pass(100)
    expect([look(), tries.length]).toEqual([null, 2])
  })

  it('stops when help is no longer wanted, also while a try is under way', async () => {
    const { press, look, stop, tries } = await start([['nothing', 10], ['nothing', 3000]])
    press()
    await pass(5100)
    expect(tries).toHaveLength(2)
    stop()
    await pass(60_000)
    expect([look(), tries.length]).toEqual([null, 2])
  })

  it('but shows an alert that got out after all, because only then can it be taken back', async () => {
    const { press, look, stop, shown } = await start([['yes', 8000]])
    press()
    await pass(7000)
    stop()
    await pass(2000)
    expect([look(), shown.length]).toEqual([null, 1])
  })

  it('counts an answer that comes later than anybody waited for it', async () => {
    const { press, look, tries, shown } = await start([['yes', 8000]])
    press()
    await pass(8100)
    expect([look(), tries.length, shown.length]).toEqual([null, 1, 1])
  })

  it('does not bring back an alert that has been on the screen, and may be over by now, when a slower try of it is answered', async () => {
    const { press, tries, shown } = await start([['yes', 20_000], ['yes', 100]])
    press()
    await pass(11_200)
    expect([tries.length, shown.length]).toEqual([2, 1])
    // Here it is taken back. Nine seconds later the first try is answered as well.
    await pass(20_000)
    expect(shown).toHaveLength(1)
  })

  it('is not ended by a slow answer to an older one, whether that was seen at the gate or given up', async () => {
    // The answer to the first press arrives while the second is still trying, or after it has got through.
    for (const late of [5000, 14_000]) {
      for (const seen of [true, false]) {
        const { press, look, stop, tries, shown } = await start([['yes', late], ['nothing', 10], ['nothing', 10], ['yes', 10]])
        press()
        await pass(2000)
        stop(seen)
        press()
        await pass(4000)
        // The alert of the first has been dealt with since, so this person's call is the one that counts.
        expect([late, seen, look(), shown.length]).toEqual([late, seen, 'nobody told', 0])
        await pass(20_000)
        expect([look(), tries.length, tries[1]]).toEqual([null, 4, tries[3]])
        expect(shown).toEqual([`for ${tries[3]}`])
      }
    }
  })

  it('is a new one with the next press', async () => {
    const { press, tries, stop } = await start([['nothing', 10], ['yes', 10]])
    press()
    await pass(100)
    stop()
    press()
    await pass(100)
    expect(new Set(tries).size).toBe(2)
  })

  it('says what the server says', async () => {
    const { press, look } = await start([['no', 10]])
    press()
    await pass(100)
    expect(look()).toBe('nobody told: Choose a society first.')
  })
})
