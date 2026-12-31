import { beforeEach, describe, expect, it, vi } from 'vitest'
import { now, setClock } from './clock'

const TRUE = Date.UTC(2026, 11, 31, 10, 0, 0)
/** One question and its answer, on a phone that is `off` ms wrong. */
function ask(off: number, { took = 300, at = TRUE } = {}) {
  vi.setSystemTime(at + off)
  const asked = Date.now()
  vi.setSystemTime(at + off + took)
  setClock(new Date(Math.floor((at + took / 2) / 1000) * 1000).toUTCString(), asked)
}

describe('the clock', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    ask(0)
  })

  it('leaves a phone that is right alone', () => {
    for (const ms of [0, 250, 600, 999]) {
      ask(ms / 4, { at: TRUE + ms })
      expect(now()).toBe(Date.now())
    }
  })

  it.each([-3 * 3600_000, -90_000, 90_000, 5 * 60_000])('puts a phone right that is %i ms off', (off) => {
    ask(off)
    expect(Math.abs(now() - (TRUE + 300))).toBeLessThan(1100)
  })

  it('does not jump about between answers', () => {
    ask(90_000)
    const first = now() - Date.now()
    for (let i = 1; i < 20; i++) {
      ask(90_000, { at: TRUE + i * 1370, took: 80 + i * 60 })
      expect(now() - Date.now()).toBe(first)
    }
  })

  it('follows when somebody sets the phone right', () => {
    ask(5 * 60_000)
    ask(0, { at: TRUE + 60_000 })
    expect(Math.abs(now() - (TRUE + 60_300))).toBeLessThan(1100)
  })

  it('ignores an answer that took long, or one without a time', () => {
    ask(60_000, { took: 20_000 })
    expect(now()).toBe(Date.now())
    setClock(null, Date.now())
    setClock('soon', Date.now())
    expect(now()).toBe(Date.now())
  })
})
