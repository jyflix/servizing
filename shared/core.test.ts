import { describe, expect, it } from 'vitest'
import { clip } from './format'
import * as f from './forms'
import { newId, numericCode, secretToken, sha256 } from './ids'
import { percent, rupees, rupeesInWords, rupeesShort, share } from './money'
import { addDays, addMonths, atTime, dayPart, daysBetween, daysInMonth, financialYear, fmtAgo, fmtDayName, fmtDuration, fmtTime, istDay, istMinutes, startOfDay } from './time'

describe('IST time', () => {
  it('puts late-evening UTC on the next Indian day', () => {
    expect(istDay(new Date('2026-12-31T18:29:59Z'))).toBe('2026-12-31')
    expect(istDay(new Date('2026-12-31T18:30:00Z'))).toBe('2027-01-01')
  })
  it('round-trips day boundaries and wall-clock times', () => {
    expect(startOfDay('2026-03-01').toISOString()).toBe('2026-02-28T18:30:00.000Z')
    expect(istMinutes(atTime('2026-03-01', '16:45'))).toBe(16 * 60 + 45)
    expect(fmtTime(atTime('2026-03-01', '00:05'))).toBe('12:05 am')
    expect(fmtTime(atTime('2026-03-01', '12:00'))).toBe('12:00 pm')
  })
  it('moves by days and months across years and leap days', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addMonths('2026-11', 3)).toBe('2027-02')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(daysInMonth('2028-02')).toBe(29)
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3)
  })
  it('comes back to where it started from every day of eight years', () => {
    for (let i = 0; i < 3000; i++) {
      const day = addDays('2023-01-01', i)
      const n = ((i * 37) % 800) - 400
      expect(addDays(addDays(day, n), -n)).toBe(day)
      expect(daysBetween(day, addDays(day, n))).toBe(n)
      expect([istDay(startOfDay(day)), istDay(startOfDay(day).getTime() - 1)]).toEqual([day, addDays(day, -1)])
      const month = day.slice(0, 7)
      expect(addMonths(addMonths(month, n), -n)).toBe(month)
      expect(addDays(`${month}-01`, daysInMonth(month))).toBe(`${addMonths(month, 1)}-01`)
    }
  })
  it('names days and lengths the way people say them', () => {
    const now = atTime('2026-12-31', '10:00')
    expect(fmtDayName(atTime('2026-12-30', '23:59'), now)).toBe('Yesterday')
    expect(fmtDayName('2027-01-01', now)).toBe('Tomorrow')
    expect(fmtAgo(new Date(now.getTime() - 4 * 60_000), now)).toBe('4 min ago')
    expect(fmtDuration(200 * 60_000)).toBe('3 h 20 min')
    expect(fmtDuration(52 * 3_600_000)).toBe('2 days 4 h')
    expect([59_400, 59_600, 59.4 * 60_000, 59.6 * 60_000].map((ms) => fmtDuration(ms))).toEqual(['59 sec', '1 min', '59 min', '1 h'])
    expect([59.4, 59.6].map((m) => fmtAgo(new Date(now.getTime() - m * 60_000), now))).toEqual(['59 min ago', '1 h ago'])
  })
  it('knows the Indian financial year', () => {
    expect(financialYear('2026-12-31')).toBe('26-27')
    expect(financialYear('2027-03-31')).toBe('26-27')
    expect(financialYear('2027-04-01')).toBe('27-28')
  })
  it('splits the day for the sky', () => {
    expect(dayPart(atTime('2026-12-31', '06:30'))).toBe('dawn')
    expect(dayPart(atTime('2026-12-31', '13:00'))).toBe('day')
    expect(dayPart(atTime('2026-12-31', '18:00'))).toBe('dusk')
    expect(dayPart(atTime('2026-12-31', '23:00'))).toBe('night')
  })
})

describe('money', () => {
  it('uses Indian grouping and only shows paise when there are some', () => {
    expect(rupees(1234567_00)).toBe('₹12,34,567')
    expect(rupees(12480_50)).toBe('₹12,480.50')
    expect(rupees(-500_00)).toBe('−₹500')
  })
  it('shortens to lakh and crore', () => {
    expect(rupeesShort(4_20_000_00)).toBe('₹4.2 L')
    expect(rupeesShort(1_35_00_000_00)).toBe('₹1.35 Cr')
    expect(rupeesShort(9_950_00)).toBe('₹9,950')
    expect(rupeesShort(20_00_000_00)).toBe('₹20 L')
    expect(rupeesShort(10_000_00)).toBe('₹10K')
    expect([99_949, 99_950, 99_94_999, 99_95_000].map((r) => rupeesShort(r * 100))).toEqual(['₹99.9K', '₹1 L', '₹99.9 L', '₹1 Cr'])
  })
  it('says 100% and 0% only when they are exactly true', () => {
    expect([share(0, 0), share(2, 3), share(299, 300), share(1, 300), share(3, 3), share(0, 3)]).toEqual([null, 67, 99, 1, 100, 0])
    expect([percent(299, 300), percent(1, 300), percent(300, 300), percent(0, 0)]).toEqual(['99%', '1%', '100%', '0%'])
  })
  it('writes amounts in words for receipts', () => {
    expect(rupeesInWords(4250_00)).toBe('Rupees Four Thousand Two Hundred Fifty only')
    expect(rupeesInWords(1_05_019_50)).toBe('Rupees One Lakh Five Thousand Nineteen and Fifty Paise only')
    expect(rupeesInWords(0)).toBe('Rupees Zero only')
  })
})

describe('ids', () => {
  it('makes unique, prefixed, time-ordered ids', () => {
    const ids = new Set(Array.from({ length: 5000 }, () => newId('tkt')))
    expect(ids.size).toBe(5000)
    expect([...ids][0]).toMatch(/^tkt_[0-9a-z]{18}$/)
  })
  it('makes codes with a fixed length and no leading zero', () => {
    for (let i = 0; i < 500; i++) expect(numericCode(6)).toMatch(/^[1-9]\d{5}$/)
  })
  it('hashes tokens', async () => {
    expect(secretToken()).toHaveLength(32)
    expect(await sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('what people type', () => {
  it('keeps of a name only what can be seen', () => {
    expect(f.personName.parse('  Kavya Rao ')).toBe('Kavya Rao')
    // Blanks of no width, and the sign that turns the text after it around: a name could look empty, or like somebody else's.
    expect(f.personName.safeParse('\u200B\u2060\uFEFF').success).toBe(false)
    // So are the fillers of other scripts, a blank in braille, and joiners with nothing to join.
    for (const blank of ['\u3164', '\uFFA0', '\u115F', '\u2800', '\u180E', '\u034F', '\uFE0F', '\u200D', '\u200C', '\u{E0041}', '\u00A0', '\u3000']) expect(f.personName.safeParse(blank.repeat(3)).success, blank.codePointAt(0)!.toString(16)).toBe(false)
    expect(f.personName.parse('Raju\u3164 Kumar')).toBe('Raju Kumar')
    expect(f.line(20).parse('With love \u2764\uFE0F')).toBe('With love \u2764\uFE0F')
    expect(f.personName.parse('Raju\u202E Kumar\u200B')).toBe('Raju Kumar')
    // Hindi needs its joiner to write some letters.
    expect(f.personName.parse('क्\u200Dषमा')).toBe('क्\u200Dषमा')
  })
  it('keeps the lines of a longer text', () => {
    expect(f.line(40).parse('Ring twice.\nThen\u200B wait.')).toBe('Ring twice.\nThen wait.')
    expect(f.line(10).safeParse('x'.repeat(11)).success).toBe(false)
  })
  it('cuts a long text between two words', () => {
    expect(clip('Water is off.', 40)).toBe('Water is off.')
    expect(clip('Tea at ten. Bring your questions and a chair.', 28)).toBe('Tea at ten. Bring your…')
    expect(clip('Tea at ten. Bring your questions and a chair.', 12)).toBe('Tea at ten…')
    expect(clip('a'.repeat(50), 10)).toBe(`${'a'.repeat(9)}…`)
    for (let n = 2; n < 46; n++) expect(clip('Tea at ten. Bring your questions and a chair.', n).length).toBeLessThanOrEqual(n)
  })
  it('reads a phone number however it is written, within reason', () => {
    expect(['98765 43210', '+91 98765-43210', '09876543210'].map((s) => f.phone.parse(s))).toEqual(['9876543210', '9876543210', '9876543210'])
    for (const s of ['12345', '1234567890', `9876543210${' '.repeat(100)}`]) expect(f.phone.safeParse(s).success, s).toBe(false)
  })
})
