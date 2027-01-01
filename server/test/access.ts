import type { inferRouterInputs } from '@trpc/server'
import { eq } from 'drizzle-orm'
import { addDays, DAY } from '@shared/time'
import { schema } from '../db/client'
import type { AppRouter } from '../router'
import { BEFORE, CLOSE_CODE, PARCEL_CODE, THEIRS, upload, type House, type Person } from './furnish'

/** Everyone who might knock. The residents are those of A-102, which is let, and of other flats. */
export const PEOPLE = ['stranger', 'nobody', 'waiting', 'tenant', 'landlord', 'before', 'neighbour', 'committee', 'guard', 'technician', 'supervisor', 'helpdesk', 'accountant', 'admin', 'hq', 'away'] as const
export type Who = (typeof PEOPLE)[number]

const GROUPS: Record<string, readonly Who[]> = {
  everyone: PEOPLE,
  signedIn: PEOPLE.filter((p) => p !== 'stranger'),
  residents: ['tenant', 'landlord', 'before', 'neighbour', 'committee'],
  staff: ['guard', 'technician', 'supervisor', 'helpdesk', 'accountant', 'admin'],
  members: PEOPLE.slice(3, -1),
}
/** `'residents helpdesk'` as a list of people. */
export const whoMay = (words: string): Who[] => [...new Set(words.split(' ').filter(Boolean).flatMap((w) => GROUPS[w] ?? [w as Who]))]

type Inputs = inferRouterInputs<AppRouter>
export type Name = { [A in keyof Inputs]: `${A & string}.${keyof Inputs[A] & string}` }[keyof Inputs]
type In<N extends Name> = N extends `${infer A}.${infer P}` ? (A extends keyof Inputs ? (P extends keyof Inputs[A] ? Inputs[A][P] : never) : never) : never

export interface Case<I = unknown> {
  /** Who gets an answer. Everybody else is refused. */
  may: string
  /** Something real to ask for, about A-102 where it is about a flat. May first set the scene, which is undone afterwards. */
  ask?: (h: House, me: Person | null) => I | Promise<I>
}
type Table = { [N in Name]: Case<In<N>> | Record<string, Case<In<N>>> }

const OFFICE = 'helpdesk admin hq'
const GATE = 'guard admin'
const LOG = 'guard supervisor helpdesk admin hq'
const PEOPLE_VIEW = 'guard supervisor helpdesk accountant admin hq'
const COMPLAINTS = 'supervisor helpdesk admin hq committee'
const MONEY = 'accountant admin hq committee'
const DASHBOARD = 'supervisor helpdesk accountant admin hq committee'
const UPKEEP = 'technician supervisor helpdesk admin hq committee'
const HEAD_OFFICE = 'hq away'
const DESK = 'supervisor helpdesk admin'
const FLAT = 'tenant landlord'

const court = { name: 'Squash court', kind: 'squash' as const, capacity: 1, shared: false, slotMinutes: 60, opensAt: '06:00', closesAt: '22:00', pricePaise: 0, weeklyLimit: 0, advanceDays: 7, needsApproval: false }
const month = (h: House) => ({ from: `${h.today.slice(0, 7)}-01`, to: h.today })
const visit = (h: House) => ({ visitId: h.ids.visit })
const ticket = (h: House) => ({ ticketId: h.ids.ticket })
const approve = (h: House) => h.people.tenant.api.gate.decide({ visitId: h.ids.visit, answer: 'approve' })
const resolve = async (h: House) => h.staff.technician.api.tickets.act({ ticketId: h.ids.ticket, action: 'resolve', note: 'Changed the washer', photoIds: [await upload(h.w, h.soc.id, h.staff.technician, 'ticket')] })
const invite = async (h: House) => ({ token: (await h.staff.admin.api.team.reinvite({ id: h.staff.guard.membershipId })).token })

/** Written from the spec, not from the code: when the two disagree, one of them is wrong. */
export const TABLE: Table = {
  // ── Signing in ─────────────────────────────────────────────────────
  'auth.status': { may: 'everyone' },
  'auth.requestCode': { may: 'everyone', ask: () => ({ phone: '9855599999' }) },
  'auth.verifyCode': { may: 'everyone', ask: async (h) => ({ phone: '9855599999', code: (await (await h.w.as(null)).auth.requestCode({ phone: '9855599999' })).shown! }) },
  'auth.pinLogin': { may: 'everyone', ask: async (h) => { await h.staff.guard.api.auth.setPin({ pin: '4826' }); return { phone: h.staff.guard.phone, pin: '4826' } } },
  'auth.setPin': { may: 'signedIn', ask: () => ({ pin: '4826' }) },
  'auth.invite': { may: 'everyone', ask: invite },
  'auth.acceptInvite': { may: 'everyone', ask: invite },
  'auth.demoLogin': { may: '', ask: () => ({ persona: 'admin' }) },
  'auth.setup': { may: '', ask: () => ({ setupKey: 'undefined', orgName: 'Mine now', name: 'Some One', phone: '9855599999', pin: '4826' }) },
  'auth.findSociety': { may: 'signedIn', ask: () => ({ query: 'GUL' }) },
  'auth.societyTowers': { may: 'signedIn', ask: (h) => ({ societyId: h.soc.id }) },
  'auth.joinFlat': { may: 'signedIn', ask: (h) => ({ societyId: h.soc.id, unitLabel: h.units.empty.label, name: 'Some One', relation: 'owner' }) },
  'auth.logout': { may: 'signedIn' },

  'me.get': { may: 'signedIn' },
  'me.switchTo': { may: 'tenant', ask: (h) => ({ membershipId: h.people.tenant.membershipId }) },
  'me.update': { may: 'signedIn', ask: () => ({ lang: 'hi' }) },
  'me.notifications': { may: 'signedIn', ask: () => ({}) },
  'me.markRead': { may: 'signedIn', ask: () => ({}) },
  'me.subscribePush': { may: 'signedIn', ask: () => ({ endpoint: 'https://push.example/x', p256dh: 'k', auth: 'a' }) },
  'me.otherDevices': { may: 'signedIn', ask: () => undefined },
  'me.signOutOthers': { may: 'signedIn', ask: () => ({ endpoint: null }) },
  'me.unsubscribePush': { may: 'signedIn', ask: () => ({ endpoint: 'https://push.example/x' }) },
  'me.testAlert': { may: 'signedIn', ask: async (_h, me) => void (await me?.api.me.subscribePush({ endpoint: 'https://push.example/x', p256dh: 'k', auth: 'a' })) },

  // ── The gate ───────────────────────────────────────────────────────
  'gate.board': { may: GATE },
  'gate.flats': { may: PEOPLE_VIEW },
  'gate.askFlat': { may: GATE, ask: (h) => ({ unitIds: [h.units.home.id], kind: 'guest', name: 'Rohit' }) },
  'gate.ringAgain': { may: GATE, ask: async (h) => { await h.w.db.update(schema.visits).set({ status: 'no_reply' }).where(eq(schema.visits.id, h.ids.visit)); return visit(h) } },
  'gate.recordCall': { may: GATE, ask: (h) => ({ ...visit(h), answer: 'approve' }) },
  'gate.override': { may: GATE, ask: (h) => ({ ...visit(h), reason: 'An ambulance' }) },
  'gate.letIn': { may: GATE, ask: async (h) => { await approve(h); return visit(h) } },
  'gate.checkOut': { may: GATE, ask: async (h) => { await approve(h); await h.staff.guard.api.gate.letIn(visit(h)); return visit(h) } },
  'gate.cancel': { may: GATE, ask: visit },
  'gate.checkCode': { may: GATE, ask: (h) => ({ code: h.ids.passCode }) },
  'gate.admitPass': { may: GATE, ask: (h) => ({ passId: h.ids.pass }) },
  'gate.findVehicle': { may: PEOPLE_VIEW, ask: () => ({ query: '4821' }) },
  'gate.ringing': { may: 'signedIn' },
  'gate.seen': { may: 'tenant', ask: visit },
  'gate.decide': { may: 'tenant', ask: (h) => ({ ...visit(h), answer: 'approve' }) },
  'gate.history': { may: 'members', ask: () => ({}) },
  'gate.flag': { may: 'tenant', ask: visit },
  'gate.passes': { may: 'members' },
  'gate.createPass': { may: 'tenant', ask: (h) => ({ unitId: h.units.home.id, kind: 'guest', name: 'Priya', validFrom: h.w.clock, validTo: h.soon }) },
  'gate.cancelPass': { may: 'tenant', ask: (h) => ({ passId: h.ids.pass }) },
  'gate.rules': { may: 'tenant', ask: (h) => ({ unitId: h.units.home.id }) },
  'gate.setRules': { may: 'tenant', ask: (h) => ({ unitId: h.units.home.id, delivery: 'allow', cab: 'allow', callFirst: false }) },
  'gate.parcels': { may: 'members', ask: () => ({}) },
  'gate.keepParcel': { may: GATE, ask: (h) => ({ unitId: h.units.home.id, courier: 'Amazon' }) },
  'gate.handOver': { may: GATE, ask: (h) => ({ parcelId: h.ids.parcel, code: PARCEL_CODE, collectedBy: 'Dev' }) },
  'gate.log': {
    'everyone who came': { may: LOG, ask: () => ({}) },
    'what flats say was not theirs': { may: 'supervisor helpdesk admin hq', ask: () => ({ only: 'flagged' }) },
  },
  'gate.visit': { may: LOG, ask: (h) => ({ visitId: h.ids.visit }) },

  'helpers.list': { may: 'guard helpdesk admin', ask: () => ({}) },
  'helpers.save': { may: 'guard helpdesk admin', ask: () => ({ name: 'Geeta Bai', kind: 'cook' }) },
  'helpers.block': { may: 'guard helpdesk admin', ask: (h) => ({ helperId: h.ids.helper, reason: 'Theft' }) },
  'helpers.unblock': { may: 'helpdesk admin', ask: async (h) => { await h.staff.guard.api.helpers.block({ helperId: h.ids.helper, reason: 'Theft' }); return { helperId: h.ids.helper } } },
  'helpers.checkIn': { may: 'guard helpdesk admin', ask: (h) => ({ code: h.ids.helperCode }) },
  'helpers.checkOut': { may: 'guard helpdesk admin', ask: async (h) => { await h.staff.guard.api.helpers.checkIn({ code: h.ids.helperCode }); return { code: h.ids.helperCode } } },
  'helpers.today': { may: 'guard helpdesk admin' },
  'helpers.mine': { may: 'members', ask: () => ({}) },
  'helpers.attendance': { may: 'tenant guard helpdesk admin', ask: (h) => ({ helperId: h.ids.helper, month: h.today.slice(0, 7) }) },
  'helpers.link': { may: 'tenant', ask: (h) => ({ unitId: h.units.home.id, code: h.ids.helperCode }) },
  'helpers.retime': { may: 'tenant', ask: (h) => ({ linkId: h.ids.link, usualAt: '07:30' }) },
  'helpers.unlink': { may: 'tenant', ask: (h) => ({ linkId: h.ids.link }) },
  'helpers.rate': { may: 'tenant', ask: (h) => ({ linkId: h.ids.link, stars: 5 }) },

  'security.checkpoints': { may: 'guard supervisor admin hq' },
  'security.saveCheckpoint': { may: 'supervisor admin hq', ask: () => ({ name: 'Terrace' }) },
  'security.myPatrol': { may: 'guard' },
  'security.startPatrol': { may: 'guard', ask: async (h) => void (await h.staff.guard.api.security.endPatrol()) },
  'security.scan': { may: 'guard', ask: async (h) => ({ code: (await h.staff.supervisor.api.security.saveCheckpoint({ name: 'Terrace' })).code }) },
  'security.endPatrol': { may: 'guard', ask: () => ({}) },
  'security.patrols': { may: 'supervisor admin hq', ask: () => ({}) },
  'security.log': { may: LOG, ask: () => ({}) },
  'security.addLog': { may: 'guard supervisor admin hq', ask: () => ({ kind: 'note', note: 'All quiet' }) },
  // The guard wrote this one, so somebody else has to read it.
  'security.ackHandover': { may: 'supervisor admin hq', ask: (h) => ({ entryId: h.ids.entry }) },
  'security.incident': { may: 'technician supervisor helpdesk admin hq', ask: (h) => ({ incidentId: h.ids.incident }) },
  'security.incidents': { may: 'guard technician supervisor helpdesk admin hq', ask: () => ({}) },
  'security.report': { may: 'guard technician supervisor helpdesk admin', ask: () => ({ kind: 'other', title: 'A stray dog' }) },
  'security.closeIncident': { may: 'supervisor admin hq', ask: (h) => ({ incidentId: h.ids.incident, resolution: 'Repaired' }) },
  'security.permits': { may: 'members', ask: () => ({}) },
  'security.todayPermits': { may: LOG },
  'security.askPermit': { may: `${FLAT} ${OFFICE}`, ask: (h) => ({ unitId: h.units.home.id, kind: 'goods_out', fromDay: h.today, toDay: h.today, detail: 'A table' }) },
  'security.decidePermit': { may: OFFICE, ask: (h) => ({ permitId: h.ids.permit, approve: true }) },
  // The tenant asked for this one. Its owner looks on.
  'security.cancelPermit': { may: `tenant ${OFFICE}`, ask: (h) => ({ permitId: h.ids.permit, note: 'Not needed' }) },
  'security.finishPermit': { may: `guard ${OFFICE}`, ask: async (h) => { await h.staff.admin.api.security.decidePermit({ permitId: h.ids.permit, approve: true }); return { permitId: h.ids.permit } } },

  // ── Complaints ─────────────────────────────────────────────────────
  'tickets.mine': { may: 'members', ask: () => ({}) },
  'tickets.common': { may: 'members', ask: () => ({}) },
  'tickets.get': {
    'about the flat': { may: `${FLAT} technician ${COMPLAINTS}`, ask: ticket },
    'about a shared area': { may: 'members', ask: (h) => ({ ticketId: h.ids.shared }) },
    'about a guard': { may: `tenant ${COMPLAINTS}`, ask: (h) => ({ ticketId: h.ids.personal }) },
    'of the family before, finished': { may: `landlord technician ${COMPLAINTS}`, ask: (h) => ({ ticketId: h.old.ticket }) },
    'of the family before, still open': { may: `${FLAT} technician ${COMPLAINTS}`, ask: (h) => ({ ticketId: h.old.inherited }) },
  },
  'tickets.board': { may: COMPLAINTS },
  'tickets.list': { may: COMPLAINTS, ask: () => ({}) },
  'tickets.jobs': { may: 'technician supervisor' },
  'tickets.myStats': { may: 'technician supervisor' },
  'tickets.raise': {
    'for a flat': { may: `${FLAT} ${DESK}`, ask: (h) => ({ category: 'plumbing', sub: 'leak', unitId: h.units.home.id }) },
    'for a shared area': { may: `residents guard technician ${DESK}`, ask: () => ({ category: 'lift', sub: 'panel', place: 'Tower A' }) },
  },
  'tickets.candidates': { may: DESK, ask: ticket },
  'tickets.assign': { may: DESK, ask: async (h) => { await h.staff.technician.api.tickets.act({ ...ticket(h), action: 'hold', holdReason: 'part' }); return { ...ticket(h), userId: h.staff.supervisor.userId } } },
  'tickets.setPriority': { may: DESK, ask: (h) => ({ ...ticket(h), priority: 'high' }) },
  'tickets.setDefect': { may: DESK, ask: (h) => ({ ...ticket(h), defect: true }) },
  'tickets.act': {
    hold: { may: `technician ${DESK}`, ask: (h) => ({ ...ticket(h), action: 'hold', holdReason: 'part' }) },
    close: { may: `tenant ${DESK}`, ask: async (h) => { await resolve(h); return { ...ticket(h), action: 'close', note: 'They confirmed it by phone' } } },
    reopen: { may: `tenant ${DESK}`, ask: async (h) => { await resolve(h); return { ...ticket(h), action: 'reopen' } } },
    'cancel what the family before asked for': { may: `tenant ${DESK}`, ask: (h) => ({ ticketId: h.old.inherited, action: 'cancel', note: 'It works now' }) },
    'reopen what the family before closed': { may: DESK, ask: (h) => ({ ticketId: h.old.ticket, action: 'reopen' }) },
  },
  'tickets.addPart': { may: 'technician supervisor', ask: (h) => ({ ...ticket(h), itemId: h.ids.item, qty: 1 }) },
  'tickets.addLabour': { may: 'technician supervisor', ask: ticket },
  'tickets.removePart': { may: 'technician supervisor', ask: async (h) => ({ ...ticket(h), id: (await h.staff.technician.api.tickets.addPart({ ...ticket(h), itemId: h.ids.item, qty: 1 })).parts.at(-1)!.id }) },
  'tickets.comment': {
    'for everyone': { may: `${FLAT} technician ${COMPLAINTS}`, ask: (h) => ({ ...ticket(h), note: 'Please ring the bell' }) },
    'for staff only': { may: `technician ${DESK} hq`, ask: (h) => ({ ...ticket(h), note: 'Bring a helper', internal: true }) },
    'on a shared area': { may: `tenant technician ${COMPLAINTS}`, ask: (h) => ({ ticketId: h.ids.shared, note: 'Still noisy' }) },
  },
  'tickets.addPhoto': { may: `tenant technician ${DESK}`, ask: async (h, me) => ({ ...ticket(h), photoIds: [me ? await upload(h.w, h.soc.id, me, 'ticket') : 'fil_none'] }) },
  'tickets.remind': { may: 'tenant', ask: ticket },
  'tickets.rate': { may: 'tenant', ask: async (h) => { await resolve(h); return { ...ticket(h), stars: 4 } } },
  // The tenant raised it, and hears about it anyway.
  'tickets.follow': { may: 'landlord before neighbour committee staff hq', ask: (h) => ({ ticketId: h.ids.shared }) },
  'tickets.unfollow': { may: 'members', ask: (h) => ({ ticketId: h.ids.shared }) },

  // ── The store and the machines ─────────────────────────────────────
  'stock.items': { may: 'technician supervisor admin' },
  'stock.low': { may: 'technician supervisor admin' },
  'stock.archive': { may: 'supervisor admin', ask: async (h) => { await h.staff.supervisor.api.stock.move({ itemId: h.ids.item, reason: 'corrected', qty: 0, note: 'Lost' }); return { itemId: h.ids.item } } },
  'stock.save': { may: 'supervisor admin', ask: () => ({ name: 'Bulb' }) },
  'stock.move': {
    'something comes in': { may: 'supervisor admin', ask: (h) => ({ itemId: h.ids.item, reason: 'bought', qty: 5 }) },
    'something goes out': { may: 'supervisor admin', ask: (h) => ({ itemId: h.ids.item, reason: 'given', qty: 5 }) },
  },
  'stock.history': { may: 'supervisor admin', ask: () => ({}) },

  'assets.list': { may: UPKEEP, ask: () => ({}) },
  'assets.get': { may: UPKEEP, ask: (h) => ({ assetId: h.ids.asset }) },
  'assets.byCode': { may: UPKEEP, ask: () => ({ code: 'LIFT-1' }) },
  'assets.save': { may: 'supervisor admin', ask: () => ({ name: 'Pump 1', kind: 'pump' }) },
  'assets.setStatus': {
    'something is wrong': { may: 'technician supervisor admin', ask: (h) => ({ assetId: h.ids.asset, status: 'attention' }) },
    'it runs again': { may: 'supervisor admin', ask: (h) => ({ assetId: h.ids.asset, status: 'running' }) },
  },
  'assets.archive': { may: 'supervisor admin', ask: (h) => ({ what: 'asset', id: h.ids.asset }) },
  'assets.plans': { may: UPKEEP, ask: () => ({}) },
  'assets.savePlan': { may: 'supervisor admin', ask: (h) => ({ title: 'Weekly look', everyDays: 7, checklist: [{ label: 'Clean', kind: 'tick' }], nextOn: h.today }) },
  'assets.work': { may: UPKEEP, ask: () => ({}) },
  'assets.workOrder': { may: UPKEEP, ask: (h) => ({ workId: h.ids.work }) },
  'assets.myWork': { may: 'technician supervisor' },
  'assets.startWork': { may: 'technician supervisor', ask: (h) => ({ workId: h.ids.work }) },
  'assets.finishWork': { may: 'technician supervisor', ask: (h) => ({ workId: h.ids.work, results: [{ id: 'c1', ok: true }] }) },
  'assets.handBack': { may: 'technician supervisor', ask: (h) => ({ workId: h.ids.work, reason: 'The room is locked' }) },
  'assets.putBack': { may: 'supervisor admin', ask: async (h) => { await h.staff.technician.api.assets.handBack({ workId: h.ids.work, reason: 'The room is locked' }); return { workId: h.ids.work } } },
  'assets.skipWork': { may: 'supervisor admin', ask: (h) => ({ workId: h.ids.work, reason: 'The part is late' }) },
  'assets.vendors': { may: `${UPKEEP} accountant` },
  'assets.saveVendor': { may: 'supervisor admin', ask: () => ({ name: 'Kone', service: 'Lifts' }) },
  'assets.licences': { may: UPKEEP },
  'assets.saveLicence': { may: 'supervisor admin', ask: (h) => ({ title: 'Fire NOC', expiresOn: addDays(h.today, 100) }) },
  'assets.readings': { may: UPKEEP },
  'assets.logReading': { may: 'technician supervisor admin', ask: () => ({ kind: 'grid_kwh', value: 100 }) },

  // ── The team ───────────────────────────────────────────────────────
  'team.staff': { may: 'supervisor helpdesk admin hq' },
  'team.person': { may: 'supervisor helpdesk admin hq', ask: (h) => ({ id: h.staff.technician.membershipId }) },
  'team.invite': { may: 'admin hq', ask: () => ({ name: 'Mohan Lal', phone: '9855588888', role: 'guard' }) },
  'team.reinvite': { may: 'admin hq', ask: (h) => ({ id: h.staff.guard.membershipId }) },
  'team.update': { may: 'admin hq', ask: (h) => ({ id: h.staff.guard.membershipId, title: 'Head guard' }) },
  'team.suspend': { may: 'admin hq', ask: (h) => ({ id: h.staff.guard.membershipId }) },
  'team.restore': { may: 'admin hq', ask: async (h) => { await h.staff.admin.api.team.suspend({ id: h.staff.accountant.membershipId }); return { id: h.staff.accountant.membershipId } } },
  'team.myDay': { may: 'staff' },
  'team.punchIn': { may: 'staff', ask: () => ({}) },
  'team.punchOut': { may: 'staff', ask: async (_h, me) => void (await me?.api.team.punchIn({}).catch(() => {})) },
  'team.kudos': { may: 'staff' },
  'team.attendance': { may: 'supervisor admin', ask: () => ({}) },
  'team.markFor': { may: 'supervisor admin', ask: (h) => ({ userId: h.staff.guard.userId, day: h.today, status: 'absent' }) },
  'team.roster': { may: 'supervisor admin', ask: () => ({}) },
  'team.setRoster': { may: 'supervisor admin', ask: (h) => ({ cells: [{ userId: h.staff.guard.userId, day: h.today, shift: 'B' }] }) },
  'team.copyWeek': { may: 'supervisor admin', ask: async (h) => { await h.staff.admin.api.team.setRoster({ cells: [{ userId: h.staff.guard.userId, day: addDays(h.today, 2), shift: 'B' }] }); return { from: h.today, to: addDays(h.today, 7) } } },
  'team.askLeave': { may: 'staff', ask: (h) => ({ fromDay: addDays(h.today, 20), toDay: addDays(h.today, 21), reason: 'A wedding' }) },
  'team.cancelLeave': { may: 'technician', ask: (h) => ({ leaveId: h.ids.leave }) },
  'team.leaves': { may: 'staff hq', ask: () => ({}) },
  'team.decideLeave': { may: 'supervisor admin', ask: (h) => ({ leaveId: h.ids.leave, approve: true }) },

  // ── Flats and people ───────────────────────────────────────────────
  'people.flats': { may: PEOPLE_VIEW },
  'people.flat': { may: PEOPLE_VIEW, ask: (h) => ({ unitId: h.units.home.id }) },
  'people.saveFlat': {
    'its phone': { may: OFFICE, ask: (h) => ({ unitId: h.units.home.id, layout: '3 BHK', areaSqft: 1000, callFirst: false }) },
    'its size, which bills are worked out from': { may: 'admin hq', ask: (h) => ({ unitId: h.units.home.id, layout: '3 BHK', areaSqft: 900, callFirst: false }) },
  },
  'people.search': { may: PEOPLE_VIEW, ask: () => ({ query: 'Kavya' }) },
  'people.requests': { may: OFFICE },
  'people.decideRequest': { may: OFFICE, ask: (h) => ({ residentId: h.rows.waiting, answer: 'approve' }) },
  'people.addResident': { may: OFFICE, ask: (h) => ({ unitId: h.units.home.id, name: 'Tara Rao', relation: 'family' }) },
  'people.updateResident': { may: OFFICE, ask: (h) => ({ residentId: h.rows.tenant, name: 'Kavya Rao' }) },
  'people.moveOut': { may: OFFICE, ask: (h) => ({ unitId: h.units.home.id, residentIds: [h.rows.tenant] }) },
  'people.inviteResident': { may: OFFICE, ask: (h) => ({ residentId: h.rows.tenant }) },
  'people.importResidents': { may: OFFICE, ask: (h) => ({ rows: [{ flat: h.units.empty.label, name: 'Tara Rao', phone: '', relation: 'owner' }] }) },
  'people.setCommittee': { may: 'admin hq', ask: (h) => ({ residentId: h.rows.tenant, on: true }) },
  'people.saveVehicle': { may: OFFICE, ask: (h) => ({ unitId: h.units.home.id, kind: 'bike', number: 'RJ14AB1234' }) },
  'people.removeVehicle': { may: OFFICE, ask: (h) => ({ vehicleId: h.ids.vehicle }) },
  'people.myHome': { may: 'members' },
  'people.addFamily': { may: FLAT, ask: (h) => ({ unitId: h.units.home.id, name: 'Tara Rao' }) },
  'people.removeFamily': { may: 'tenant', ask: (h) => ({ residentId: h.rows.family }) },
  // Where codes can be texted nobody needs one.
  'people.askForLink': { may: 'tenant', ask: async (h) => { h.w.platform.revealCodes = false; await h.w.db.delete(schema.sessions).where(eq(schema.sessions.userId, h.people.family.userId)); return { residentId: h.rows.family } } },
  'people.setListed': { may: 'tenant', ask: (h) => ({ residentId: h.rows.family, listed: false }) },
  'people.saveMyVehicle': { may: 'tenant', ask: (h) => ({ unitId: h.units.home.id, kind: 'bike', number: 'RJ14AB1234' }) },
  'people.removeMyVehicle': { may: 'tenant', ask: (h) => ({ vehicleId: h.ids.vehicle }) },
  'people.directory': { may: 'members', ask: () => ({}) },

  // ── Money ──────────────────────────────────────────────────────────
  'billing.myBills': { may: FLAT, ask: (h) => ({ unitId: h.units.home.id }) },
  'billing.invoice': { may: `${FLAT} ${MONEY}`, ask: (h) => ({ invoiceId: h.ids.invoice }) },
  'billing.claim': { may: FLAT, ask: (h) => ({ unitId: h.units.home.id, amountPaise: 100_00, method: 'upi', reference: '999988887777', paidOn: h.today }) },
  'billing.receipt': {
    'of their own': { may: `${FLAT} helpdesk ${MONEY}`, ask: (h) => ({ paymentId: h.ids.paid }) },
    'of the family before': { may: `landlord helpdesk ${MONEY}`, ask: (h) => ({ paymentId: h.old.payment }) },
  },
  'billing.rates': { may: `residents ${MONEY}` },
  'billing.overview': { may: MONEY },
  'billing.invoices': { may: MONEY, ask: () => ({}) },
  'billing.payments': { may: MONEY, ask: () => ({}) },
  'billing.dues': { may: MONEY, ask: () => ({}) },
  'billing.account': { may: `helpdesk ${MONEY}`, ask: (h) => ({ unitId: h.units.home.id }) },
  'billing.preview': { may: 'accountant admin', ask: (h) => ({ month: h.today.slice(0, 7) }) },
  'billing.issue': { may: 'accountant admin', ask: (h) => ({ month: h.today.slice(0, 7) }) },
  'billing.voidInvoice': { may: 'accountant admin', ask: (h) => ({ invoiceId: h.ids.invoice, reason: 'The size was wrong' }) },
  'billing.record': { may: 'accountant helpdesk admin', ask: (h) => ({ unitId: h.units.home.id, amountPaise: 100_00, method: 'cash' }) },
  'billing.decide': { may: 'accountant admin', ask: (h) => ({ paymentId: h.ids.claim, decision: 'confirm' }) },
  'billing.bounce': { may: 'accountant admin', ask: (h) => ({ paymentId: h.ids.paid, reason: 'Not enough money' }) },
  'billing.cancelPayment': { may: 'accountant admin', ask: (h) => ({ paymentId: h.ids.paid, reason: 'The wrong flat' }) },
  'billing.remind': { may: 'accountant admin', ask: (h) => ({ unitIds: [h.units.home.id] }) },
  'billing.charges': { may: MONEY, ask: () => ({}) },
  'billing.addCharge': { may: 'accountant admin', ask: (h) => ({ unitId: h.units.home.id, label: 'A new key', amountPaise: 50_00 }) },
  'billing.waiveCharge': { may: 'accountant admin', ask: (h) => ({ chargeId: h.ids.charge, reason: 'A mistake' }) },
  // Only until the first bill is out.
  'billing.setFirstRate': { may: 'accountant admin', ask: async (h) => { for (const t of [schema.rateChanges, schema.invoices]) await h.w.db.delete(t).where(eq(t.societyId, h.soc.id)); return { perSqftPaise: 205 } } },
  'billing.changeRates': { may: 'accountant admin', ask: (h) => ({ perSqftPaise: 205, effectiveOn: addDays(h.today, 40), reason: 'Diesel costs more' }) },

  'expenses.list': { may: `supervisor ${MONEY}`, ask: () => ({}) },
  'expenses.vendors': { may: `supervisor ${MONEY}` },
  'expenses.add': { may: 'accountant supervisor admin', ask: (h) => ({ category: 'diesel', title: 'Diesel', amountPaise: 900_00, on: h.today }) },
  'expenses.decide': { may: 'admin hq committee', ask: (h) => ({ expenseId: h.ids.expense, decision: 'approve' }) },
  'expenses.markPaid': { may: 'accountant admin', ask: async (h) => { await h.staff.admin.api.expenses.decide({ expenseId: h.ids.expense, decision: 'approve' }); return { expenseId: h.ids.expense } } },
  'expenses.summary': { may: MONEY, ask: () => ({}) },
  'expenses.whereItGoes': { may: `residents ${MONEY}`, ask: () => ({}) },

  // ── The community ──────────────────────────────────────────────────
  'community.notices': {
    'sent to me': { may: 'members', ask: () => ({}) },
    'sent to anyone': { may: OFFICE, ask: () => ({ view: 'all' }) },
  },
  'community.notice': {
    'for residents': { may: `residents ${OFFICE}`, ask: (h) => ({ noticeId: h.ids.notice }) },
    'for staff': { may: 'staff hq', ask: (h) => ({ noticeId: h.ids.staffNotice }) },
  },
  'community.readNotice': { may: `residents ${OFFICE}`, ask: (h) => ({ noticeId: h.ids.notice }) },
  'community.ackNotice': { may: 'residents', ask: (h) => ({ noticeId: h.ids.notice }) },
  'community.rsvp': { may: 'residents', ask: (h) => ({ noticeId: h.ids.notice, answer: 'yes' }) },
  'community.publish': { may: OFFICE, ask: () => ({ kind: 'general', title: 'Water', body: 'Off at ten' }) },
  'community.noticeStats': { may: OFFICE, ask: (h) => ({ noticeId: h.ids.notice }) },
  'community.removeNotice': { may: OFFICE, ask: (h) => ({ noticeId: h.ids.notice }) },
  'community.polls': { may: 'members', ask: () => ({}) },
  'community.vote': { may: FLAT, ask: (h) => ({ pollId: h.ids.poll, unitId: h.units.home.id, optionId: 'o1' }) },
  'community.createPoll': { may: 'admin', ask: (h) => ({ question: 'Tea or coffee?', options: ['Tea', 'Coffee'], closesAt: new Date(h.w.clock.getTime() + DAY) }) },
  'community.closePoll': { may: 'admin', ask: (h) => ({ pollId: h.ids.poll }) },
  'community.documents': { may: 'members', ask: () => ({}) },
  'community.addDocument': { may: 'helpdesk admin', ask: async (h) => ({ title: 'Rules', category: 'rules', fileId: await upload(h.w, h.soc.id, h.staff.admin, 'document') }) },
  'community.removeDocument': { may: 'helpdesk admin', ask: (h) => ({ documentId: h.ids.document }) },
  'community.pulse': { may: 'members' },
  'community.answerPulse': { may: 'tenant before neighbour committee', ask: async (h) => { await h.w.db.delete(schema.pulses).where(eq(schema.pulses.id, h.ids.pulse)); return { score: 9 } } },
  'community.pulseResults': { may: DASHBOARD, ask: () => ({}) },
  'community.followUp': { may: OFFICE, ask: (h) => ({ pulseId: h.ids.pulse }) },

  'amenities.list': { may: 'members' },
  'amenities.slots': {
    'to look': { may: 'members', ask: (h) => ({ amenityId: h.ids.court, day: h.today }) },
    'for the flat': { may: 'tenant helpdesk admin', ask: (h) => ({ amenityId: h.ids.court, day: h.today, unitId: h.units.home.id }) },
  },
  'amenities.book': { may: 'tenant', ask: (h) => ({ amenityId: h.ids.court, unitId: h.units.home.id, startsAt: new Date(h.ids.slot.getTime() + DAY) }) },
  'amenities.cancel': { may: 'tenant helpdesk admin', ask: (h) => ({ bookingId: h.ids.booking, reason: 'Repairs' }) },
  'amenities.mine': { may: 'members' },
  'amenities.calendar': { may: 'helpdesk admin', ask: () => ({}) },
  'amenities.booking': { may: 'helpdesk admin', ask: (h) => ({ bookingId: h.ids.booking }) },
  'amenities.decide': { may: 'helpdesk admin', ask: (h) => ({ bookingId: h.ids.booking, answer: 'confirm' }) },
  'amenities.bookFor': { may: 'helpdesk admin', ask: (h) => ({ amenityId: h.ids.court, unitId: h.units.home.id, startsAt: new Date(h.ids.slot.getTime() + DAY) }) },
  'amenities.save': { may: 'admin', ask: () => court },
  'amenities.setStatus': { may: 'admin', ask: (h) => ({ amenityId: h.ids.court, status: 'closed', note: 'Repairs' }) },

  // ── Running the place ──────────────────────────────────────────────
  'society.overview': { may: DASHBOARD },
  'society.facade': {
    complaints: { may: DASHBOARD, ask: () => ({ lens: 'complaints' }) },
    dues: { may: MONEY, ask: () => ({ lens: 'dues' }) },
    visitors: { may: 'supervisor helpdesk admin hq', ask: () => ({ lens: 'visitors' }) },
  },
  'society.feed': { may: DASHBOARD },
  'society.settings': { may: 'admin hq' },
  'society.saveSettings': { may: 'admin hq', ask: () => ({ features: { wellbeing: true, childExit: false } }) },
  'society.audit': { may: 'admin hq', ask: () => ({}) },

  'org.portfolio': { may: HEAD_OFFICE },
  'org.createSociety': {
    may: HEAD_OFFICE,
    ask: () => ({ name: 'Neem Court', code: 'NEC', kind: 'family', tree: 'neem', city: 'Jaipur', state: 'Rajasthan', towers: [{ name: 'A', floors: 1, perFloor: 2, area: 900 }], admin: { name: 'Mohan Lal', phone: '9855588887' } }),
  },
  'org.updateSociety': { may: HEAD_OFFICE, ask: (h) => ({ societyId: h.soc.id, city: 'Ajmer' }) },
  'org.goLive': { may: HEAD_OFFICE, ask: async (h) => { await h.w.db.update(schema.societies).set({ status: 'onboarding' }).where(eq(schema.societies.id, h.soc.id)); return { societyId: h.soc.id } } },
  'org.broadcast': { may: HEAD_OFFICE, ask: () => ({ everySociety: true, kind: 'general', title: 'Hello', body: 'From all of us' }) },
  'org.admins': { may: HEAD_OFFICE },
  'org.inviteAdmin': { may: HEAD_OFFICE, ask: (h) => ({ societyId: h.soc.id, name: 'Mohan Lal', phone: '9855588887' }) },
  'org.colleagues': { may: HEAD_OFFICE },
  'org.inviteColleague': { may: HEAD_OFFICE, ask: () => ({ name: 'Mohan Lal', phone: '9855588887' }) },
  'org.removeColleague': { may: HEAD_OFFICE, ask: async (h) => ({ membershipId: (await h.w.person('hq', null)).membershipId }) },
  'org.audit': { may: HEAD_OFFICE, ask: () => ({}) },
  'org.handovers': { may: `helpdesk admin ${HEAD_OFFICE}`, ask: () => ({}) },
  'org.saveHandover': { may: `helpdesk admin ${HEAD_OFFICE}`, ask: (h) => ({ id: h.ids.handover, unitId: h.units.empty.id, ownerName: 'Ritu Rao', possessionOn: h.today }) },
  'org.tickStep': { may: `helpdesk admin ${HEAD_OFFICE}`, ask: (h) => ({ handoverId: h.ids.handover, step: 'profile', done: true }) },

  // ── Help ───────────────────────────────────────────────────────────
  'care.raiseSos': { may: 'waiting residents staff', ask: () => ({ kind: 'medical' }) },
  'care.mySos': { may: 'waiting members' },
  // The tenant pressed. Whoever lived there before, or owns the flat and has let it, was not told.
  'care.alert': { may: `${LOG} tenant`, ask: (h) => ({ alertId: h.ids.sos }) },
  'care.cancelSos': {
    may: 'tenant',
    ask: async (h) => {
      await h.staff.guard.api.care.resolveSos({ alertId: h.ids.sos, outcome: 'She is well' })
      return { alertId: (await h.people.tenant.api.care.raiseSos({ kind: 'other' })).id }
    },
  },
  'care.active': { may: LOG },
  'care.ackSos': { may: LOG, ask: (h) => ({ alertId: h.ids.sos }) },
  'care.handBackSos': { may: LOG, ask: (h) => ({ alertId: h.ids.sos }) },
  'care.resolveSos': { may: LOG, ask: (h) => ({ alertId: h.ids.sos, outcome: 'She is well' }) },
  'care.sosHistory': { may: LOG, ask: () => ({}) },
  'care.myCheckIn': { may: 'members' },
  // The neighbour is the one on the morning list.
  'care.checkIn': { may: 'neighbour' },
  'care.board': { may: OFFICE },
  'care.markOk': { may: OFFICE, ask: (h) => ({ residentId: h.rows.neighbour, via: 'call' }) },

  'reports.desk': { may: DASHBOARD, ask: month },
  'reports.gate': { may: DASHBOARD, ask: month },
  'reports.csv': {
    tickets: { may: COMPLAINTS, ask: (h) => ({ ...month(h), report: 'tickets' }) },
    invoices: { may: MONEY, ask: (h) => ({ ...month(h), report: 'invoices' }) },
    payments: { may: MONEY, ask: (h) => ({ ...month(h), report: 'payments' }) },
    visits: { may: 'supervisor helpdesk admin hq', ask: (h) => ({ ...month(h), report: 'visits' }) },
    expenses: { may: MONEY, ask: (h) => ({ ...month(h), report: 'expenses' }) },
  },
}

/** Who may open a picture, going by who may see the thing it belongs to. */
export const PICTURES: { [what: string]: { id: (h: House) => string; may: string } } = {
  'a visitor': { id: (h) => h.files.visitor, may: `tenant ${LOG} away` },
  'a visitor of the family before': { id: (h) => h.old.visitPhoto, may: `${LOG} away` },
  'a parcel': { id: (h) => h.files.parcel, may: `tenant ${LOG} away` },
  'a parcel of the family before': { id: (h) => h.old.parcelPhoto, may: `${LOG} away` },
  'the helper of the flat': { id: (h) => h.files.helper, may: `tenant ${LOG} away` },
  // The guard took it on the round.
  'something wrong on a round': { id: (h) => h.files.patrol, may: 'guard supervisor admin hq away' },
  // The technician took it.
  'an incident': { id: (h) => h.files.incident, may: 'technician supervisor helpdesk admin hq away' },
  'a complaint about the flat': { id: (h) => h.files.ticket, may: `${FLAT} technician ${COMPLAINTS} away` },
  // Whoever took a picture may always open it.
  'a finished complaint of the family before': { id: (h) => h.old.ticketPhoto, may: `landlord before technician ${COMPLAINTS} away` },
  'a complaint about a shared area': { id: (h) => h.files.shared, may: 'members away' },
  'a complaint about a guard': { id: (h) => h.files.personal, may: `tenant ${COMPLAINTS} away` },
  'a machine': { id: (h) => h.files.upkeep, may: `${UPKEEP} away` },
  'the scan of a licence': { id: (h) => h.files.licence, may: `${UPKEEP} away` },
  'a payment': { id: (h) => h.files.payment, may: `tenant helpdesk ${MONEY} away` },
  'a bill of the society': { id: (h) => h.files.bill, may: `supervisor ${MONEY} away` },
  'a paper for staff': { id: (h) => h.files.staffPaper, may: 'staff hq away' },
  'a paper for owners': { id: (h) => h.files.ownersPaper, may: `landlord before neighbour committee ${OFFICE} away` },
}

/** Things that must never turn up in an answer to anybody else, whatever they ask. `word` is how they look inside an answer. */
export const PRIVATE: { [what: string]: { word: (h: House) => string; may: string } } = {
  'what the family in the flat writes': { word: () => THEIRS, may: `${FLAT} committee staff hq away` },
  'what the family before wrote': { word: () => BEFORE, may: 'before landlord committee staff hq away' },
  'the number the family before left with a complaint': { word: () => '9855500004', may: `technician supervisor ${OFFICE}` },
  'the number of the tenant': { word: (h) => h.people.tenant.phone, may: `tenant landlord guard technician supervisor ${OFFICE}` },
  'the number of a visitor': { word: () => '9855511112', may: `tenant ${OFFICE}` },
  'that a flat complained about a visit': { word: () => 'named our flat for fun', may: 'tenant supervisor helpdesk admin hq away' },
  'the number of a guest with a pass': { word: () => '9855511113', may: `tenant ${OFFICE}` },
  // Guards ring it while the flat has not answered.
  'the phone in the flat': { word: () => '9855511111', may: `tenant guard supervisor ${OFFICE}` },
  'the number of the movers': { word: () => '9855511115', may: `${FLAT} ${OFFICE}` },
  'the code that closes a complaint': { word: () => `"${CLOSE_CODE}"`, may: 'tenant' },
  'the code of a parcel': { word: () => `"${PARCEL_CODE}"`, may: 'tenant' },
  'the code of a pass': { word: (h) => `"${h.ids.passCode}"`, may: 'tenant' },
  'what the sticker at a checkpoint says': { word: (h) => h.ids.checkpointCode, may: 'supervisor admin hq' },
  'the ID of a helper': { word: () => '"7391"', may: 'helpdesk admin' },
  'why somebody is on leave': { word: () => 'Kidneystone', may: 'technician supervisor admin hq' },
  'a note among staff': { word: () => 'hard to please', may: `technician supervisor ${OFFICE}` },
  'what a vendor costs': { word: () => '77700000', may: `supervisor ${MONEY}` },
  'how the family before paid': { word: () => '111122223333', may: `before landlord helpdesk ${MONEY}` },
  'the reference of a payment': { word: () => '444455556666', may: `${FLAT} helpdesk ${MONEY}` },
}
