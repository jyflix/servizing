import { z } from 'zod'
import { say } from './say'
import { addDays } from './time'

/**
 * Signs nobody can see: control characters, fillers and blanks of no width, and the ones that turn the text after them around.
 * With them a name can look empty, or like somebody else's. The two joiners that Hindi needs are left alone, and so is the sign
 * that gives an emoji its colour.
 */
const UNSEEN = /(?!\u200C|\u200D|\uFE0F)[\p{Cc}\p{Default_Ignorable_Code_Point}\u2800]/gu
const ONLY_JOINERS = /^(?:\s|\u200C|\u200D|\uFE0F)*$/
/** The same text with only what can be seen, and its line breaks. Joiners with nothing to join are nothing. */
export const visible = (s: string): string => {
  const seen = s.replace(UNSEEN, (c) => (c === '\n' || c === '\t' ? c : ''))
  return ONLY_JOINERS.test(seen) ? '' : seen
}
const text = () => z.string().overwrite(visible).trim()

/** Field rules shared by server and client, with messages people can act on in both languages. */
export const phone = z
  .string()
  .max(40, say('Enter a 10-digit mobile number.', '10 अंकों का मोबाइल नंबर लिखें।'))
  .transform((s) => s.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, ''))
  .refine((s) => /^[5-9]\d{9}$/.test(s), say('Enter a 10-digit mobile number.', '10 अंकों का मोबाइल नंबर लिखें।'))
export const optionalPhone = z.union([z.literal('').transform(() => ''), phone]).optional()
export const personName = text().min(2, say('Enter a name.', 'नाम लिखें।')).max(80, say('That name is too long.', 'यह नाम बहुत लंबा है।'))
export const line = (max = 120) => text().max(max, say(`Keep this under ${max} characters.`, `इसे ${max} अक्षरों से छोटा रखें।`))
/** `need('the reason', 'कारण लिखें।')`: the English goes after "Enter", the Hindi is the whole sentence. */
export const need = (what: string, hi: string | number = 120, max = typeof hi === 'number' ? hi : 120) => line(max).min(1, typeof hi === 'number' ? `Enter ${what}.` : say(`Enter ${what}.`, hi))
/** A day that exists: the pattern alone would let the 30th of February through. */
export const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: say('Pick a date.', 'तारीख चुनें।'), abort: true })
  .refine((d) => addDays(d, 0) === d, say('Pick a date.', 'तारीख चुनें।'))
export const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, say('Pick a time.', 'समय चुनें।'))
export const pin = z.string().regex(/^\d{4}$/, say('Use four digits.', 'चार अंक डालें।'))
export const id = z.string().min(3).max(60)
/** Indian plates and old formats alike: letters, digits, spaces and dashes. */
export const vehicleNo = z
  .string()
  .max(40, say('Check the vehicle number.', 'गाड़ी नंबर फिर से देखें।'))
  .transform((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .refine((s) => s === '' || (s.length >= 4 && s.length <= 11), say('Check the vehicle number.', 'गाड़ी नंबर फिर से देखें।'))
export const money = z.number().int(say('Enter a whole amount.', 'पूरी रकम लिखें।')).positive(say('Enter an amount.', 'रकम लिखें।')).max(1_00_00_000_00, say('That amount is too large.', 'यह रकम बहुत बड़ी है।'))

export { fmtPhone, fmtVehicle, maskPhone } from './format'
