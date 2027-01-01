import { describe, expect, it } from 'vitest'
import { MINUTE } from '@shared/time'
import type { VisitStatus } from '@shared/visits'
import { answer, inList, isNews, isOpen, NEWS_MS, saidYes } from './news'

const now = new Date('2027-01-01T12:00:00Z')
const ago = (ms: number) => new Date(now.getTime() - ms)
const visit = (status: VisitStatus, decided = 5_000, decidedVia: 'app' | 'call' | 'pass' | null = 'app') => ({ id: 'vis_1', status, decidedAt: status === 'waiting' ? null : ago(decided), decidedVia: status === 'waiting' ? null : decidedVia })
/** `had`: how it stood on this phone's last board. `read`: what was read here before the page was loaded again. */
const news = (v: ReturnType<typeof visit>, had?: VisitStatus, ...read: string[]) => isNews(v, { had, read: (key) => read.includes(key), now })
const late = NEWS_MS + MINUTE

describe('what a flat says', () => {
  it('is news at the gate when it has just been said, whether this phone has seen the question or not', () => {
    for (const said of ['approved', 'denied', 'leave_at_gate'] as const) {
      expect(news(visit(said), 'waiting')).toBe(true)
      expect(news(visit(said), 'no_reply')).toBe(true)
      expect(news(visit(said))).toBe(true)
    }
    expect(news(visit('waiting'))).toBe(false)
    expect(news(visit('inside'), 'approved')).toBe(false)
  })

  it('is no news a second time', () => {
    expect(news(visit('approved'), 'approved')).toBe(false)
    expect(news(visit('approved'), undefined, saidYes('vis_1'))).toBe(false)
    expect(news(visit('denied'), undefined, answer({ id: 'vis_1', status: 'denied' }))).toBe(false)
    // Dealt with from the list, where nobody reads a screen.
    expect(news(visit('denied'), undefined, 'vis_1')).toBe(false)
  })

  it('fills no screen of a phone that wakes up long after it', () => {
    expect(news(visit('approved', late))).toBe(false)
    expect(news(visit('denied', late))).toBe(false)
    // The phone has waited for it all the time: the line was dead.
    expect(news(visit('denied', late), 'waiting')).toBe(true)
  })

  it('is news however late where a no takes back a yes that was read here, also after the page was loaded again', () => {
    expect(news(visit('denied'), 'approved')).toBe(true)
    expect(news(visit('denied', late), 'approved')).toBe(true)
    expect(news(visit('denied', late), undefined, saidYes('vis_1'))).toBe(true)
    expect(news(visit('denied', late), undefined, saidYes('vis_1'), answer({ id: 'vis_1', status: 'denied' }))).toBe(false)
  })

  it('on the phone is known to the guard who typed it in, and a no after a yes is for everybody else', () => {
    expect(news(visit('approved', 5_000, 'call'), 'waiting')).toBe(false)
    expect(news(visit('denied', 5_000, 'call'), 'waiting')).toBe(false)
    expect(news(visit('denied', 5_000, 'call'), 'approved')).toBe(true)
    expect(news(visit('denied', 5_000, 'call'), 'approved', answer({ id: 'vis_1', status: 'denied' }))).toBe(false)
    // A pass opens the gate, and nobody is asked.
    expect(news(visit('leave_at_gate', 5_000, 'pass'))).toBe(false)
  })
})

describe('the list at the barrier', () => {
  const shown = (v: ReturnType<typeof visit>, ...read: string[]) => inList(v, { read: (key) => read.includes(key), now })

  it('lets go of a refusal after a while, and at once of what was dealt with', () => {
    expect(shown(visit('denied'))).toBe(true)
    expect(shown(visit('denied', late))).toBe(false)
    expect(shown(visit('denied'), 'vis_1')).toBe(false)
    expect(shown(visit('approved', late))).toBe(true)
  })

  it('keeps the refusal of somebody who was told here to go in', () => {
    expect(shown(visit('denied', late), saidYes('vis_1'))).toBe(true)
    expect(shown(visit('denied', late), saidYes('vis_1'), 'vis_1')).toBe(false)
  })
})

it('is asked for again every few seconds while an answer can still come or change', () => {
  expect([visit('waiting'), visit('no_reply'), visit('approved'), visit('approved', late), visit('denied')].map((v) => isOpen(v, now))).toEqual([true, true, true, false, false])
})
