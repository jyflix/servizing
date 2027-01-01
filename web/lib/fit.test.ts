import { expect, it } from 'vitest'
import { fit } from './fit'

it('makes letters smaller for the longest word, and leaves short ones alone', () => {
  const size = (text: string) => Number(/, (.*)cqi/.exec(fit(text, 2.125).fontSize)![1])
  expect(fit('Rohit', 2.125).fontSize).toMatch(/^min\(2\.125rem, /)
  // A line of 300 pixels has room for 45 pixels high letters here, far more than the 34 that are asked for.
  expect(size('Rohit') * 3).toBeGreaterThan(34)
  expect(size('Venkatasubramanian Iyer') * 3).toBeLessThan(25)
  expect(size('Iyer Venkatasubramanian')).toBe(size('Venkatasubramanian'))
  expect(size('SOS')).toBeLessThan(size('sos'))
  // Nine characters in the text, and only five of them beside each other.
  expect(size('एम्बुलेंस')).toBeGreaterThan(size('ambulance') * 1.4)
})
