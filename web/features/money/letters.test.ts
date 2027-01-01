import { describe, expect, it } from 'vitest'
import { isLatin, tidy, wrap } from './letters'

describe('what is written on a bill', () => {
  it('keeps to signs that every PDF reader has', () => {
    expect(tidy('₹ 5,801 – “Diwali” fund, society’s share…')).toBe('Rs.\xa05,801 - "Diwali" fund, society\'s share...')
    expect(tidy(' Paid at the desk\r\n\u200bwith a cheque\t')).toBe('Paid at the desk with a cheque')
  })
  it('knows which words those readers have no letters for', () => {
    for (const s of ['Zoë D’Souza', '₹500 – late', '', 'A-101']) expect(isLatin(s)).toBe(true)
    for (const s of ['सुनीता देवी', 'Meera (मीरा)', 'Łukasz']) expect(isLatin(s)).toBe(false)
  })
  it('breaks a long name at its spaces, and a long word between whole letters', () => {
    const widthOf = (s: string) => s.length
    expect(wrap('सुनीता देवी अग्रवाल', 12, widthOf)).toEqual(['सुनीता देवी', 'अग्रवाल'])
    expect(wrap('एक', 12, widthOf)).toEqual(['एक'])
    // `की` and `मी` are two signs each, and one letter.
    expect(wrap('कीमीकी', 3, widthOf)).toEqual(['की', 'मी', 'की'])
    expect(wrap('abcdefgh ij', 3, widthOf)).toEqual(['abc', 'def', 'gh', 'ij'])
    expect(wrap('की', 1, widthOf)).toEqual(['की'])
  })
})
