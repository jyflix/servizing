import type { Skill } from '@shared/catalog'
import type { CheckItem, CheckResult } from '@shared/settings'
import type { AssetKind, ReadingKind } from '@shared/upkeep'
import { PUMP_CHECK, pumpCheckedAt } from './gulmohar'
import type { Soc, Worker } from './people'
import type { Row } from './save'
import { shiftStart, type Rota } from './shifts'
import { Dice, later } from './tools'
import { STORE } from './words'

const code = (soc: Soc) => soc.p.code.toLowerCase()

// ── Vendors ──────────────────────────────────────────────────────────
interface VendorSpec {
  key: string
  name: string
  service: string
  contact: string
  yearly: number
  /** Days since the contract began and until it ends. Null when they are called as needed. */
  contract: [number, number] | null
  /** Only in the main society. */
  main?: boolean
}
const VENDORS: VendorSpec[] = [
  { key: 'lifts', name: 'Sarathi Elevators', service: 'Lift service and repair', contact: 'Manoj, service desk', yearly: 4_90_000, contract: [190, 175] },
  { key: 'power', name: 'Urja Power Systems', service: 'Generators and electrical panels', contact: 'Sadiq', yearly: 1_38_000, contract: [240, 125] },
  { key: 'water', name: 'Nirmal Dhara Services', service: 'Sewage plant and water softener', contact: 'Ishwar', yearly: 2_64_000, contract: [100, 265] },
  { key: 'fire', name: 'Kavach Fire Safety', service: 'Fire alarm, pumps and extinguishers', contact: 'Rohit', yearly: 96_000, contract: [321, 44], main: true },
  { key: 'cameras', name: 'Nazar Camera Systems', service: 'Cameras and gate barriers', contact: 'Bobby', yearly: 72_000, contract: [150, 215], main: true },
  { key: 'pool', name: 'Neelam Pool Care', service: 'Pool cleaning and water tests', contact: 'Sagar', yearly: 84_000, contract: [60, 305], main: true },
  { key: 'pest', name: 'Chaukas Pest Care', service: 'Monthly pest control', contact: 'Dinesh', yearly: 66_000, contract: [275, 90], main: true },
  { key: 'guards', name: 'Prahari Guarding', service: 'Uniforms, training and stand-in guards', contact: 'Head office, Jaipur', yearly: 1_44_000, contract: [205, 160], main: true },
  { key: 'tankers', name: 'Jal Seva Tankers', service: 'Water tankers', contact: 'Bhola', yearly: 0, contract: null, main: true },
  { key: 'supplies', name: 'Ujala Supplies', service: 'Cleaning material', contact: 'Counter', yearly: 0, contract: null, main: true },
  { key: 'plants', name: 'Hariyali Nursery', service: 'Plants, manure and tools', contact: 'Panditji', yearly: 0, contract: null, main: true },
]
export const vendorId = (soc: Soc, key: string): string | null => (soc.rows.vendors.some((v) => v.id === `vnd_${code(soc)}_${key}`) ? `vnd_${code(soc)}_${key}` : null)

function hireVendors(soc: Soc) {
  const { clock, d, p, rows, phones } = soc
  const hasLifts = p.towers[0]!.floors > 4
  for (const v of VENDORS) {
    if ((v.main && p.code !== 'GUL') || (v.key === 'lifts' && !hasLifts)) continue
    const size = p.code === 'GUL' ? 1 : p.kind === 'premium' ? 2.4 : 0.6
    // The smaller stories end their contracts on days of their own.
    const [since, left] = v.contract ?? [0, 0]
    const move = p.code === 'GUL' ? 0 : d.int(20, 90)
    rows.vendors.push({
      id: `vnd_${code(soc)}_${v.key}`, societyId: soc.id, name: v.name, service: v.service, contact: v.contact, phone: phones.next(), contractFrom: v.contract ? clock.day(-since + move) : null, contractTo: v.contract ? clock.day(left + move) : null,
      yearlyPaise: Math.round((v.yearly * size) / 1000) * 1000_00, createdAt: clock.at(-Math.max(since - move, 90) - 3, '12:10'),
    })
  }
}

// ── Equipment ────────────────────────────────────────────────────────
interface AssetSpec {
  key: string
  name: string
  kind: AssetKind
  place: string
  make: string
  model: string
  vendor?: string
}
const MAKES: Partial<Record<AssetKind, [make: string, model: string]>> = {
  lift: ['Sarathi', 'S8 passenger'], dg: ['Urja', 'U250 silent'], pump: ['Dhara', 'D75'], stp: ['Nirmal', 'Aerobic 90'], wtp: ['Nirmal', 'Soft 40'], transformer: ['Urja', 'T630'], panel: ['Urja', 'LT main'], fire: ['Kavach', 'K12'], pool: ['Neelam', 'Sand 24'], cctv: ['Nazar', 'N64'], gate: ['Nazar', 'Boom 5'], solar: ['Surya', 'Roof 48'], hvac: ['Shital', 'Ducted 8'],
}
const asset = (key: string, name: string, kind: AssetKind, place: string, vendor?: string): AssetSpec => ({ key, name, kind, place, make: MAKES[kind]?.[0] ?? '', model: MAKES[kind]?.[1] ?? '', vendor })

function register(soc: Soc): void {
  const { clock, d, p, rows } = soc
  const main = p.code === 'GUL'
  const lifts = p.towers.flatMap((t) => (t.floors <= 4 ? [] : (main && t.floors > 8) || p.kind === 'premium' ? [1, 2] : [1]).map((n) => asset(`lift_${t.name.toLowerCase()}${n}`, `Lift ${t.name}${n}`, 'lift', `Tower ${t.name}`, 'lifts')))
  const list = [
    ...lifts,
    asset('dg_1', 'Generator 1', 'dg', 'Generator room', 'power'), ...(main || p.kind === 'premium' ? [asset('dg_2', 'Generator 2', 'dg', 'Generator room', 'power')] : []),
    asset('pump_1', 'Water pump 1', 'pump', 'Pump room'), asset('pump_2', 'Water pump 2', 'pump', 'Pump room'), asset('stp', 'Sewage plant', 'stp', 'Behind the service gate', 'water'), asset('panel', 'Main electrical panel', 'panel', 'Electrical room', 'power'),
    asset('alarm', 'Fire alarm panel', 'fire', 'Main gate', 'fire'),
    ...(main
      ? [
          asset('borewell', 'Borewell pump', 'pump', 'Near Tower D'), asset('firepump', 'Fire pump', 'fire', 'Pump room', 'fire'), asset('softener', 'Water softener', 'wtp', 'Pump room', 'water'), asset('transformer', 'Transformer', 'transformer', 'Electrical yard', 'power'), asset('pool', 'Pool filter', 'pool', 'Swimming pool', 'pool'),
          asset('cameras', 'Cameras and recorder', 'cctv', 'Security room', 'cameras'), asset('barrier_1', 'Main gate barrier', 'gate', 'Main gate', 'cameras'), asset('barrier_2', 'Service gate barrier', 'gate', 'Service gate', 'cameras'), asset('solar', 'Solar panels', 'solar', 'Tower B terrace'), asset('clubac', 'Clubhouse air conditioner', 'hvac', 'Clubhouse'),
        ]
      : []),
  ]
  const trouble: Record<string, [Row<'assets'>['status'], string]> = {
    'GUL lift_a2': ['down', 'Door motor has burnt out. A new one is on its way.'], 'GUL pump_2': ['attention', 'Seal is dripping. Pump 1 is carrying the load.'],
    'JAC lift_b2': ['down', 'Waiting for a drive card from the company.'], 'PAL pump_1': ['down', 'Motor winding has burnt. Sent for repair.'], 'KAC dg_1': ['attention', 'Battery is weak. It took three tries to start.'],
  }
  const seen = new Map<string, number>()
  for (const a of list) {
    const n = (seen.get(a.kind) ?? 0) + 1
    seen.set(a.kind, n)
    const [status, note] = trouble[`${p.code} ${a.key}`] ?? ['running', '']
    // Where the first keys are only being given now, the machines went in a few months ago.
    const installedOn = p.since ? `${p.since}-0${d.int(1, 3)}-1${d.int(0, 9)}` : clock.day(-60 - 30 * d.int(0, 2) - d.int(0, 9))
    const year = Number(installedOn.slice(0, 4))
    rows.assets.push({
      id: `ast_${code(soc)}_${a.key}`, societyId: soc.id, name: a.name, kind: a.kind, place: a.place, make: a.make, model: a.model, serial: `${a.make.slice(0, 2).toUpperCase()}${year % 100}-${d.digits(5)}`, installedOn, warrantyTill: `${year + 2}-03-31`,
      vendorId: a.vendor ? vendorId(soc, a.vendor) : null, code: `${a.kind.toUpperCase()}-${n}`, status, note, createdAt: clock.at(-140, '11:00'),
    })
  }
}

// ── Upkeep ───────────────────────────────────────────────────────────
const tick = (label: string): Omit<CheckItem, 'id'> => ({ label, kind: 'tick' })
const reading = (label: string, unit: string, min: number, max: number): Omit<CheckItem, 'id'> => ({ label, kind: 'number', unit, min, max })
interface PlanSpec {
  asset?: string
  title: string
  every: number
  skill: Skill
  /** Days until it is due next. */
  next: number
  checks: Omit<CheckItem, 'id'>[]
  /** Given to one person by name. */
  who?: string
  /** When in the day it is usually done. */
  at?: string
}
const LIFT_CHECKS = [tick('Doors open and close smoothly'), tick('Alarm and intercom answer'), tick('Rescue device brings it to a floor'), reading('Levelling at the ground floor', 'mm', 0, 8), tick('Guide rails greased')]
const DG_CHECKS = [reading('Oil pressure', 'bar', 2, 5), reading('Coolant temperature', '°C', 60, 92), reading('Battery', 'volt', 12, 14.5), reading('Diesel in the tank', '%', 40, 100), tick('Took the load within 15 seconds')]
const PUMP_CHECKS = [reading(PUMP_CHECK.item, 'bar', 2, 4), reading('Motor current', 'amp', 6, 14), tick('No leak at the seal'), tick('Runs without noise')]
const MAIN_PLANS: PlanSpec[] = [
  { asset: 'stp', title: 'Daily round', every: 1, skill: 'plant', next: 0, at: '08:20', checks: [reading('pH at the outlet', '', 6.5, 8.5), tick('Blower running'), tick('No smell at the fence'), reading('Sludge level', '%', 10, 60)] },
  { asset: 'borewell', title: 'Weekly check', every: 7, skill: 'plumber', next: 0, who: 'ramesh', at: '11:30', checks: [reading('Water level', 'feet', 90, 180), reading('Motor current', 'amp', 8, 16), tick('No leak at the joints')] },
  { title: 'Leak round: risers and terrace pipes', every: 14, skill: 'plumber', next: -1, at: '15:20', checks: [tick('Tower A, both risers'), tick('Tower B, both risers'), tick('Tower C, both risers'), tick('Tower D, both risers'), tick('Terrace tanks and overflow pipes')] },
  ...(['a1', 'a2', 'b1', 'b2', 'c1', 'c2', 'd1'] as const).map((n, i): PlanSpec => ({ asset: `lift_${n}`, title: 'Monthly service', every: 30, skill: 'lift', next: 3 + i * 4, who: 'irfan', at: '12:10', checks: LIFT_CHECKS })),
  { asset: 'dg_1', title: 'Weekly test run', every: 7, skill: 'electrician', next: 2, at: '11:00', checks: DG_CHECKS },
  { asset: 'dg_2', title: 'Weekly test run', every: 7, skill: 'electrician', next: 4, at: '11:20', checks: DG_CHECKS },
  { asset: 'firepump', title: 'Monthly test run', every: 30, skill: 'electrician', next: 6, at: '10:40', checks: [reading('Pressure at the hydrant', 'bar', 3.5, 7), tick('Starts by itself when pressure drops'), tick('Hose boxes complete')] },
  { asset: 'alarm', title: 'Alarm test', every: 30, skill: 'electrician', next: 11, at: '16:10', checks: [tick('Smoke detector, one on each floor'), tick('Hooter heard in every tower'), tick('Battery holds for ten minutes')] },
  { asset: 'panel', title: 'Tighten and check for heat', every: 90, skill: 'electrician', next: 22, at: '13:40', checks: [tick('All joints tight'), reading('Hottest joint', '°C', 20, 65)] },
  { asset: 'softener', title: 'Salt and hardness', every: 7, skill: 'plant', next: 3, at: '09:30', checks: [reading('Hardness', 'ppm', 20, 120), tick('Salt filled')] },
  { asset: 'pool', title: 'Water test', every: 2, skill: 'plant', next: 1, at: '06:50', checks: [reading('pH', '', 7.2, 7.8), reading('Chlorine', 'ppm', 1, 3), tick('Filter washed')] },
  { asset: 'cameras', title: 'Camera round', every: 14, skill: 'electrician', next: 9, at: '14:30', checks: [tick('All cameras show a picture'), tick('Thirty days of recording'), tick('Clock is right')] },
  { asset: 'solar', title: 'Wash the panels', every: 14, skill: 'housekeeping', next: 5, at: '07:20', checks: [tick('All panels washed'), tick('No crack or loose wire')] },
  { title: 'Overhead tanks: clean and disinfect', every: 180, skill: 'plant', next: 1, who: 'santosh', at: '10:30', checks: [tick('Tower A tank'), tick('Tower B tank'), tick('Tower C tank'), tick('Tower D tank'), reading('Chlorine after filling', 'ppm', 0.2, 1)] },
  { title: 'Play area safety check', every: 30, skill: 'gardener', next: 8, at: '16:30', checks: [tick('Swings and chains'), tick('Slide, no sharp edges'), tick('Sand is clean')] },
]
const SMALL_PLANS: PlanSpec[] = [
  { asset: 'dg_1', title: 'Weekly test run', every: 7, skill: 'electrician', next: 2, at: '11:00', checks: DG_CHECKS },
  { asset: 'pump_1', title: 'Weekly check', every: 7, skill: 'plumber', next: 3, at: '10:20', checks: PUMP_CHECKS },
  { asset: 'alarm', title: 'Alarm test', every: 30, skill: 'electrician', next: 9, at: '15:10', checks: [tick('Hooter heard in every tower'), tick('Battery holds for ten minutes')] },
]

/** Answers that pass. */
const passing = (soc: Soc, checks: CheckItem[]): CheckResult[] =>
  checks.map(({ id, kind, min = 0, max = 0 }) => (kind === 'tick' ? { id, ok: true } : { id, ok: true, value: Math.round((min + (max - min) * soc.d.between(0.25, 0.75)) * 10) / 10 }))

/** Plans with everything done under them, and the work that is due in the coming week. */
function maintain(soc: Soc, rota: Rota): void {
  const { rows, clock, p } = soc
  const main = p.code === 'GUL'
  const lifts = rows.assets.filter((a) => a.societyId === soc.id && a.kind === 'lift')
  const plans: PlanSpec[] = main
    ? [{ asset: 'pump_2', title: PUMP_CHECK.title, every: 1, skill: 'plant', next: 0, at: '07:35', checks: PUMP_CHECKS }, ...MAIN_PLANS]
    : [...lifts.map((a, i): PlanSpec => ({ asset: a.id!.slice(`ast_${code(soc)}_`.length), title: 'Monthly service', every: 30, skill: 'lift', next: 2 + i * 3, at: '12:10', checks: LIFT_CHECKS })), ...SMALL_PLANS]
  for (const plan of plans) {
    const id = soc.newId('pln')
    const assetId = plan.asset ? `ast_${code(soc)}_${plan.asset}` : null
    const checklist: CheckItem[] = plan.checks.map((c, i) => ({ id: `c${i + 1}`, ...c }))
    const assigneeId = plan.who ? soc.worker(plan.who).userId : null
    const [hour, crew] = [plan.at ?? '11:00', soc.staff.filter((w) => w.skills?.includes(plan.skill))]
    const fallback = soc.staff.filter((w) => w.skills?.includes('multi_skill'))
    // Something done every day is done for today once its hour has passed.
    const doneToday = plan.every === 1 && plan.next === 0 && clock.last(hour, 40) >= clock.at(0, 0)
    const next = doneToday ? 1 : plan.next
    rows.upkeepPlans.push({ id, societyId: soc.id, assetId, title: plan.title, everyDays: plan.every, skill: plan.skill, checklist, assigneeId, nextOn: clock.day(next), createdAt: clock.at(-130, '12:00') })
    const order = (day: number): Row<'workOrders'> => ({ id: soc.newId('wrk'), societyId: soc.id, planId: id, assetId, title: plan.title, dueOn: clock.day(day), checklist, results: [], assigneeId, status: 'due', startedAt: null, doneAt: null, note: '', createdAt: clock.at(Math.min(day - 7, clock.minute >= 300 ? 0 : -1), '05:00') })
    if (next <= 7) rows.workOrders.push(order(next))

    for (let day = next - plan.every; day >= (plan.every === 1 ? -30 : main ? -92 : -45); day -= plan.every) {
      const who = [...crew, ...fallback].find((w) => rota.came(w, day) && w.shift !== 'C') ?? crew[0] ?? fallback[0]!
      const doneAt = doneOn(soc, who, day, hour)
      if (doneAt > clock.now) continue
      rows.workOrders.push({ ...order(day), status: 'done', results: passing(soc, checklist), assigneeId: who.userId, startedAt: later(doneAt, -soc.d.int(8, 40)), doneAt })
    }
  }
}
/** At the usual hour if that is in their shift, or soon after they come in. */
function doneOn(soc: Soc, who: Worker, day: number, hour: string): Date {
  const usual = soc.clock.at(day, hour)
  const opens = shiftStart(who.shift) + 25
  return soc.clock.timeOf(usual) >= opens ? usual : soc.clock.at(day, opens + soc.d.int(0, 20))
}

/** This morning's pump check found something, raised a complaint and flagged the machine. */
export function failPumpCheck(soc: Soc, ticket: { id: string; number: number }): void {
  const at = pumpCheckedAt(soc)
  const work = soc.rows.workOrders.find((w) => w.assetId === 'ast_gul_pump_2' && w.dueOn === soc.clock.day(soc.clock.offset(at)))!
  const santosh = soc.worker('santosh')
  Object.assign(work, { doneAt: at, startedAt: later(at, -14), assigneeId: santosh.userId, ticketId: ticket.id, note: 'The seal is dripping. Pump 1 is carrying the load.', results: work.results!.map((r) => (r.id === 'c1' ? { ...r, ok: false, value: PUMP_CHECK.value } : r)) })
  soc.audit(at, santosh, 'upkeep.failed', 'work_order', work.id, `${santosh.name} found a problem during "${PUMP_CHECK.title}" on ${PUMP_CHECK.pump}: ${PUMP_CHECK.item}: ${PUMP_CHECK.value} bar, should be ${PUMP_CHECK.range}. Complaint #${ticket.number} was raised`, { ticket })
}

// ── Papers and figures ───────────────────────────────────────────────
function licence(soc: Soc): void {
  const { rows, clock, d, p } = soc
  for (const [title, authority, left] of p.licences) {
    const letters = title.split(' ').map((w) => w[0]!.toUpperCase()).join('').slice(0, 3)
    // Most are good for a year. One with more than that left was given for five.
    const issued = left - (left < 365 ? 365 : 5 * 365)
    rows.compliances.push({ id: soc.newId('lic'), societyId: soc.id, title, authority, number: `${letters}/${clock.day(issued).slice(0, 4)}/${d.digits(4)}`, issuedOn: clock.day(issued), expiresOn: clock.day(left), createdAt: clock.at(Math.min(issued + 5, -20), '15:00') })
  }
}

/** The plant-room log book, one line a day for each meter. */
function logReadings(soc: Soc): void {
  const { rows, clock, d, p } = soc
  if (!p.bills.months) return
  const main = p.code === 'GUL'
  // Dice of its own, so that nothing else in the story falls differently because somebody looked into a tank.
  const water = new Dice([...p.code].reduce((n, c) => n * 31 + c.charCodeAt(0), 7))
  const homes = soc.livedIn.length
  const by = (soc.staff.find((w) => w.skills?.includes('plant')) ?? soc.worker('multi') ?? soc.office('supervisor')).userId
  const written = clock.last('08:30')
  const last = clock.offset(written)
  for (let day = last; day > (main ? -30 : -14); day--) {
    const cuts = d.draw([[0, 5], [1, 3], [2, 2], [4, 1]])
    const figures: Partial<Record<ReadingKind, number>> = {
      grid_kwh: Math.round(homes * d.between(17, 21)), water_kl: Math.round(homes * d.between(0.52, 0.62)), diesel_l: cuts * 17,
      ...(main ? { dg_hours: cuts, tankers: d.draw([[0, 5], [1, 3], [2, 2]]), stp_kl: Math.round(homes * d.between(0.38, 0.46)), solar_kwh: d.int(168, 262) } : {}),
    }
    // Tankers are called when the tanks are low.
    const tankers = figures.tankers ?? 0
    figures.tank_pct = tankers === 2 && day < last ? water.int(33, 46) : tankers ? water.int(48, 64) : water.int(68, 97)
    // Two weeks ago the dosing pump ran dry over a weekend.
    figures.chlorine_ppm = main && last - day > 12 && last - day < 15 ? 0.1 : water.int(3, 7) / 10
    for (const [kind, value] of Object.entries(figures) as [ReadingKind, number][]) rows.readings.push({ id: soc.newId('rdg'), societyId: soc.id, kind, day: clock.day(day), value, byUserId: by, createdAt: clock.at(day, '08:30') })
  }
}

/** What goes over the counter for no complaint in particular: every so many days, so much. */
const COUNTER: Record<string, [every: number, qty: number, note: string]> = {
  cleaner: [7, 4, 'Daily use'], bags: [7, 2, 'Daily use'], chlorine: [9, 2, 'Daily use'], bulb: [13, 2, 'Repair in a common area'], coolant: [31, 2, 'Daily use'], paint: [23, 3, 'Repair in a common area'],
}

/** The store's ledger, written so that what came in less what went out is what is on the shelf. */
export function stockUp(soc: Soc): void {
  const { rows, clock, d } = soc
  const anil = soc.worker('anil')
  const boughtOn = clock.at(-41, '16:20')
  for (const { key, ...it } of STORE) {
    const id = `itm_gul_${key}`
    const move = (delta: number, reason: 'bought' | 'corrected' | 'given', note: string, createdAt: Date) => rows.stockMoves.push({ id: soc.newId('mov'), societyId: soc.id, itemId: id, delta, reason, byUserId: anil.userId, note, createdAt })
    const [every, qty, why] = COUNTER[key] ?? [Infinity, 0, '']
    for (let day = 3; day < 98; day += every) move(-qty, 'given', why, clock.at(-day, '09:40'))
    const used = rows.stockMoves.filter((m) => m.itemId === id)
    const before = used.filter((m) => m.createdAt! < boughtOn).reduce((n, m) => n - m.delta, 0)
    const after = used.reduce((n, m) => n - m.delta, 0) - before
    const spare = Math.min(d.int(1, 9), it.qty + after)
    const bought = it.qty + after - spare
    rows.stockItems.push({ id, societyId: soc.id, ...it, createdAt: clock.at(-100, '12:00') })
    if (before + spare) move(before + spare, 'corrected', 'Opening count', clock.at(-100, '12:00'))
    if (bought) move(bought, 'bought', 'Monthly purchase', boughtOn)
  }
}

export function equip(soc: Soc, rota: Rota): void {
  hireVendors(soc)
  register(soc)
  maintain(soc, rota)
  licence(soc)
  logReadings(soc)
}
