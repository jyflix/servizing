import { beforeEach, describe, expect, it, vi } from 'vitest'

/** A photo weighs as much as the longer side it is made small to, so that a size can be told from what was kept. */
vi.mock('@/lib/files', () => ({ shrink: async (file: Blob, max: number) => new Blob([new Uint8Array(max * weight)], { type: file.type }) }))
let weight = 1

/** The small store of a browser, with a limit of its own. */
class Shelf {
  kept = new Map<string, string>()
  constructor(readonly limit: number) {}
  get length() {
    return this.kept.size
  }
  key = (i: number) => [...this.kept.keys()][i] ?? null
  getItem = (key: string) => this.kept.get(key) ?? null
  removeItem = (key: string) => void this.kept.delete(key)
  setItem = (key: string, value: string) => {
    const used = [...this.kept].reduce((n, [k, v]) => n + (k === key ? 0 : v.length), 0)
    if (used + value.length > this.limit) throw new DOMException('full', 'QuotaExceededError')
    this.kept.set(key, value)
  }
}
let shelf: Shelf
const photo = new Blob([], { type: 'image/jpeg' })
/** As after a reload: only what the phone has kept is there. */
const fresh = async () => {
  vi.resetModules()
  return import('./pictures')
}
beforeEach(() => {
  weight = 1
  shelf = new Shelf(5_000_000)
  vi.stubGlobal('localStorage', shelf)
})

describe('photos without a signal', () => {
  it('are still there after the page was closed, and can be sent as they were', async () => {
    const { name, safe } = await (await fresh()).keepPicture('u/w/oil', photo)
    expect(safe).toBe(true)
    const { pictureOf, asBlob, forgetPicture } = await fresh()
    const blob = asBlob(pictureOf(name)!)
    expect([blob.type, blob.size]).toEqual(['image/jpeg', 900])
    forgetPicture(name)
    expect([pictureOf(name), shelf.length]).toEqual([undefined, 0])
  })
  it('get smaller when there is little room, and last as long as the page when there is none', async () => {
    const { keepPicture, pictureOf } = await fresh()
    // 1.2 letters for a byte or a little more: one of these is most of what pictures may take.
    weight = 1000
    expect((await keepPicture('u/w/a', photo)).safe).toBe(true)
    weight = 700
    const second = await keepPicture('u/w/b', photo)
    expect(second.safe).toBe(true)
    expect(shelf.getItem(second.name)!.length).toBeLessThan(shelf.getItem('snap-u/w/a')!.length / 2)
    const third = await keepPicture('u/w/c', photo)
    expect(third.safe).toBe(false)
    expect([pictureOf(third.name) !== undefined, shelf.getItem(third.name)]).toEqual([true, null])
    expect((await fresh()).pictureOf(third.name)).toBeUndefined()
  })
  it('leave the answers their room, whatever the phone allows', async () => {
    const { keepPicture } = await fresh()
    weight = 100
    for (let i = 0; i < 40; i++) await keepPicture(`u/w/${i}`, photo)
    const taken = [...shelf.kept.values()].reduce((n, v) => n + v.length, 0)
    expect(taken).toBeGreaterThan(1_500_000)
    expect(taken).toBeLessThanOrEqual(1_800_000)
  })
  it('give way to an answer, one by one, and are still in the page', async () => {
    const { keepPicture, makeRoom, pictureOf } = await fresh()
    const kept = [await keepPicture('u/w/a', photo), await keepPicture('u/w/b', photo)]
    expect([makeRoom(), shelf.length, makeRoom(), shelf.length, makeRoom()]).toEqual([true, 1, true, 0, false])
    expect(kept.every((k) => pictureOf(k.name))).toBe(true)
  })
  it('do no harm where nothing may be stored', async () => {
    vi.stubGlobal('localStorage', undefined)
    const { keepPicture, pictureOf, makeRoom, forgetPicture } = await fresh()
    const { name, safe } = await keepPicture('u/w/a', photo)
    expect([safe, pictureOf(name) !== undefined, makeRoom()]).toEqual([false, true, false])
    forgetPicture(name)
    expect(pictureOf(name)).toBeUndefined()
  })
})
