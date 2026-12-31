import { z } from 'zod'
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

/** Field rules shared by server and client, with messages people can act on. */
export const phone = z
  .string()
  .max(40, 'Enter a 10-digit mobile number.')
  .transform((s) => s.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, ''))
  .refine((s) => /^[5-9]\d{9}$/.test(s), 'Enter a 10-digit mobile number.')
export const optionalPhone = z.union([z.literal('').transform(() => ''), phone]).optional()
export const personName = text().min(2, 'Enter a name.').max(80, 'That name is too long.')
export const line = (max = 120) => text().max(max, `Keep this under ${max} characters.`)
export const need = (what: string, max = 120) => line(max).min(1, `Enter ${what}.`)
/** A day that exists: the pattern alone would let the 30th of February through. */
export const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Pick a date.', abort: true })
  .refine((d) => addDays(d, 0) === d, 'Pick a date.')
export const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Pick a time.')
export const pin = z.string().regex(/^\d{4}$/, 'Use four digits.')
export const id = z.string().min(3).max(60)
/** Indian plates and old formats alike: letters, digits, spaces and dashes. */
export const vehicleNo = z
  .string()
  .max(40, 'Check the vehicle number.')
  .transform((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .refine((s) => s === '' || (s.length >= 4 && s.length <= 11), 'Check the vehicle number.')
export const money = z.number().int('Enter a whole amount.').positive('Enter an amount.').max(1_00_00_000_00, 'That amount is too large.')

export { fmtPhone, fmtVehicle, maskPhone } from './format'
