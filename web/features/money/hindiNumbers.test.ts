import { expect, it } from 'vitest'
import { hindiInWords } from './hindiNumbers'

it('spells a sum the way a Hindi receipt does', () => {
  expect(hindiInWords(6_050_00)).toBe('छह हज़ार पचास रुपये मात्र')
  expect(hindiInWords(5_832_00)).toBe('पांच हज़ार आठ सौ बत्तीस रुपये मात्र')
  expect(hindiInWords(11_03_519_00)).toBe('ग्यारह लाख तीन हज़ार पांच सौ उन्नीस रुपये मात्र')
  expect(hindiInWords(2_50_00_099_00)).toBe('दो करोड़ पचास लाख निन्यानवे रुपये मात्र')
  expect(hindiInWords(99_50)).toBe('निन्यानवे रुपये पचास पैसे मात्र')
  expect(hindiInWords(50)).toBe('पचास पैसे मात्र')
  expect(hindiInWords(0)).toBe('शून्य रुपये मात्र')
})
