import { describe, expect, it } from 'vitest'
import { asTyped, paiseIn, rupeesIn } from './amount'

/** Types one key after the other, the way the field sees it: each time what stands there already, and one more sign. */
const type = (keys: string) => [...keys].reduce((text, key) => asTyped(text + key), '')

describe('a sum of money, typed key by key', () => {
  it('keeps the point while nothing stands behind it', () => {
    expect([type('1250.'), type('1250.5'), type('1250.50')]).toEqual(['1250.', '1250.5', '1250.50'])
    expect([type('1250.'), type('1250.5'), type('1250.50')].map(paiseIn)).toEqual([125000, 125050, 125050])
  })
  it('takes it as it stands on a slip', () => {
    expect(asTyped('₹1,25,050.00')).toBe('125050.00')
    expect(asTyped('Rs 1,250/-')).toBe('1250')
  })
  it('has one point and two places', () => {
    expect([type('12.345'), type('1.2.3'), type('.5'), type('.')]).toEqual(['12.34', '1.23', '.5', '.'])
    expect([paiseIn('.5'), paiseIn('.'), paiseIn('')]).toEqual([50, null, null])
  })
  it('shows a sum that is known already the way it is written', () => {
    expect([125050, 125000, 5, 0, null].map(rupeesIn)).toEqual(['1250.50', '1250', '0.05', '0', ''])
  })
})
