import { TRPCClientError } from '@trpc/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Answer = 'yes' | 'nothing' | 'no' | 'not there'
/** What this phone keeps, also when the page is closed. */
let shelf = new Map<string, string>()
const refusal = (code: string) => new TRPCClientError('Choose a society first.', { result: { error: { message: '', code: -32600, data: { code } } } } as never)
/** A fresh page each time, whose line answers as told: `script` is one word for each try, and after how long. */
async function start(script: [Answer, number][]) {
  vi.resetModules()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('localStorage', { getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => void shelf.set(k, v), removeItem: (k: string) => void shelf.delete(k) })
  const c = await import('./calling')
  const tries: string[] = []
  const sent: import('./calling').Press[] = []
  const shown: string[] = []
  const raise = (press: import('./calling').Press) => {
    const [answer, after] = script[tries.length] ?? ['nothing', 1e9]
    tries.push(press.tap)
    sent.push(press)
    return new Promise<never>((yes, no) =>
      setTimeout(() => (answer === 'yes' ? yes({ id: `for ${press.tap}` } as never) : no(answer === 'no' ? refusal('CONFLICT') : answer === 'not there' ? refusal('NOT_FOUND') : new Error('fetch failed'))), after),
    )
  }
  /** What the page would show, told by the one thing it can look at. */
  let now: ReturnType<typeof c.useCall> = null
  const open = () => c.openLine({ raise, arrived: (a) => void shown.push(a.id) })
  const close = open()
  const ready = (who = 'meera', place = {}) => c.getReady(who, place)
  const press = (who = 'meera', place = {}) => c.callForHelp(c.correct(ready(who, place), { kind: 'medical' }))
  const look = () => (now = c.calling()) && (now.failed ? `nobody told${now.failed.why && `: ${now.failed.why}`}` : 'sending')
  return { ...c, ready, press, look, stop: c.stopCalling, open, close, tries, sent, shown }
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const told = (newValue: string | null, oldValue: string | null = null, key = 'sos-call') => window.dispatchEvent(Object.assign(new Event('storage'), { key, newValue, oldValue }))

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

  describe('says where help is to come', () => {
    it('with the role it was pressed in, also after the app has been put on another', async () => {
      const { press, sent } = await start([['yes', 10]])
      press('meera', { role: 'guard here', unitId: null })
      await pass(100)
      expect(sent[0]).toMatchObject({ kind: 'medical', role: 'guard here', unitId: null })
    })

    it('but goes out without a place, and at once, when there is no such place any more', async () => {
      const { press, look, sent, tries } = await start([['not there', 10], ['yes', 10]])
      press('meera', { role: 'resident there', unitId: 'sold' })
      await pass(50)
      expect([look(), new Set(tries).size]).toEqual([null, 1])
      expect(sent.map((p) => [p.role, p.unitId])).toEqual([['resident there', 'sold'], [undefined, undefined]])
    })

    it('and does not go round in circles when the server turns it down without a place as well', async () => {
      const { press, look, tries } = await start([['not there', 10], ['not there', 10]])
      press('meera', { role: 'resident there' })
      await pass(1000)
      expect([look(), tries.length]).toEqual(['nobody told: Choose a society first.', 2])
    })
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

    it('and goes on meaning to tell them until they have been told, however often the page is loaded first', async () => {
      const before = await start([['nothing', 10]])
      const pressed = Date.now()
      before.press()
      await pass(100)
      before.close()
      vi.setSystemTime(pressed + 31 * 60_000)
      // Twice without a signal, so that nobody could find out who is asking.
      await start([])
      await start([])
      expect((await start([])).callsOf('meera')).toBe(pressed)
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

  describe('is kept from the moment the button has been held', () => {
    it('so that one whose page is gone before the seconds are over still goes out, once they are', async () => {
      const before = await start([])
      const press = before.ready()
      await pass(2000)
      const after = await start([['yes', 10]])
      await pass(2000)
      expect(after.tries).toHaveLength(0)
      await pass(2000)
      expect([after.tries, after.look(), after.shown.length]).toEqual([[press.tap], null, 1])
    })

    it('at once when they have been over for a while', async () => {
      const before = await start([])
      before.correct(before.ready('meera', { role: 'a' }), { kind: 'fire', role: 'b', unitId: 'flat' })
      await pass(40_000)
      const after = await start([['yes', 10]])
      await pass(20)
      expect(after.sent).toMatchObject([{ kind: 'fire', role: 'b', unitId: 'flat' }])
      expect(after.look()).toBeNull()
    })

    it('but after a minute nobody can tell whether they meant it, so that is said instead of sent', async () => {
      const before = await start([])
      const press = before.ready()
      await pass(70_000)
      const after = await start([['yes', 10]])
      await pass(1000)
      expect([after.tries.length, after.callsOf('meera')]).toEqual([0, press.at])
    })

    it('and not at all once they have thought better of it', async () => {
      const before = await start([])
      before.ready()
      await pass(1000)
      before.forget()
      const after = await start([['yes', 10]])
      await pass(60_000)
      expect([after.tries.length, after.callsOf('meera')]).toEqual([0, null])
    })

    it('goes on counting where it stood, for the same person', async () => {
      const before = await start([])
      const press = before.ready()
      await pass(2000)
      const after = await start([])
      expect([after.halfWay('meera')?.tap, after.halfWay('dev')]).toEqual([press.tap, null])
      // The page counts to the end and sends it. It must not go out a second time by itself.
      await pass(3000)
      after.callForHelp(press)
      await pass(1000)
      expect(after.tries).toEqual([press.tap])
    })

    it('counts from the moment it is sent, because what is heard of after that is what came of it', async () => {
      const { ready, callForHelp, calling } = await start([])
      const press = ready()
      await pass(5000)
      callForHelp(press)
      expect(calling()!.at).toBe(press.at + 5000)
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

  it('is not forgotten when they are signed out in the middle of it: once they are back they hear that nobody was told', async () => {
    const { press, callsOf, tries } = await start([['nothing', 10]])
    const pressed = Date.now()
    press('meera')
    await pass(100)
    callsOf('meera')
    callsOf(null)
    await pass(60_000)
    expect([callsOf('meera'), callsOf('meera'), tries.length]).toEqual([pressed, null, 1])
    // Somebody else who signs in hears nothing about it.
    const other = await start([['nothing', 10]])
    other.press('meera')
    await pass(100)
    other.callsOf(null)
    expect([other.callsOf('dev'), other.callsOf('meera')]).toEqual([null, null])
  })

  it('ends here as well when another window of the same person got it through', async () => {
    const { press, look, tries } = await start([['nothing', 10]])
    press()
    await pass(100)
    const kept = shelf.get('sos-call')!
    told(null, null, 'lang')
    told('another press')
    expect(look()).toBe('nobody told')
    told(null, kept)
    await pass(60_000)
    expect([look(), tries.length]).toEqual([null, 1])
  })

  it('but not when they only held the button in another window and thought better of it there', async () => {
    const { press, look } = await start([['nothing', 10]])
    press()
    await pass(100)
    const kept = shelf.get('sos-call')
    shelf.delete('sos-call')
    told(null, JSON.stringify({ kind: 'other', tap: 'x', at: Date.now(), who: 'meera', sure: false }))
    expect(look()).toBe('nobody told')
    expect(JSON.parse(shelf.get('sos-call')!)).toMatchObject({ tap: JSON.parse(kept!).tap, sure: true })
  })

  describe('pressed in another window of the same browser', () => {
    const theirs = (over: object = {}) => JSON.stringify({ kind: 'medical', tap: 'theirs', at: Date.now(), who: 'meera', sure: true, ...over })
    const put = (text: string | null) => {
      const before = shelf.get('sos-call') ?? null
      if (text) shelf.set('sos-call', text)
      else shelf.delete('sos-call')
      told(text, before)
    }

    it('is none of its business while it gets through from there', async () => {
      const { look, tries } = await start([['yes', 10]])
      put(theirs())
      await pass(4000)
      put(null)
      await pass(60_000)
      expect([look(), tries]).toEqual([null, []])
    })

    it('goes on from here as the same call when it does not, and ends there once it has got through', async () => {
      const { look, tries, shown } = await start([['nothing', 10], ['yes', 10]])
      put(theirs())
      await pass(6900)
      expect([look(), tries]).toEqual([null, []])
      await pass(200)
      expect([look(), tries]).toEqual(['nobody told', ['theirs']])
      await pass(5100)
      expect([look(), tries, shown.length, shelf.has('sos-call')]).toEqual([null, ['theirs', 'theirs'], 1, false])
    })

    it('is there at once when this window is brought to the front, where the clock has hardly run', async () => {
      const { look, tries } = await start([['nothing', 10]])
      shelf.set('sos-call', theirs())
      window.dispatchEvent(new Event('visibilitychange'))
      expect([look(), tries]).toEqual([null, []])
      vi.setSystemTime(Date.now() + 7500)
      window.dispatchEvent(new Event('visibilitychange'))
      await pass(20)
      expect([look(), tries]).toEqual(['nobody told', ['theirs']])
    })

    it('goes out from here when that window was closed before the seconds were over', async () => {
      const { look, tries } = await start([['yes', 10]])
      put(theirs({ sure: false }))
      await pass(3000)
      // What is wrong, said after three seconds: still the same press, and still not sent.
      put(theirs({ sure: false, kind: 'fire', at: Date.now() - 3000 }))
      await pass(5900)
      expect(tries).toEqual([])
      await pass(200)
      expect([look(), tries]).toEqual([null, ['theirs']])
    })

    it('is left alone when it was taken back there, when somebody else pressed it, and while this one has a call of its own', async () => {
      const back = await start([['yes', 10]])
      put(theirs({ sure: false }))
      await pass(2000)
      put(null)
      await pass(60_000)
      expect(back.tries).toEqual([])
      back.close()

      const other = await start([['yes', 10]])
      other.callsOf('dev')
      put(theirs())
      await pass(60_000)
      expect(other.tries).toEqual([])
      other.close()
      shelf.clear()

      const own = await start([['nothing', 10], ['yes', 10]])
      own.press()
      put(theirs())
      await pass(60_000)
      expect(new Set(own.tries).has('theirs')).toBe(false)
    })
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
