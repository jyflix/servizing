import { z } from 'zod'
import { addDays } from './time'

/** Field rules shared by server and client, with messages people can act on. */
export const phone = z
  .string()
  .transform((s) => s.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, ''))
  .refine((s) => /^[5-9]\d{9}$/.test(s), 'Enter a 10-digit mobile number.')
export const optionalPhone = z.union([z.literal('').transform(() => ''), phone]).optional()
export const personName = z.string().trim().min(2, 'Enter a name.').max(80, 'That name is too long.')
export const line = (max = 120) => z.string().trim().max(max, `Keep this under ${max} characters.`)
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
  .transform((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .refine((s) => s === '' || (s.length >= 4 && s.length <= 11), 'Check the vehicle number.')
export const money = z.number().int('Enter a whole amount.').positive('Enter an amount.').max(1_00_00_000_00, 'That amount is too large.')

/** `HR26CK4821` to `HR 26 CK 4821` for reading. */
export const fmtVehicle = (s: string): string => s.replace(/^([A-Z]{2})(\d{1,2})([A-Z]{1,3})?(\d{4})$/, (_, a, b, c, d) => [a, b, c, d].filter(Boolean).join(' '))
/** `98xxxxxx21`, for screens that should not show a full number. */
export const maskPhone = (s: string): string => (s.length === 10 ? `${s.slice(0, 2)}xxxxxx${s.slice(8)}` : s)
export const fmtPhone = (s: string): string => (s.length === 10 ? `${s.slice(0, 5)} ${s.slice(5)}` : s)
