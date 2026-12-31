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
