import { CalendarStar, Megaphone, UsersThree, WarningOctagon, Wrench, type Icon } from '@phosphor-icons/react'
import { plural } from '@shared/money'
import { atTime, endOfDay, fmtDate, fmtTime, istDay } from '@shared/time'
import type { In } from '@/lib/api'
import type { Society } from './measures'

type Send = In['org']['broadcast']
export type Kind = Send['kind']
export type Audience = NonNullable<Send['audience']>

export const noticeKinds: Record<Kind, { label: string; icon: Icon; about: string }> = {
  general: { label: 'News', icon: Megaphone, about: 'Waits quietly on their notice board and in their messages.' },
  maintenance: { label: 'Works', icon: Wrench, about: 'For repairs, shut-downs and anything that will be in the way.' },
  urgent: { label: 'Urgent', icon: WarningOctagon, about: 'Rings on every phone, even those that have muted notices. For danger, water and power.' },
  event: { label: 'Event', icon: CalendarStar, about: 'Has a day, a time and a place, and comes down by itself the same night.' },
  meeting: { label: 'Meeting', icon: UsersThree, about: 'Has a day, a time and a place, and comes down by itself the same night.' },
}
export const audiences: Record<Audience, { label: string; who: string }> = {
  residents: { label: 'Residents', who: 'everyone who lives or owns there' },
  owners: { label: 'Owners', who: 'the owners' },
  tenants: { label: 'Tenants', who: 'the tenants' },
  staff: { label: 'Staff', who: 'the staff' },
  everyone: { label: 'Everyone', who: 'residents and staff' },
}

export interface Message {
  to: string[]
  audience: Audience
  kind: Kind
  title: string
  body: string
  day: string
  time: string
  venue: string
  rsvp: boolean
  needsAck: boolean
  pinned: boolean
  /** The last day it stays up. Blank keeps it up. */
  until: string
  file: { id: string; name: string } | null
}
export const empty = (to: string[]): Message => ({ to, audience: 'residents', kind: 'general', title: '', body: '', day: '', time: '', venue: '', rsvp: false, needsAck: false, pinned: false, until: '', file: null })
export const dated = (m: Message): boolean => m.kind === 'event' || m.kind === 'meeting'
export const startOf = (m: Message): Date | null => (dated(m) && m.day && m.time ? atTime(m.day, m.time) : null)
export const whenWords = (at: Date): string => `${fmtDate(at, { weekday: true })}, ${fmtTime(at)}`

/** What stands in the way of sending it, field by field. */
export function missing(m: Message, now: number): Partial<Record<'to' | 'title' | 'body' | 'day' | 'until', string>> {
  const at = startOf(m)
  return {
    ...(!m.to.length && { to: 'Choose at least one society.' }),
    ...(!m.title.trim() && { title: 'Give it a title. It is the first thing people read.' }),
    ...(!m.body.trim() && { body: 'Write the message.' }),
    ...(dated(m) && (!at ? { day: 'Choose the day and the time it starts.' } : at.getTime() <= now ? { day: 'That time has already passed.' } : {})),
    ...(m.until && (m.until < istDay(now) ? { until: 'Choose a day that is still ahead.' } : at && endOfDay(m.until) < at ? { until: 'It would come down before it starts.' } : {})),
  }
}

export const inputOf = (m: Message, every: boolean): Send => ({
  everySociety: every, societyIds: every ? [] : m.to, kind: m.kind, title: m.title.trim(), body: m.body.trim(), audience: m.audience, pinned: m.pinned, needsAck: m.needsAck,
  startsAt: startOf(m) ?? undefined, venue: dated(m) ? m.venue.trim() : '', rsvp: dated(m) && m.rsvp, fileId: m.file?.id, expiresAt: m.until ? endOfDay(m.until) : undefined,
})

/** `every society`, `Neem Grove and Champa Vihar`, `5 societies` */
export function placesOf(ids: readonly string[], all: readonly Society[]): string {
  if (ids.length === all.length && all.length > 1) return 'every society'
  const names = all.filter((s) => ids.includes(s.id)).map((s) => s.name)
  return names.length <= 2 ? names.join(' and ') : plural(names.length, 'society', 'societies')
}
