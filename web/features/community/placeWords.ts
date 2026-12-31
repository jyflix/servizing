import { plural, rupees } from '@shared/money'
import { fmtClock, minutesOf } from '@shared/time'
import { lengthWords, type Place } from './words'

export type Terms = Pick<Place, 'opensAt' | 'closesAt' | 'slotMinutes' | 'capacity' | 'shared' | 'pricePaise' | 'weeklyLimit' | 'advanceDays' | 'needsApproval'>
const english = (en: string) => en

/** All the terms of a place as two or three sentences, so whoever sets them can hear how they sound together. */
export function inWords(a: Terms): string {
  const opens = minutesOf(a.opensAt)
  const closes = minutesOf(a.closesAt)
  const allDay = a.opensAt === '00:00' && a.closesAt === '23:59'
  const midnight = a.closesAt === '23:59' || a.closesAt === '00:00'
  const length = lengthWords(a.slotMinutes, english)
  return [
    allDay ? 'Open all day and night.' : `Open from ${fmtClock(opens)} to ${midnight ? 'midnight' : `${fmtClock(closes)}${closes <= opens ? ' the next day' : ''}`}.`,
    a.shared ? `People share it, up to ${a.capacity} at a time, for ${length} each.` : a.capacity === 1 ? `One flat has it to itself for ${length}.` : `${a.capacity} flats can have one each at the same time, for ${length}.`,
    a.pricePaise ? `It costs ${rupees(a.pricePaise)} a time, and goes on the flat’s next bill.` : 'It is free.',
    `A flat can book ${a.weeklyLimit ? `${a.weeklyLimit === 1 ? 'once' : a.weeklyLimit === 2 ? 'twice' : `${a.weeklyLimit} times`} a week` : 'as often as it likes'}, ${a.advanceDays ? `up to ${plural(a.advanceDays, 'day')} ahead` : 'on the day itself only'}.`,
    a.needsApproval ? 'The office says yes or no to each one.' : 'It is confirmed at once.',
  ].join(' ')
}

/** Why these terms cannot be saved, or null. */
export function wrongWith(a: Terms & { name: string }): string | null {
  const opens = minutesOf(a.opensAt || '00:00')
  const closes = a.closesAt === '23:59' ? 1440 : minutesOf(a.closesAt || '00:00')
  const open = closes > opens ? closes - opens : closes + 1440 - opens
  if (!a.name.trim()) return 'Give it a name'
  if (!a.opensAt || !a.closesAt) return 'Set the hours'
  if (!a.capacity || a.capacity < 1) return 'Say how many it can take'
  if (a.slotMinutes < 1380 && a.slotMinutes > open) return 'One booking is longer than the hours'
  return null
}
