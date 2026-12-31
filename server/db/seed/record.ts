import { expenseLabels } from '@shared/billing'
import { HANDOVER_STAGES } from '@shared/catalog'
import { fmtSpan } from '@shared/duty'
import { plural, rupees } from '@shared/money'
import { PERMIT_KINDS } from '@shared/security'
import { fmtDate, fmtTime, daysBetween } from '@shared/time'
import { ORG_ID, type Soc } from './people'

const HANDOVER_STEPS = HANDOVER_STAGES.flatMap((s) => s.steps.map((x) => ({ id: x.id as string, label: x.label })))

/**
 * The audit trail of what the office decided, in the words the app itself writes. It is read off the finished rows, so it
 * always agrees with them. The gate, the money and the crew write down their own as they go.
 */
export function keepRecord(soc: Soc): void {
  const { rows, clock, p } = soc
  const here = <R extends { societyId?: string | null }>(list: R[]) => list.filter((r) => r.societyId === soc.id)
  const staff = new Map(soc.staff.map((w) => [w.userId, w]))
  const unit = new Map(soc.flats.map((u) => [u.id, u.label]))
  const person = new Map(soc.flats.flatMap((u) => u.people.flatMap((x) => (x.userId ? [[x.userId, x.name] as const] : []))))
  const write = (at: Date | null | undefined, userId: string | null | undefined, action: string, entity: string, id: string, words: (name: string) => string) => {
    const by = staff.get(userId ?? '')
    if (at && by) soc.audit(at, by, action, entity, id, words(by.name))
  }

  const head = rows.users.find((u) => u.id === 'usr_leena')!
  const society = rows.societies.find((s) => s.id === soc.id)!
  const setUp = (at: Date, action: string, summary: string) => rows.auditLog.push({ id: soc.newId('aud'), orgId: ORG_ID, societyId: soc.id, actorId: head.id, actorRole: 'hq', action, entity: 'society', entityId: soc.id, summary, createdAt: at })
  setUp(society.createdAt!, 'society.create', `${head.name} set up ${p.name} in ${p.city} with ${plural(p.towers.length, 'tower')} and ${plural(soc.flats.length, 'flat')}`)
  if (society.liveOn) setUp(clock.at(daysBetween(clock.today, society.liveOn), '10:05'), 'society.live', `${head.name} took ${p.name} live`)

  for (const n of here(rows.notices)) write(n.createdAt, n.createdBy, 'notice.publish', 'notice', n.id, (name) => `${name} published "${n.title}" for ${n.audience ?? 'residents'}${n.towerId ? ` in tower ${n.towerId.slice(-1).toUpperCase()}` : ''}`)
  for (const doc of here(rows.documents)) write(doc.createdAt, doc.createdBy, 'document.add', 'document', doc.id, (name) => `${name} added the document "${doc.title}" for ${doc.audience ?? 'residents'}`)
  for (const e of here(rows.expenses)) {
    if (e.on < clock.day(-45)) continue
    const what = `${rupees(e.amountPaise)} for ${e.title}`
    write(e.createdAt, e.createdBy, 'expense.add', 'expense', e.id, (name) => `${name} added ${what} (${expenseLabels[e.category]})`)
    if (e.status === 'rejected') write(e.decidedAt, e.decidedBy, 'expense.reject', 'expense', e.id, (name) => `${name} did not approve ${what}: ${e.note!.replace('Not approved: ', '')}`)
    else write(e.decidedAt, e.decidedBy, 'expense.approve', 'expense', e.id, (name) => `${name} approved ${what}`)
  }
  const places = new Map(rows.amenities.map((a) => [a.id, a.name]))
  for (const b of here(rows.bookings))
    if (b.status === 'confirmed') write(clock.at(clock.offset(b.createdAt!) + 1, 615), b.decidedBy, 'booking.confirm', 'booking', b.id, (name) => `${name} confirmed ${unit.get(b.unitId)}'s booking of ${places.get(b.amenityId)} on ${fmtDate(b.startsAt, { weekday: true, year: false })}, ${fmtTime(b.startsAt)} to ${fmtTime(b.endsAt)}`)
  for (const w of here(rows.permits)) write(w.decidedAt, w.decidedBy, w.status === 'rejected' ? 'permit.reject' : 'permit.approve', 'permit', w.id, (name) => `${name} ${w.status === 'rejected' ? 'did not approve' : 'approved'} ${PERMIT_KINDS[w.kind].en.toLowerCase()} for ${unit.get(w.unitId)}, ${fmtSpan(w.fromDay, w.toDay)}${w.decisionNote ? `: ${w.decisionNote}` : ''}`)
  for (const x of here(rows.pulses)) write(x.followedUpAt, x.followedUpBy, 'pulse.followup', 'pulse', x.id, (name) => `${name} called ${person.get(x.userId)} back about a score of ${x.score} out of 10${x.followUpNote ? `: ${x.followUpNote}` : ''}`)
  for (const a of here(rows.sosAlerts)) {
    const what = `${a.drill ? 'a practice SOS' : 'an SOS'} (${a.kind}) at ${unit.get(a.unitId ?? '') ?? 'the main gate'}`
    write(a.ackAt, a.ackBy, 'care.ack', 'sos', a.id, (name) => `${name} answered ${what} in ${Math.round((a.ackAt!.getTime() - a.createdAt!.getTime()) / 1000)} seconds`)
    write(a.endedAt, a.endedBy, 'care.resolve', 'sos', a.id, (name) => `${name} closed ${what}${a.status === 'false_alarm' ? ' as a false alarm' : ''}: ${a.outcome}`)
  }
  const desk = soc.office('helpdesk')
  for (const [i, h] of here(rows.handovers).entries())
    for (const { id, label } of HANDOVER_STEPS) {
      const day = h.steps?.[id] ? daysBetween(clock.today, h.steps[id]) : null
      if (day === null || day < -7) continue
      const at = clock.at(day, 610 + ((i * 37) % 420))
      write(at < clock.now ? at : clock.now, desk.userId, 'handover.step', 'handover', h.id, (name) => `${name} ticked "${label}" for ${unit.get(h.unitId)}`)
    }
}
