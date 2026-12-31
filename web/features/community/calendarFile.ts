import { brand } from '@shared/brand'
import { HOUR, present } from '@shared/time'
import { download } from '@/lib/download'

const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
const safe = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n')
/** The format allows 75 bytes to a line, and one letter can take four. Longer lines carry on after a line break and a space. */
const fold = (s: string) => s.replace(/(.{18})(?=.)/gu, '$1\r\n ')

/** Hands a date to the phone's own calendar, which every phone opens by itself. */
export function saveToCalendar(e: { id: string; title: string; startsAt: Date; endsAt?: Date; place?: string; detail?: string }): void {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${brand.name}//EN`, 'BEGIN:VEVENT',
    `UID:${e.id}@${brand.name.toLowerCase()}`, `DTSTAMP:${utc(new Date(present()))}`, `DTSTART:${utc(e.startsAt)}`, `DTEND:${utc(e.endsAt ?? new Date(e.startsAt.getTime() + 2 * HOUR))}`,
    `SUMMARY:${safe(e.title)}`, e.place && `LOCATION:${safe(e.place)}`, e.detail && `DESCRIPTION:${safe(e.detail)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${safe(e.title)}`, 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
  ]
  download(`${e.title.replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 40).trim() || 'Date'}.ics`, lines.filter(Boolean).map((l) => fold(String(l))).join('\r\n'), 'text/calendar;charset=utf-8')
}
