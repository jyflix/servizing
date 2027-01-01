import { describe, expect, it } from 'vitest'
import { inView, sixDigits } from './inView'

describe('what the camera sees', () => {
  const looks = (...seen: string[][]) => {
    const look = inView()
    return seen.map((s) => look(s) ?? '')
  }
  it('is told once, however long it is held up', () => {
    expect(looks(['a'], ['a'], ['a'], ['a'])).toEqual(['a', '', '', ''])
  })
  it('does not hide what comes after it, or is held beside it', () => {
    expect(looks(['pay'], ['482913'], ['pay'], ['482913'])).toEqual(['pay', '482913', '', ''])
    expect(looks(['pay', '482913'], ['pay', '482913'], ['482913', 'pay'])).toEqual(['pay', '482913', ''])
  })
  it('counts again once it was away for a second, and not after a moment of glare', () => {
    expect(looks(['a'], [], [], [], [], [], ['a'])).toEqual(['a', '', '', '', '', '', ''])
    expect(looks(['a'], [], [], [], [], [], [], ['a'])).toEqual(['a', '', '', '', '', '', '', 'a'])
  })
})

it('takes six digits for a code of ours, and nothing that only has some in it', () => {
  expect(['482913', ' 482 913 ', '482-913'].map(sixDigits)).toEqual(['482913', '482913', '482913'])
  expect(['AWB482913', 'upi://pay?am=4829.13', '4829131', '48291', ''].map(sixDigits)).toEqual([null, null, null, null, null])
})
