import { HANDOVER_STAGES } from '@shared/catalog'
import { quarterOf } from '@shared/sla'
import { plural } from '@shared/money'
import { addMonths, daysBetween, fmtDate, fmtTime, istDay, istWeekday, minutesOf } from '@shared/time'
import { ORG_ID, type Flat, type Soc } from './people'
import { pdf } from './pdf'
import type { Row } from './save'
import { DAY_MINUTES, earliest, later, latest, type Dice } from './tools'

// ── Places to book ───────────────────────────────────────────────────
type Place = Omit<Row<'amenities'>, 'id' | 'societyId' | 'sort' | 'opensAt'> & { key: string; opensAt: string }
const shared = (key: string, name: string, kind: Place['kind'], place: string, capacity: number, opensAt: string, closesAt: string, rules: string[]): Place => ({ key, name, kind, place, capacity, shared: true, opensAt, closesAt, rules })
const court = (key: string, name: string, kind: Place['kind'], place: string): Place => ({ key, name, kind, place, opensAt: '06:00', closesAt: '22:00', rules: ['Wear non-marking shoes.', 'Hand over on time.'] })
const POOL = shared('pool', 'Swimming pool', 'pool', 'Behind the clubhouse', 25, '06:00', '21:00', ['Shower before you get in.', 'Children under 12 need an adult with them.'])
const GYM = shared('gym', 'Gym', 'gym', 'Clubhouse, first floor', 15, '05:00', '22:00', ['Bring a towel.', 'Put the weights back.'])
const HALL: Place = { key: 'hall', name: 'Party hall', kind: 'hall', place: 'Clubhouse, ground floor', slotMinutes: 240, opensAt: '10:00', closesAt: '22:00', pricePaise: 2_500_00, weeklyLimit: 1, advanceDays: 60, needsApproval: true, rules: ['Music stops at 10 pm.', 'Leave the hall clean.', 'Up to 80 guests.'] }
const GUEST_ROOM: Place = { key: 'room', name: 'Guest room', kind: 'guest_room', place: 'Clubhouse, second floor', slotMinutes: 1440, opensAt: '12:00', closesAt: '11:00', pricePaise: 1_200_00, weeklyLimit: 3, advanceDays: 30, needsApproval: true, rules: ['Guests show an ID at the gate.', 'Check out by 11 am.'] }
const BADMINTON = court('badminton', 'Badminton court', 'badminton', 'Clubhouse, back hall')
const PLACES = {
  main: [
    POOL, GYM, BADMINTON, { ...court('tt', 'Table tennis', 'table_tennis', 'Clubhouse, first floor'), capacity: 2 }, HALL, GUEST_ROOM,
    { key: 'lawn', name: 'Clubhouse lawn', kind: 'bbq', place: 'In front of the clubhouse', slotMinutes: 180, opensAt: '16:00', closesAt: '22:00', pricePaise: 800_00, weeklyLimit: 1, advanceDays: 30, rules: ['No loud music.', 'Take the rubbish with you.'] },
    shared('yoga', 'Yoga deck', 'yoga', 'Tower B terrace', 20, '05:30', '09:30', ['Bring your own mat.', 'Phones on silent.']),
  ],
  family: [POOL, GYM, BADMINTON, HALL],
  senior: [shared('yoga', 'Yoga hall', 'yoga', 'Clubhouse', 20, '06:00', '11:00', ['Bring your own mat.']), shared('library', 'Library', 'library', 'Clubhouse', 12, '09:00', '20:00', ['Please keep it quiet.']), shared('club', 'Activity room', 'clubhouse', 'Clubhouse', 30, '10:00', '20:00', []), HALL, GUEST_ROOM],
  premium: [POOL, GYM, court('tennis', 'Tennis court', 'tennis', 'East side'), court('squash', 'Squash court', 'squash', 'Clubhouse'), { key: 'theatre', name: 'Mini theatre', kind: 'theatre', place: 'Clubhouse', slotMinutes: 180, opensAt: '10:00', closesAt: '22:00', pricePaise: 500_00, weeklyLimit: 2, rules: ['No food inside.'] }, HALL],
} satisfies Record<string, Place[]>

const dayName = (at: Date | string) => fmtDate(at, { weekday: true, year: false })
/** Days until the next Sunday that is still to come. */
const nextSunday = (soc: Soc) => (7 - istWeekday(soc.clock.now)) % 7 || 7

class Diary {
  private readonly taken = new Map<string, number>()
  private readonly weekly = new Map<string, number>()

  constructor(
    private readonly soc: Soc,
    private readonly places: Place[],
  ) {}

  private id(key: string) {
    return `amn_${this.soc.p.code.toLowerCase()}_${key}`
  }
  /** Books a time if there is room and the flat has not used up its week. */
  book(key: string, flat: Flat, day: number, slot: number, more: Partial<Row<'bookings'>> = {}): Row<'bookings'> | null {
    const { soc } = this
    const { clock, d, rows } = soc
    const a = this.places.find((x) => x.key === key)!
    const [opens, minutes] = [minutesOf(a.opensAt), a.slotMinutes ?? 60]
    const startsAt = clock.at(day, opens + slot * minutes)
    // Overnight stays end at eleven, an hour before the next one begins.
    const endsAt = later(startsAt, minutes === 1440 ? minutes - 60 : minutes)
    const people = more.people ?? (a.shared ? d.int(1, 2) : a.kind === 'hall' ? 50 : 1)
    const week = `${key} ${flat.id} ${Math.floor((day + ((istWeekday(clock.now) + 6) % 7)) / 7)}`
    const here = `${key} ${day} ${slot}`
    const used = this.taken.get(here) ?? 0
    const room = a.capacity ?? 1
    if ((this.weekly.get(week) ?? 0) >= (a.weeklyLimit ?? 4) || (a.shared ? used + people > room : used >= room)) return null
    this.taken.set(here, used + (a.shared ? people : 1))
    this.weekly.set(week, (this.weekly.get(week) ?? 0) + 1)
    // What the office has to agree to is asked for well ahead, and answered the next morning.
    const asked = a.needsApproval ? clock.at(Math.min(day, 0) - d.int(2, 8), d.int(560, 1290)) : clock.atWork(later(startsAt, -d.int(180, 5 * DAY_MINUTES)), '07:30', '22:30')
    const createdAt = asked < clock.now ? asked : clock.awake(d.int(20, 900))
    const pays = (a.pricePaise ?? 0) > 0
    const desk = soc.office('helpdesk')
    const booking: Row<'bookings'> = { id: soc.newId('bkg'), societyId: soc.id, amenityId: this.id(key), unitId: flat.id, userId: soc.member(flat).userId, startsAt, endsAt, people, status: 'confirmed', amountPaise: a.pricePaise ?? 0, decidedBy: a.needsApproval && more.status !== 'pending' ? desk.userId : null, createdAt, ...more }
    rows.bookings.push(booking)
    if (pays && booking.status === 'confirmed') {
      const when = `${dayName(startsAt)}, ${fmtTime(startsAt)} to ${istDay(endsAt.getTime() - 1) === istDay(startsAt) ? '' : `${dayName(endsAt)}, `}${fmtTime(endsAt)}`
      rows.charges.push({ id: soc.newId('chg'), societyId: soc.id, unitId: flat.id, source: 'booking', sourceId: booking.id, label: `${a.name}, ${when}`, amountPaise: booking.amountPaise!, taxable: true, createdBy: booking.decidedBy ?? booking.userId, createdAt: booking.createdAt })
    }
    return booking
  }
  open() {
    for (const [sort, { key, ...a }] of this.places.entries()) this.soc.rows.amenities.push({ id: this.id(key), societyId: this.soc.id, ...a, sort })
  }
}

/** Courts, pools and halls with the bookings of the week. Returns the one request that waits for the office. */
export function openPlaces(soc: Soc): Row<'bookings'> | null {
  const { d, p, clock } = soc
  const main = p.code === 'GUL'
  const places = main ? PLACES.main : PLACES[p.kind]
  const diary = new Diary(soc, places)
  diary.open()
  if (!p.bills.months) return null
  // Meera's own come first, so that nobody else has her time.
  const meera = main ? soc.flat('B-904') : null
  if (meera) {
    diary.book('badminton', meera, 1, 1, { userId: 'usr_meera', createdAt: clock.awake(1180) })
    diary.book('badminton', meera, -6, 1, { userId: 'usr_meera' })
    diary.book('pool', meera, -4, 11, { userId: 'usr_dev', people: 2 })
  }
  const homes = soc.livedIn.filter((u) => u !== meera)
  const often = (key: string, slots: number[], perDay: number) => {
    for (let day = main ? -6 : -2; day <= 5; day++)
      // People plan a few days ahead at most, so the days further off are emptier.
      for (let i = Math.round(day > 1 ? perDay / day : perDay); i > 0; i--) diary.book(key, d.pick(homes), day, d.pick(slots))
  }
  for (const a of places) {
    const mornings = a.kind === 'yoga' ? [0, 1, 2] : a.kind === 'library' || a.kind === 'clubhouse' ? [1, 2, 7, 8] : a.kind === 'gym' ? [1, 2, 3, 13, 14, 15] : [0, 1, 2, 11, 12, 13]
    if (!a.pricePaise) often(a.key, a.kind === 'badminton' || a.kind === 'tennis' || a.kind === 'squash' || a.kind === 'table_tennis' ? [0, 1, 2, 3, 11, 12, 13, 14] : mornings, main ? (a.shared ? 5 : 4) : 2)
  }
  if (!main) return null
  const [party, wedding, cousins, parents, grill] = d.some(homes.filter((u) => u.label !== 'A-1203'), 5)
  const saturday = ((6 - istWeekday(clock.now) + 7) % 7) + 7
  diary.book('hall', party!, -8, 2, { note: 'First birthday' })
  diary.book('hall', wedding!, saturday + 7, 1, { note: 'Ring ceremony. Caterers from 1 pm.' })
  diary.book('room', cousins!, -3, 0, { note: 'My cousins from Kota' })
  diary.book('room', parents!, 4, 0, { note: 'My parents' })
  diary.book('lawn', grill!, 2, 1, { people: 14 })
  return diary.book('hall', soc.flat('A-1203'), saturday, 2, { status: 'pending', people: 60, note: "Our daughter's birthday. About 60 guests, with a small music system.", createdAt: clock.awake(310) })
}

// ── Notices ──────────────────────────────────────────────────────────
interface NoticeSpec extends Pick<Row<'notices'>, 'kind' | 'title' | 'body'> {
  /** Minutes ago. Older ones went up at some time of the working day. */
  ago: number
  by: string
  more?: Partial<Row<'notices'>>
  /** Share of the people it is for who have opened it. */
  read: number
  /** Meera has not opened it. */
  unread?: boolean
}
const DAY = DAY_MINUTES

/** Puts up notices and says who has read them. */
function pin(soc: Soc, list: NoticeSpec[], id: (i: number) => string): void {
  const { rows, clock, d } = soc
  const onApp = new Set(rows.sessions.map((s) => s.userId))
  const living = soc.flats.flatMap((u) => u.people.flatMap((x) => (x.userId && onApp.has(x.userId) ? [{ userId: x.userId, relation: x.relation, towerId: u.towerId }] : [])))
  for (const [i, n] of list.entries()) {
    const createdAt = n.ago < DAY ? clock.atWork(clock.ago(n.ago), '09:30', '18:20') : clock.at(-n.ago / DAY, d.int(585, 1080))
    const noticeId = id(i)
    const { audience = 'residents', needsAck, rsvp, towerId } = n.more ?? {}
    rows.notices.push({ id: noticeId, orgId: ORG_ID, societyId: soc.id, kind: n.kind, title: n.title, body: n.body, createdBy: soc.staff.find((w) => w.key === n.by)?.userId ?? n.by, createdAt, ...n.more })
    if (audience === 'staff') continue
    const readers = living.filter((x) => (audience !== 'owners' || x.relation === 'owner') && (!towerId || x.towerId === towerId))
    for (const { userId } of new Map(readers.map((x) => [x.userId, x])).values()) {
      const isMeera = userId === 'usr_meera'
      if (isMeera ? n.unread : !d.chance(n.read)) continue
      const readAt = later(createdAt, Math.min(d.next() ** 2 * n.ago * 0.9, 3 * DAY))
      if (readAt > clock.now) continue
      const comes = rsvp && !isMeera && d.chance(0.55)
      rows.noticeReads.push({ noticeId, userId, readAt, ackAt: needsAck && (isMeera || d.chance(0.8)) ? later(readAt, 0.4) : null, rsvp: comes ? d.pick(['yes', 'yes', 'yes', 'no'] as const) : null, people: comes ? d.int(1, 4) : 1 })
    }
  }
}

export function putUpNotices(soc: Soc): void {
  const { clock, p } = soc
  const code = p.code.toLowerCase()
  const sunday = nextSunday(soc)
  if (p.code !== 'GUL') {
    const list: NoticeSpec[] = [
      { ago: 2 * DAY, by: 'admin', kind: 'maintenance', title: 'Short power cuts this week', body: 'The electrical room is being serviced between 10 am and noon. Lifts and pumps run on the generator during that time.', read: 0.4 },
      { ago: 9 * DAY, by: 'desk', kind: 'general', title: 'New stickers for cars and scooters', body: 'Please collect the new parking stickers from the office. The old ones stop working at the end of the month.', read: 0.5 },
      { ago: 5 * DAY, by: 'admin', kind: 'event', title: 'Breakfast together on Sunday', body: 'Come down to the lawn. Tea, poha and fruit. Bring a plate from home.', more: { startsAt: clock.at(sunday, '08:30'), venue: 'Main lawn', rsvp: true, expiresAt: clock.at(sunday + 1, 0) }, read: 0.45 },
    ]
    return pin(soc, p.bills.months ? list : list.slice(1, 2), (i) => `ntc_${code}_${i + 1}`)
  }
  const list: NoticeSpec[] = [
    { ago: 170, by: 'farah', kind: 'urgent', title: `No water on ${dayName(clock.day(1))}, from 11 am to 2 pm`, body: 'The overhead tanks of all four towers will be cleaned. There will be no water from 11 am to 2 pm. Please store what you need by 10:30 am. Drinking water will be kept in every tower lobby.', more: { needsAck: true, expiresAt: clock.at(1, '14:30') }, read: 0.42, unread: true },
    { ago: 1 * DAY, by: 'pooja', kind: 'maintenance', title: 'Tower A lobby is being painted', body: 'Please use the side door until the paint is dry. A guard will help anybody who needs the ramp. The letter boxes stay open.', more: { towerId: `twr_${code}_a` }, read: 0.6 },
    { ago: 3 * DAY, by: 'farah', kind: 'event', title: 'Breakfast on the lawn this Sunday', body: 'Poha, jalebi and tea from 8:30 am. The children are putting on a short play at 9:30. Tell us how many of you are coming, so that nothing is wasted.', more: { startsAt: clock.at(sunday, '08:30'), venue: 'Clubhouse lawn', rsvp: true, expiresAt: clock.at(sunday + 1, 0) }, read: 0.55 },
    { ago: 5 * DAY, by: 'farah', kind: 'meeting', title: 'Yearly meeting of all owners', body: 'Accounts of the year, the repainting of the towers, and three seats on the committee. The papers are under Documents. If you cannot come, you can name somebody to speak for you.', more: { audience: 'owners', startsAt: clock.at(sunday + 14, '11:00'), venue: 'Party hall', rsvp: true, pinned: true, expiresAt: clock.at(sunday + 15, 0) }, read: 0.5 },
    { ago: 8 * DAY, by: 'pooja', kind: 'general', title: 'New stickers for cars and scooters', body: 'Please collect the new parking stickers from the office. Bring the registration paper. The old ones stop working at the end of the month.', read: 0.5 },
    { ago: 11 * DAY, by: 'farah', kind: 'general', title: 'Your gate, your rules', body: 'You can now tell the guard once what to do with deliveries and cabs: ask you, let them in, or keep parcels at the gate. Open Gate and tap "When a delivery or cab comes".', more: { needsAck: true }, read: 0.6 },
    { ago: 6 * DAY, by: 'anil', kind: 'general', title: 'Uniforms on Friday', body: 'New uniforms and shoes will be given out in the office from 2 pm to 4 pm. Please bring the old ones.', more: { audience: 'staff' }, read: 0 },
    { ago: 24 * DAY, by: 'farah', kind: 'event', title: 'Health check camp', body: 'Blood pressure, sugar and eye tests, free for everybody. Doctors will be in the hall from 9 am to 1 pm.', more: { startsAt: clock.at(-17, '09:00'), venue: 'Party hall', rsvp: true, expiresAt: clock.at(-16, 0) }, read: 0.6 },
  ]
  pin(soc, list, (i) => `ntc_gul_${i + 1}`)
}

/** One notice from head office to every society. */
export function broadcast(soc: Soc): void {
  const { rows, clock } = soc
  const createdAt = clock.atWork(clock.ago(13 * DAY), '10:00', '17:00')
  rows.notices.push({
    id: 'ntc_all_1', orgId: ORG_ID, societyId: null, kind: 'general', title: 'One number for every Vriksha society', audience: 'everyone', createdBy: 'usr_arjun', createdAt,
    body: 'If your own office cannot help, head office can. Call the helpdesk number in the app and choose 2, on any day from 8 am to 8 pm. We read every message and answer within one working day.',
  })
  rows.noticeReads.push({ noticeId: 'ntc_all_1', userId: 'usr_meera', readAt: later(createdAt, 190) }, { noticeId: 'ntc_all_1', userId: 'usr_dev', readAt: later(createdAt, 320) })
}

// ── Polls ────────────────────────────────────────────────────────────
export function askFlats(soc: Soc): void {
  const { rows, clock, d } = soc
  const farah = soc.worker('farah')
  const poll = (id: string, askedOn: number, closesAt: Date, q: Pick<Row<'polls'>, 'question' | 'detail'> & Partial<Row<'polls'>>, answers: [label: string, weight: number][], turnout: number, meera?: number) => {
    const options = answers.map(([label], i) => ({ id: `o${i + 1}`, label }))
    const createdAt = clock.at(askedOn, '12:15')
    rows.polls.push({ id, societyId: soc.id, options, closesAt, createdBy: farah.userId, createdAt, ...q })
    const last = closesAt < clock.now ? closesAt : clock.now
    const vote = (flat: Flat, optionId: string) => {
      const owner = flat.people.find((x) => x.relation === 'owner' && x.userId)
      const userId = q.ownersOnly || flat.label === 'B-904' ? owner?.userId : soc.member(flat).userId
      if (userId) rows.pollVotes.push({ pollId: id, unitId: flat.id, userId, optionId, createdAt: later(createdAt, d.next() ** 1.6 * ((last.getTime() - createdAt.getTime()) / 60_000 - 5)) })
    }
    for (const flat of soc.livedIn) if (flat.label !== 'B-904' && d.chance(turnout)) vote(flat, d.draw(answers.map(([, w], i) => [`o${i + 1}`, w] as const)))
    if (meera) vote(soc.flat('B-904'), `o${meera}`)
    soc.audit(createdAt, farah, 'poll.create', 'poll', id, `${farah.name} opened a poll${q.ownersOnly ? ' for owners' : ''}: ${q.question}`)
  }
  const electric = new Set(rows.vehicles.filter((v) => v.societyId === soc.id && v.electric).map((v) => v.unitId)).size
  poll('pol_gul_ev', -4, clock.at(5, '20:00'), { question: 'Where should the first two EV chargers go?', detail: `${plural(electric, 'flat has', 'flats have')} an electric car already. The chargers cost ₹1.9 lakh and whoever uses them pays for the power. The place you choose decides where the cable runs.` }, [['Basement, near the Tower B lift', 46], ['Visitor parking, open to guests too', 28], ['Beside the clubhouse', 14], ['We do not need them yet', 12]], 0.44)
  poll('pol_gul_paint', -6, clock.at(9, '20:00'), { question: 'Repaint the towers this year, or wait one more?', detail: 'The last coat is seven years old. This year it costs ₹38 lakh from the repairs reserve. The engineer says it can wait until after the next rains, but not longer.', ownersOnly: true, hideUntilClosed: true }, [['This year', 58], ['Next year', 42]], 0.36, 1)
  poll('pol_gul_gym', -38, clock.at(-24, '20:00'), { question: 'Should the gym open at 5 am?' }, [['Yes, from Monday', 71], ['No, 6 am is early enough', 29]], 0.57, 1)
}

// ── Documents ────────────────────────────────────────────────────────
type Paper = [title: string, category: Row<'documents'>['category'], audience: Row<'documents'>['audience'], day: number, lines: string[]]
export function fileDocuments(soc: Soc): void {
  const { rows, clock, p } = soc
  const main = p.code === 'GUL'
  const by = soc.office('admin')
  const papers: Paper[] = [
    ['Rules for living here', 'rules', 'everyone', -120, ['1. Quiet hours are from 10 pm to 6 am.', '2. Drilling and loud work: 10 am to 1 pm and 3 pm to 6 pm, never on a Sunday.', '3. Visitors park in visitor parking only.', '4. Pets are welcome. Please keep them on a leash and clean up after them.', '5. Garbage goes out before 9 am, wet and dry in separate bags.', '6. Nobody may be refused water, power, lifts or entry because a bill is unpaid.']],
    ...(main
      ? ([
          ['Minutes of the last committee meeting', 'minutes', 'residents', -21, ['Present: five members, the society admin and the accountant.', '1. The lift contract was renewed for one year.', '2. Two quotes for repainting were read. A third one will be asked for.', '3. EV chargers: every flat will be asked in a poll.', '4. The next meeting is on the first Saturday of next month.']],
          ['Accounts of the last quarter', 'accounts', 'owners', -15, ['Collected from flats, spent by head, and what is left in the reserve.', 'The same figures are in the app under "Where the money goes", up to today.', 'Audited by an outside accountant. Questions are welcome at the office.']],
          ['Fire safety certificate', 'certificates', 'residents', -300, ['Issued by the municipal fire department after inspection of all four towers.', 'The renewal has been applied for.']],
          ['Form for renovation work', 'forms', 'residents', -75, ['Flat: ____________   Owner: ________________________', 'What will be done: ______________________________________', 'Contractor and phone: ___________________________________', 'From: ____________   To: ____________   Workers: ______', 'You can also ask for the permit in the app. It is quicker.']],
          ['What to do in a fire', 'other', 'everyone', -60, ['1. Shout, and press SOS in the app.', '2. Leave by the stairs. Never use the lift.', '3. Close doors behind you. Stay low where there is smoke.', '4. Meet on the lawn in front of the clubhouse.', '5. Tell the guard who is still inside.']],
          ['Duty chart and phone numbers', 'other', 'staff', -12, ['Morning: 6 am to 2 pm. Evening: 2 pm to 10 pm. Night: 10 pm to 6 am.', 'Lift stuck: call the lift technician first, then the company.', 'Water overflow: close the valve at the pump room, then call the plumber.']],
        ] satisfies Paper[])
      : []),
  ]
  for (const [title, category, audience, day, lines] of papers) {
    const createdAt = clock.at(Math.max(day, 5 - soc.age), '14:20')
    const fileId = soc.newId('fil')
    const bytes = pdf(title, [p.name, '', ...lines])
    rows.files.push({ id: fileId, orgId: ORG_ID, societyId: soc.id, ownerId: by.userId, kind: 'document', name: `${title}.pdf`, mime: 'application/pdf', size: bytes.length, bytes, createdAt })
    rows.documents.push({ id: soc.newId('doc'), societyId: soc.id, title, category, fileId, audience, createdBy: by.userId, createdAt })
  }
}

// ── Would you recommend living here? ─────────────────────────────────
const GLAD = {
  family: ['The plumber came within an hour.', 'Guards know everybody by name.', 'Good people, clean lobbies.', 'The children have so many friends here.', 'My parents feel safe here.', 'Complaints are fixed quickly now.', 'We can see where our money goes. That is rare.', 'The lawn is lovely in the evening.', 'The app is easy, even for my father.', 'Festivals here feel like home.'],
  senior: ['Somebody asks after us every morning. That means a lot.', 'The nurse came in four minutes.', 'We have more friends now than in the last twenty years.', 'Food is good, and never too spicy.', 'The staff are patient with us.', 'The morning yoga group keeps me going.', 'My son worries less since we moved here.', 'Ramps everywhere. I go for a walk on my own.'],
}
const SO_SO = ['Fine, but parking is tight on weekends.', 'Water pressure could be better.', 'Good, but the gym needs new machines.', 'Nice place. Bills could be simpler.', 'Mostly fine. Lifts are slow in the morning.', 'More shade in the play area, please.']
const SAD: Record<string, string[]> = {
  PAL: ['Four complaints in two months and nobody came.', 'We pay every month. Where does it go?', 'The guard lets anybody in.', 'No water for two mornings.', 'The pump has been broken for weeks.', 'I am looking for another flat.', 'The stairs are dark at night.', 'The office says tomorrow, every day.', 'Garbage lay in the lane for three days.', 'Nobody told us about the power cut.', 'My scooter was scratched and nobody looked at the cameras.', 'The roof leaks into our bedroom each time it rains.'],
  other: ['Too much noise at night.', 'The lift was out for two days.', 'Nobody picks up the helpdesk phone after 6 pm.', 'The basement is dirty.', 'Visitors take our parking.', 'Dogs without a leash near the play area.', 'My complaint was closed before it was fixed.', 'The bill has charges I do not understand.', 'Music from the hall until midnight.', 'The seepage is back after two repairs.', 'Drilling on a Sunday morning, again.', 'Too many rules, too little listening.'],
}
/** Goes through a list in a random order and starts again only when it has run out, so that nobody repeats a neighbour. */
function deck(d: Dice, lines: readonly string[]): () => string {
  let left: string[] = []
  return () => {
    if (!left.length) left = d.shuffle([...lines])
    return left.pop()!
  }
}
export function takePulse(soc: Soc): void {
  const { rows, clock, d, p } = soc
  const people = soc.flats.flatMap((u) => u.people.filter((x) => x.userId && x.livesHere).map((x) => x.userId!))
  const admin = soc.office('admin')
  const month = clock.today.slice(0, 7)
  const thisQuarter = addMonths(month, -((Number(month.slice(5)) - 1) % 3))
  const [glad, soSo, sad] = [deck(d, GLAD[p.kind === 'senior' ? 'senior' : 'family']), deck(d, SO_SO), deck(d, SAD[p.code] ?? SAD.other!)]
  for (const [back, target] of p.nps.entries()) {
    if (back > 0 && !p.bills.months) break
    const from = daysBetween(clock.today, `${addMonths(thisQuarter, -3 * back)}-01`)
    const to = back ? daysBetween(clock.today, `${addMonths(thisQuarter, -3 * (back - 1))}-01`) - 1 : 0
    const quarter = quarterOf(clock.at(from, 720))
    // A quarter that has just begun has few answers yet.
    const n = Math.round(p.answers * (back ? d.between(0.9, 1.05) : Math.min(1, (1 - from) / 50)))
    const unhappy = Math.round(n * Math.max(0.03, 0.32 - target * 0.0035))
    const happy = Math.min(n - unhappy, unhappy + Math.round((n * target) / 100))
    const who = d.shuffle(people.filter((id) => id !== 'usr_meera')).slice(0, n)
    const answers = who.map((userId, i) => ({ userId, score: i < unhappy ? d.draw([[6, 5], [5, 4], [4, 3], [3, 2], [1, 1]]) : i < unhappy + happy ? d.pick([9, 10, 10]) : d.pick([7, 8, 8]) }))
    if (p.code === 'GUL' && back) answers.push({ userId: 'usr_meera', score: 9 })
    for (const { userId, score } of answers) {
      const chosen = clock.at(d.int(from, to), d.int(500, 1310))
      // Never later than now, and never in the quarter before.
      const at = chosen <= clock.now ? chosen : earliest(clock.now, latest(clock.at(from, 0), clock.ago(d.int(5, 300))))
      const calledAt = score <= 6 && (back > 0 || d.chance(0.45)) ? clock.at(clock.offset(at) + d.int(1, 3), d.int(610, 1060)) : null
      const called = calledAt && calledAt < clock.now ? calledAt : null
      rows.pulses.push({
        id: soc.newId('pls'), societyId: soc.id, userId, quarter, score, comment: score <= 6 ? sad() : d.chance(0.4) ? (score >= 9 ? glad() : soSo()) : '',
        followedUpBy: called && admin.userId, followedUpAt: called, followUpNote: called ? d.pick(['Spoke for ten minutes. Will call again next week.', 'Fixed the same day.', 'Asked them to come to the office with the old bills.']) : '', createdAt: at,
      })
    }
  }
}

// ── New flats on their way to their owners ───────────────────────────
export function handOver(soc: Soc): void {
  const { rows, clock, d, names, phones } = soc
  const unit = new Map(rows.units.filter((u) => u.societyId === soc.id).map((u) => [u.id, u]))
  const add = (flat: Flat, ownerName: string, ownerPhone: string, possession: number, note = '') => {
    const steps: Record<string, string> = {}
    const today = -possession
    for (const [i, stage] of HANDOVER_STAGES.entries()) {
      const ends = HANDOVER_STAGES[i + 1]?.dayFrom ?? 31
      for (const step of stage.steps) {
        // Days from possession on which this step was done. One in ten is forgotten and shows as late.
        const day = d.int(stage.dayFrom, Math.max(stage.dayFrom, ends - 2))
        if (day <= today && !(i < 3 && today >= ends && possession > 0 && d.chance(0.1))) steps[step.id] = clock.day(possession + day)
      }
    }
    const all = HANDOVER_STAGES.flatMap((s) => s.steps.map((x) => x.id as string))
    const last = all.every((id) => steps[id]) ? Object.values(steps).sort().at(-1)! : null
    if (steps.keys) unit.get(flat.id)!.handedOverOn = steps.keys
    rows.handovers.push({ id: soc.newId('hnd'), societyId: soc.id, unitId: flat.id, ownerName, ownerPhone, possessionOn: clock.day(possession), steps, note, completedOn: last, createdAt: clock.at(Math.max(Math.min(-6, possession - 110), 1 - soc.age), '12:30') })
  }
  for (const flat of soc.livedIn) add(flat, flat.people[0]!.name, flat.people[0]!.phone ?? '', daysBetween(clock.today, unit.get(flat.id)!.handedOverOn!))
  const next = d.some(soc.flats.filter((u) => u.occupancy === 'vacant'), 19)
  const notes = ['Lives abroad. Her brother will take the keys.', 'Wants the kitchen platform changed first.', 'Second bedroom has a damp corner. Mason sent.']
  for (const [i, flat] of next.entries()) {
    const c = names.community()
    add(flat, names.full(c, d.chance(0.6) ? 'men' : 'women', names.surname(c)), phones.next(), 2 + i * 5, notes[i / 4] ?? '')
  }
}
