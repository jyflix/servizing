import { TRPCClientError } from '@trpc/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Answer = 'yes' | 'nothing' | 'no'
/** What this phone keeps, also when the page is closed. */
let shelf = new Map<string, string>()
/** A fresh page each time, whose line answers as told: `script` is one word for each try, and after how long. */
async function start(script: [Answer, number][]) {
  vi.resetModules()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('localStorage', { getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => void shelf.set(k, v), removeItem: (k: string) => void shelf.delete(k) })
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
  const open = () => c.openLine({ raise, arrived: (a) => void shown.push(a.id) })
  const close = open()
  const press = (who = 'meera') => c.callForHelp('medical', who)
  const look = () => (now = c.calling()) && (now.failed ? `nobody told${now.failed.why && `: ${now.failed.why}`}` : 'sending')
  return { press, look, stop: c.stopCalling, callsOf: c.callsOf, open, close, tries, shown }
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

describe('a call for help', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    shelf = new Map()
  })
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

  describe('when the page is loaded again in the middle of it', () => {
    it('goes on under the same number, and says at once that nobody has been told', async () => {
      const before = await start([['nothing', 10]])
      before.press()
      await pass(3000)
      const after = await start([['nothing', 10], ['yes', 10]])
      expect(after.look()).toBe('nobody told')
      await pass(5100)
      expect([after.look(), after.tries.length, after.shown.length]).toEqual([null, 2, 1])
      expect(new Set([...before.tries, ...after.tries]).size).toBe(1)
      // It is over, so the next page has nothing to go on with.
      const last = await start([])
      expect([last.look(), last.tries.length]).toEqual([null, 0])
    })

    it('does not go on with one that got through, or that was given up', async () => {
      for (const end of ['through', 'given up']) {
        const before = await start([[end === 'through' ? 'yes' : 'nothing', 10]])
        before.press()
        await pass(100)
        if (end === 'given up') before.stop()
        const after = await start([])
        expect([end, after.look(), after.tries.length]).toEqual([end, null, 0])
      }
    })

    it('does not send one that is half an hour old, but tells whoever pressed it, once', async () => {
      const before = await start([['nothing', 10]])
      const pressed = Date.now()
      before.press()
      await pass(100)
      before.close()
      vi.setSystemTime(pressed + 31 * 60_000)
      const after = await start([])
      expect([after.look(), after.tries.length]).toEqual([null, 0])
      expect([after.callsOf('meera'), after.callsOf('meera')]).toEqual([pressed, null])
      expect((await start([])).callsOf('meera')).toBeNull()
    })

    it('has nothing to say to somebody else, nor about a call of the day before', async () => {
      for (const [who, age] of [['dev', 31], ['meera', 13 * 60]] as const) {
        const before = await start([['nothing', 10]])
        before.press()
        await pass(100)
        vi.setSystemTime(Date.now() + age * 60_000)
        expect((await start([])).callsOf(who)).toBeNull()
      }
    })
  })

  it('ends when somebody else signs in on this phone, or nobody is signed in any more', async () => {
    for (const who of ['dev', null]) {
      const { press, look, callsOf, tries } = await start([['nothing', 10]])
      press('meera')
      await pass(100)
      callsOf('meera')
      expect(look()).toBe('nobody told')
      callsOf(who)
      await pass(60_000)
      expect([look(), tries.length, (await start([])).look()]).toEqual([null, 1, null])
    }
  })

  it('ends here as well when another window of the same person got it through', async () => {
    const { press, look, tries } = await start([['nothing', 10]])
    press()
    await pass(100)
    const told = (key: string, newValue: string | null) => window.dispatchEvent(Object.assign(new Event('storage'), { key, newValue }))
    told('lang', null)
    told('sos-call', 'another press')
    expect(look()).toBe('nobody told')
    told('sos-call', null)
    await pass(60_000)
    expect([look(), tries.length]).toEqual([null, 1])
  })

  it('takes an open alert for what came of it only when that is no older than the press', async () => {
    const { heard } = await import('./calling')
    const server = new Date('2027-01-01T10:00:00Z')
    const alert = (seconds: number, mine = true) => [{ mine, createdAt: new Date(server.getTime() - seconds * 1000) }]
    // The clock of this phone is two days behind, and it pressed twenty seconds before it read the list.
    const at = Date.parse('2026-12-30T08:00:00Z')
    const read = at + 20_000
    expect(heard({ at }, alert(19), server, read)).toBe(true)
    expect(heard({ at }, alert(300), server, read)).toBe(false)
    expect(heard({ at }, alert(19, false), server, read)).toBe(false)
    // Read before the press, it cannot know.
    expect(heard({ at }, alert(0), server, at - 5000)).toBe(false)
  })
})
