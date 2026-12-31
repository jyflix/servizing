import { and, eq } from 'drizzle-orm'
import { newId } from '@shared/ids'
import { STAFF_ROLES, type StaffRole } from '@shared/roles'
import { addDays, atTime, DAY, HOUR, istDay, MINUTE } from '@shared/time'
import { schema } from '../db/client'
import { World } from './harness'

export type Person = Awaited<ReturnType<World['person']>>
interface Unit {
  id: string
  label: string
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
type FileKind = (typeof schema.files.$inferSelect)['kind']

/** Puts a file on record the way an upload does, without going through the web server. */
export async function upload(w: World, societyId: string, who: Person, kind: FileKind): Promise<string> {
  const id = newId('fil')
  await w.db.insert(schema.files).values({ id, orgId: w.orgId, societyId, ownerId: who.userId, kind, name: `${kind}.png`, mime: 'image/png', size: PNG.length, bytes: PNG, createdAt: w.clock })
  return id
}

/** Somebody who has proved a mobile number and belongs nowhere yet. */
export async function nobody(w: World, phone: string): Promise<Person> {
  const anyone = await w.as(null)
  const { shown } = await anyone.auth.requestCode({ phone })
  const { token } = await anyone.auth.verifyCode({ phone, code: shown! })
  const [user] = await w.db.select().from(schema.users).where(eq(schema.users.phone, phone))
  return { api: await w.as(token), userId: user!.id, membershipId: '', token, name: '', phone }
}

export type Staff = Record<StaffRole, Person>

/** One of each role in a society. The tag goes behind every name. */
export async function staffOf(w: World, societyId: string, tag: string, orgId?: string): Promise<Staff> {
  const out = {} as Staff
  for (const role of STAFF_ROLES) out[role] = await w.person(role, societyId, { orgId, skills: role === 'technician' ? ['plumber', 'lift'] : [], name: `${role[0]!.toUpperCase()}${role.slice(1)} ${tag}` })
  return out
}

/** Whatever the family in A-102 writes carries this word, so that a test can look for it wherever it must not turn up. */
export const THEIRS = 'Kolavari'
/** The same for the family that lived there before them. */
export const BEFORE = 'Dholpuri'
export const CLOSE_CODE = '8042'
export const PARCEL_CODE = '8043'

/**
 * A society with at least one of everything in it. Most of it is about A-102, which its owner has let: one family lived there
 * until two days ago, and another lives there now.
 */
export async function furnish() {
  const w = await World.create()
  w.platform.revealCodes = true
  w.clock = new Date('2026-12-26T05:00:00Z')
  const { db } = w
  const soc = await w.society('GUL', (s) => {
    s.features.wellbeing = true
    s.gate.phone = '9812300001'
    s.helpdesk.phone = '9812300002'
  })
  const [next, home, upstairs, later, , empty] = soc.units as [Unit, Unit, Unit, Unit, Unit, Unit]
  const staff = await staffOf(w, soc.id, 'Gulistan')
  const { guard, technician, supervisor, helpdesk, accountant, admin } = staff
  const hq = await w.person('hq', null, { name: 'Hq Gulistan' })
  const file = (who: Person, kind: FileKind) => upload(w, soc.id, who, kind)
  const rowOf = async (userId: string, unitId: string) =>
    (await db.select({ id: schema.residents.id }).from(schema.residents).where(and(eq(schema.residents.userId, userId), eq(schema.residents.unitId, unitId))))[0]!.id

  // ── Who lives where ────────────────────────────────────────────────
  const neighbour = await w.person('resident', soc.id, { name: 'Arun Neighbour', unitIds: [next.id] })
  const committee = await w.person('resident', soc.id, { name: 'Nila Committee', unitIds: [upstairs.id], committee: true })
  const landlord = await w.person('resident', soc.id, { name: 'Suresh Landlord', unitIds: [home.id] })
  await db.update(schema.residents).set({ livesHere: false, primary: false }).where(eq(schema.residents.userId, landlord.userId))
  await db.update(schema.residents).set({ senior: true }).where(eq(schema.residents.userId, neighbour.userId))

  // ── The family that lived in A-102 before ──────────────────────────
  const before = await w.person('resident', soc.id, { name: 'Asha Before', unitIds: [home.id], relation: 'tenant' })
  await db.update(schema.units).set({ occupancy: 'tenant' }).where(eq(schema.units.id, home.id))
  const oldPhoto = await file(guard, 'visitor')
  const [oldVisit] = await guard.api.gate.askFlat({ unitIds: [home.id], kind: 'guest', name: `${BEFORE} guest`, phone: '9855500001', photoId: oldPhoto })
  await before.api.gate.decide({ visitId: oldVisit!.id, answer: 'approve' })
  await guard.api.gate.letIn({ visitId: oldVisit!.id })
  const oldPass = await before.api.gate.createPass({ unitId: home.id, kind: 'guest', name: `${BEFORE} friend`, phone: '9855500002', validFrom: w.clock, validTo: new Date(w.clock.getTime() + 20 * DAY) })
  const oldParcelPhoto = await file(guard, 'parcel')
  const oldParcel = await guard.api.gate.keepParcel({ unitId: home.id, courier: `${BEFORE} courier`, photoId: oldParcelPhoto })
  const oldPermit = await before.api.security.askPermit({ unitId: home.id, kind: 'goods_out', fromDay: istDay(w.clock), toDay: istDay(w.clock), detail: `${BEFORE} sofa`, contractor: `${BEFORE} movers`, contractorPhone: '9855500003' })
  const oldTicketPhoto = await file(before, 'ticket')
  const oldTicket = await before.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: home.id, title: `${BEFORE} leak`, detail: `${BEFORE} detail`, photoIds: [oldTicketPhoto] })
  await supervisor.api.tickets.assign({ ticketId: oldTicket.id, userId: technician.userId })
  await technician.api.tickets.act({ ticketId: oldTicket.id, action: 'start' })
  await technician.api.tickets.act({ ticketId: oldTicket.id, action: 'resolve', note: 'Changed the washer', photoIds: [await file(technician, 'ticket')] })
  await before.api.tickets.act({ ticketId: oldTicket.id, action: 'close' })
  /** Reported by the family before, and still not fixed. */
  const inherited = await before.api.tickets.raise({ category: 'electrical', sub: 'light', unitId: home.id, title: 'Passage light', contact: { name: `${BEFORE} contact`, phone: '9855500004' } })
  await before.api.tickets.comment({ ticketId: inherited.id, note: `${BEFORE} the key is with the neighbour` })
  const oldPayment = await before.api.billing.claim({ unitId: home.id, amountPaise: 500_00, method: 'upi', reference: '111122223333', paidOn: istDay(w.clock), photoId: await file(before, 'payment') })
  await accountant.api.billing.decide({ paymentId: oldPayment.paymentId, decision: 'confirm' })
  const poll = await admin.api.community.createPoll({ question: 'Paint the lobby?', options: ['Yes', 'No'], closesAt: new Date(w.clock.getTime() + 10 * DAY) })
  await before.api.community.vote({ pollId: poll.id, unitId: home.id, optionId: 'o1' })
  w.later(DAY)
  await helpdesk.api.people.addResident({ unitId: later.id, name: 'Asha Before', phone: before.phone, relation: 'owner' })
  await helpdesk.api.people.moveOut({ unitId: home.id, residentIds: [await rowOf(before.userId, home.id)] })
  w.later(DAY)

  // ── The family that lives there now ────────────────────────────────
  const tenant = await w.person('resident', soc.id, { name: 'Kavya Tenant', unitIds: [home.id], relation: 'tenant' })
  const family = await w.person('resident', soc.id, { name: 'Dev Tenant', unitIds: [home.id], relation: 'family' })
  await db.update(schema.units).set({ occupancy: 'tenant' }).where(eq(schema.units.id, home.id))
  const waiting = await w.person('resident', soc.id, { name: 'Zoya Waiting', unitIds: [home.id], status: 'pending' })
  w.later(2 * DAY)
  const today = istDay(w.clock)

  // ── The gate ───────────────────────────────────────────────────────
  await tenant.api.gate.setRules({ unitId: home.id, delivery: 'ask', cab: 'ask', homePhone: '9855511111', callFirst: true })
  const visitPhoto = await file(guard, 'visitor')
  const [visit] = await guard.api.gate.askFlat({ unitIds: [home.id], kind: 'guest', name: `${THEIRS} guest`, phone: '9855511112', note: `${THEIRS} note`, photoId: visitPhoto })
  await tenant.api.gate.flag({ visitId: visit!.id, note: 'The guard named our flat for fun' })
  const pass = await tenant.api.gate.createPass({ unitId: home.id, kind: 'guest', name: `${THEIRS} friend`, phone: '9855511113', validFrom: w.clock, validTo: new Date(w.clock.getTime() + 5 * DAY) })
  const parcelPhoto = await file(guard, 'parcel')
  const parcel = await guard.api.gate.keepParcel({ unitId: home.id, courier: `${THEIRS} courier`, photoId: parcelPhoto })
  // Codes are four digits, so these are set by hand: no other number in the society may look like them.
  await db.update(schema.parcels).set({ code: PARCEL_CODE }).where(eq(schema.parcels.id, parcel.id))
  const helperPhoto = await file(guard, 'helper')
  const helper = await helpdesk.api.helpers.save({ name: 'Sunita Bai', kind: 'maid', phone: '9855511114', idLast4: '7391', photoId: helperPhoto, unitIds: [home.id] })
  const [link] = (await tenant.api.helpers.mine({})).items
  await tenant.api.helpers.rate({ linkId: link!.linkId, stars: 2, review: `${THEIRS} review` })
  const checkpoint = await supervisor.api.security.saveCheckpoint({ name: 'Pump room' })
  await guard.api.security.startPatrol()
  const patrolPhoto = await file(guard, 'patrol')
  await guard.api.security.scan({ code: checkpoint.code, ok: false, note: 'Lock is broken', photoId: patrolPhoto })
  const entry = await guard.api.security.addLog({ kind: 'handover', note: 'Lift 2 is slow' })
  const incidentPhoto = await file(technician, 'incident')
  const incident = await technician.api.security.report({ kind: 'damage', title: 'Broken gate arm', photoId: incidentPhoto })
  const permit = await tenant.api.security.askPermit({ unitId: home.id, kind: 'goods_out', fromDay: today, toDay: today, detail: `${THEIRS} fridge`, contractor: `${THEIRS} movers`, contractorPhone: '9855511115' })

  // ── Complaints ─────────────────────────────────────────────────────
  const item = await supervisor.api.stock.save({ name: 'Washer', openingQty: 50, pricePaise: 20_00 })
  const ticketPhoto = await file(tenant, 'ticket')
  const ticket = await tenant.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: home.id, title: `${THEIRS} tap`, detail: `${THEIRS} detail`, photoIds: [ticketPhoto] })
  await supervisor.api.tickets.assign({ ticketId: ticket.id, userId: technician.userId })
  await technician.api.tickets.act({ ticketId: ticket.id, action: 'start' })
  await technician.api.tickets.addPart({ ticketId: ticket.id, itemId: item.id, qty: 1 })
  await supervisor.api.tickets.comment({ ticketId: ticket.id, note: 'Internal: hard to please', internal: true })
  const sharedPhoto = await file(tenant, 'ticket')
  const shared = await tenant.api.tickets.raise({ category: 'lift', sub: 'noise', place: 'Tower A lobby', title: 'Lift makes a noise', photoIds: [sharedPhoto] })
  const privatePhoto = await file(tenant, 'ticket')
  /** About a shared area, and still nobody's business but theirs and the office's. */
  const personal = await tenant.api.tickets.raise({ category: 'security', sub: 'guard', place: 'Main gate', title: `${THEIRS} guard was rude`, photoIds: [privatePhoto] })
  await db.update(schema.tickets).set({ closeCode: CLOSE_CODE }).where(eq(schema.tickets.id, ticket.id))

  // ── Upkeep ─────────────────────────────────────────────────────────
  const vendor = await supervisor.api.assets.saveVendor({ name: 'Otis Service', service: 'Lifts', yearlyPaise: 777_000_00 })
  const asset = await supervisor.api.assets.save({ name: 'Lift 1', kind: 'lift', vendorId: vendor.id })
  const plan = await supervisor.api.assets.savePlan({ title: 'Monthly lift check', assetId: asset.id, everyDays: 30, skill: 'lift', checklist: [{ id: 'c1', label: 'Doors close', kind: 'tick' }], nextOn: today })
  const [work] = (await supervisor.api.assets.work({ status: 'open' })).items
  const upkeepPhoto = await file(technician, 'upkeep')
  const licencePhoto = await file(supervisor, 'document')
  const licence = await supervisor.api.assets.saveLicence({ title: 'Lift licence', expiresOn: addDays(today, 90), fileId: licencePhoto })

  // ── The team ───────────────────────────────────────────────────────
  const leave = await technician.api.team.askLeave({ fromDay: addDays(today, 3), toDay: addDays(today, 4), reason: 'Operation Kidneystone' })

  // ── Money ──────────────────────────────────────────────────────────
  await accountant.api.billing.issue({ month: today.slice(0, 7) })
  const [invoice] = (await accountant.api.billing.invoices({ unitId: home.id })).items
  const paymentPhoto = await file(tenant, 'payment')
  const claim = await tenant.api.billing.claim({ unitId: home.id, amountPaise: 1234_00, method: 'upi', reference: '444455556666', paidOn: today, photoId: paymentPhoto })
  const paid = await helpdesk.api.billing.record({ unitId: home.id, amountPaise: 321_00, method: 'cheque', reference: '654321' })
  const charge = await accountant.api.billing.addCharge({ unitId: home.id, label: `${THEIRS} fine`, amountPaise: 99_00 })
  const billPhoto = await file(supervisor, 'bill')
  const expense = await supervisor.api.expenses.add({ category: 'repairs', title: 'Gate arm', amountPaise: 4500_00, on: today, billFileId: billPhoto, vendorId: vendor.id })

  // ── The community ──────────────────────────────────────────────────
  const notice = await admin.api.community.publish({ kind: 'event', title: 'New year dinner', body: 'On the lawn', startsAt: new Date(w.clock.getTime() + 2 * DAY), rsvp: true, needsAck: true })
  const staffPaper = await file(admin, 'document')
  const staffNotice = await admin.api.community.publish({ kind: 'general', title: 'Staff only: salary dates', body: 'On the fifth', audience: 'staff', fileId: staffPaper })
  await tenant.api.community.vote({ pollId: poll.id, unitId: home.id, optionId: 'o2' })
  const ownersPaper = await file(admin, 'document')
  const document = await admin.api.community.addDocument({ title: 'Audited accounts', category: 'accounts', fileId: ownersPaper, audience: 'owners' })
  await tenant.api.community.answerPulse({ score: 3, comment: 'The lift is slow' })
  const [pulse] = await db.select({ id: schema.pulses.id }).from(schema.pulses).where(eq(schema.pulses.userId, tenant.userId))
  const court = await admin.api.amenities.save({ name: 'Badminton court', kind: 'badminton', capacity: 1, shared: false, slotMinutes: 60, opensAt: '06:00', closesAt: '22:00', pricePaise: 100_00, weeklyLimit: 7, advanceDays: 7, needsApproval: true })
  const slot = atTime(addDays(today, 1), '07:00')
  const booking = await tenant.api.amenities.book({ amenityId: court.id, unitId: home.id, startsAt: slot, note: `${THEIRS} birthday` })
  const handover = await helpdesk.api.org.saveHandover({ unitId: empty.id, ownerName: 'Ritu Handover', ownerPhone: '9855511116', possessionOn: addDays(today, 20) })
  const vehicle = await tenant.api.people.saveMyVehicle({ unitId: home.id, kind: 'car', number: 'RJ14CK4821', model: 'Swift' })

  // ── Help ───────────────────────────────────────────────────────────
  const sos = await tenant.api.care.raiseSos({ kind: 'medical', note: `${THEIRS} chest pain` })
  w.later(10 * MINUTE)

  return {
    w, soc, staff, hq,
    units: { next, home, upstairs, later, empty },
    people: { neighbour, committee, landlord, before, tenant, family, waiting },
    rows: { tenant: await rowOf(tenant.userId, home.id), family: await rowOf(family.userId, home.id), waiting: await rowOf(waiting.userId, home.id), landlord: await rowOf(landlord.userId, home.id), neighbour: await rowOf(neighbour.userId, next.id) },
    today,
    old: { visit: oldVisit!.id, visitPhoto: oldPhoto, pass: oldPass.id, parcel: oldParcel.id, parcelPhoto: oldParcelPhoto, permit: oldPermit.id, ticket: oldTicket.id, ticketPhoto: oldTicketPhoto, inherited: inherited.id, payment: oldPayment.paymentId },
    ids: {
      visit: visit!.id, pass: pass.id, passCode: pass.code, parcel: parcel.id, helper: helper.id, helperCode: helper.code, link: link!.linkId, checkpoint: checkpoint.id, checkpointCode: checkpoint.code, entry: entry.id, incident: incident.id, permit: permit.id,
      ticket: ticket.id, shared: shared.id, personal: personal.id, item: item.id, vendor: vendor.id, asset: asset.id, plan: plan.id, work: work!.id, licence: licence.id, leave: leave.id,
      invoice: invoice!.id, claim: claim.paymentId, paid: paid.paymentId, charge: charge.id, expense: expense.id, notice: notice.id, staffNotice: staffNotice.id, poll: poll.id, document: document.id, pulse: pulse!.id, court: court.id, slot, booking: booking.id, handover: handover.id, vehicle: vehicle.id, sos: sos.id,
    },
    files: { visitor: visitPhoto, parcel: parcelPhoto, helper: helperPhoto, patrol: patrolPhoto, incident: incidentPhoto, ticket: ticketPhoto, shared: sharedPhoto, personal: privatePhoto, upkeep: upkeepPhoto, licence: licencePhoto, payment: paymentPhoto, bill: billPhoto, staffPaper, ownersPaper },
    soon: new Date(w.clock.getTime() + HOUR),
  }
}
export type House = Awaited<ReturnType<typeof furnish>>
