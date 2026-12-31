import { TRPCClientError } from '@trpc/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** What the phone has kept, and what the network does. The uploads are the real ones: how they fail is what this is about. */
let kept: Map<string, string>
let network: () => Promise<Response>
beforeEach(() => {
  kept = new Map([['check-ramesh/w1', JSON.stringify({ given: { oil: { value: 1.2 }, bell: { ok: true } }, note: '', shot: null })]])
  vi.stubGlobal('localStorage', { get length() { return kept.size }, key: (i: number) => [...kept.keys()][i] ?? null, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) })
  vi.stubGlobal('fetch', () => network())
  vi.stubGlobal('createImageBitmap', async () => ({ width: 40, height: 30, close: () => {} }))
  vi.stubGlobal('document', { documentElement: { lang: 'en' }, createElement: () => ({ getContext: () => ({ drawImage: () => {} }), toBlob: (done: (b: Blob) => void) => done(new Blob(['small'], { type: 'image/jpeg' })) }) })
  vi.resetModules()
})
const KEY = 'check-ramesh/w1'
const SNAP = 'snap-ramesh/w1/oil'
const photo = new Blob(['large'], { type: 'image/jpeg' })
const dead = () => Promise.reject(new TypeError('Failed to fetch'))
const up = async () => Response.json({ id: 'fil_1' })

/** The page as it is after opening it, and a server that takes in whatever arrives. */
async function open(finish: () => Promise<unknown> = async () => ({})) {
  const { takePhoto, handOnce } = await import('./answers')
  const finishWork = vi.fn<(input: { results: { id: string; photoId?: string }[] }) => Promise<unknown>>(finish)
  const client = { assets: { finishWork: { mutate: finishWork } } } as unknown as Parameters<typeof handOnce>[0]
  return { takePhoto, handIn: () => handOnce(client, 'ramesh', 'w1', undefined, 'tap'), finishWork, pictures: () => finishWork.mock.calls.at(-1)![0].results.map((r) => [r.id, r.photoId]) }
}

describe('a check with a photo', () => {
  it('waits for a signal with its photo, however often it is tried, and then goes in with it', async () => {
    network = dead
    const { takePhoto, handIn, finishWork, pictures } = await open()
    await takePhoto(KEY, 'oil', photo)
    expect(JSON.parse(kept.get(KEY)!).given.oil).toEqual({ value: 1.2, shot: { kept: SNAP, loose: false } })
    for (let i = 0; i < 5; i++) expect(await handIn()).toBe('kept')
    expect([finishWork.mock.calls.length, kept.has(SNAP)]).toEqual([0, true])
    network = up
    expect(await handIn()).toBe('in')
    expect(pictures()).toEqual([['oil', 'fil_1'], ['bell', undefined]])
    expect([...kept.keys()]).toEqual([])
  })
  it('is not held back for ever by a photo the server will not have, and keeps it until the answers have arrived', async () => {
    network = async () => new Response('<h1>502</h1>', { status: 502 })
    let server = () => Promise.reject<unknown>(new TRPCClientError('Failed to fetch'))
    const { takePhoto, handIn, finishWork, pictures } = await open(() => server())
    await takePhoto(KEY, 'oil', photo)
    expect([await handIn(), await handIn(), finishWork.mock.calls.length]).toEqual(['kept', 'kept', 0])
    // Nobody is there at all: then it was not the photo, and nothing is given up.
    expect([await handIn(), await handIn(), kept.has(SNAP)]).toEqual(['kept', 'kept', true])
    server = async () => ({})
    expect(await handIn()).toBe('in')
    expect(pictures()).toEqual([['oil', undefined], ['bell', undefined]])
    expect([...kept.keys()]).toEqual([])
  })
})
