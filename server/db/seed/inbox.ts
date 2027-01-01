import { troubleHi } from '@shared/catalog'
import { fmtSpan, spanHi } from '@shared/duty'
import { messages, type MessageKind, type MessageParams } from '@shared/messages'
import { isOpen } from '@shared/tickets'
import { dateHi, fmtDate, fmtMonth } from '@shared/time'
import type { Draft } from './complaints'
import type { GulmoharStory } from './gulmohar'
import { ORG_ID, type Soc } from './people'
import type { Row } from './save'
import { earliest, later } from './tools'

interface Letter<K extends MessageKind> {
  to: string[]
  kind: K
  params: MessageParams<K>
  link: string
  at: Date
  read?: boolean
  data?: Record<string, unknown>
}

/** Puts a message in people's inboxes, in the words and the language the app would have used. */
export function send<K extends MessageKind>(soc: Soc, rows: { notifications: Row<'notifications'>[]; users: Row<'users'>[] }, { to, kind, params, link, at, read, data }: Letter<K>): void {
  const text = (messages[kind] as (p: unknown) => ReturnType<(typeof messages)['notice']>)(params)
  for (const userId of to) {
    const lang = rows.users.find((u) => u.id === userId)?.lang ?? 'en'
    rows.notifications.push({ id: `ntf_${rows.notifications.length + 1}`, userId, societyId: soc.id, kind, ...text[lang], link, data: data ?? null, readAt: read ? earliest(later(at, 12), soc.clock.now) : null, createdAt: at })
  }
}

/** What each of the people a visitor can become finds in their inbox: the last few days, with the newest still unread. */
export function fillInboxes(soc: Soc, story: GulmoharStory, drafts: Map<Draft, Row<'tickets'>>, found: { parcelCode: string; hall: Row<'bookings'> }): void {
  const { rows, clock } = soc
  const row = (draft: Draft) => drafts.get(draft)!
  const id = (key: string) => soc.worker(key).userId
  const home = ['usr_meera', 'usr_dev']
  const letter = <K extends MessageKind>(l: Letter<K>) => l.at <= clock.now && send(soc, rows, l)
  const jobOf = (t: Row<'tickets'>) => ({ number: t.number, title: t.title, where: soc.flats.find((u) => u.id === t.unitId)?.label ?? t.place!, kind: troubleHi(t.category, t.sub ?? '') })
  const job = (draft: Draft) => jobOf(row(draft))
  const toComplaint = (draft: Draft) => `/complaints/${row(draft).id}`

  // ── Meera and Dev ──────────────────────────────────────────────────
  const { leak, fan, flush, lift, pump, doneToday } = story
  const bill = rows.invoices.filter((i) => i.unitId === soc.flat('B-904').id).at(-1)!
  letter({ to: home, kind: 'bill_new', params: { month: fmtMonth(bill.period), amount: bill.totalPaise, due: fmtDate(bill.dueOn) }, link: '/resident/bills', at: later(bill.createdAt!, 2), read: true })
  letter({ to: home, kind: 'ticket_resolved', params: { title: row(flush).title, name: 'Ramesh Kumar' }, link: toComplaint(flush), at: row(flush).resolvedAt!, read: true })
  letter({ to: home, kind: 'poll_new', params: { question: rows.polls[0]!.question }, link: '/polls?id=pol_gul_ev', at: rows.polls[0]!.createdAt!, read: true })
  letter({ to: home, kind: 'ticket_resolved', params: { title: row(fan).title, name: 'Deepak Verma' }, link: toComplaint(fan), at: row(fan).resolvedAt! })
  const urgent = rows.notices.find((n) => n.id === 'ntc_gul_1')!
  letter({ to: home, kind: 'notice', params: { title: urgent.title, body: urgent.body }, link: '/notices/ntc_gul_1', at: urgent.createdAt!, data: { noticeId: urgent.id } })
  const parcel = rows.parcels.find((x) => x.status === 'held' && x.unitId === soc.flat('B-904').id)!
  letter({ to: home, kind: 'parcel_in', params: { courier: parcel.courier, pieces: parcel.pieces!, unit: 'B-904', code: found.parcelCode }, link: '/resident/gate?tab=parcels', at: parcel.receivedAt! })
  letter({ to: home, kind: 'ticket_owner', params: { title: row(leak).title, name: 'Ramesh Kumar' }, link: toComplaint(leak), at: later(row(leak).createdAt!, 0.02), read: true })
  letter({ to: home, kind: 'ticket_on_the_way', params: { title: row(leak).title, name: 'Ramesh Kumar' }, link: toComplaint(leak), at: clock.ago(6) })
  for (const l of rows.helperLogs.filter((x) => x.helperId === 'hlp_gul_1' && x.day >= clock.day(-1))) letter({ to: home, kind: 'helper_in', params: { name: 'Lata Bai', kind: 'maid' }, link: '/resident/helpers', at: l.inAt, read: true })

  // ── The crew and the supervisor ────────────────────────────────────
  letter({ to: [id('ramesh')], kind: 'ticket_assigned', params: job(doneToday), link: toComplaint(doneToday), at: later(row(doneToday).createdAt!, 1), read: true })
  letter({ to: [id('ramesh')], kind: 'ticket_assigned', params: job(leak), link: toComplaint(leak), at: later(row(leak).createdAt!, 0.02) })
  for (const card of rows.kudos.filter((k) => k.toUserId === id('ramesh')).slice(-3)) letter({ to: [id('ramesh')], kind: 'kudos', params: { name: rows.users.find((u) => u.id === card.fromUserId)!.name, note: card.note! }, link: `/complaints/${card.ticketId}`, at: card.createdAt!, read: card.createdAt! < clock.ago(2 * 1440) })
  const leave = rows.leaves.find((l) => l.status === 'pending')!
  letter({ to: [id('anil'), id('farah')], kind: 'leave_asked', params: { name: 'Rafiq Mansuri', when: fmtSpan(leave.fromDay, leave.toDay), whenHi: spanHi(leave.fromDay, leave.toDay), reason: leave.reason }, link: `/leaves?id=${leave.id}`, at: leave.createdAt! })
  for (const draft of [pump, lift]) letter({ to: [id('anil'), id('pooja')], kind: 'ticket_new', params: job(draft), link: toComplaint(draft), at: later(row(draft).createdAt!, 0.02), read: draft === pump })
  // Whoever a complaint that is still open says was told that it runs late has that message.
  const told = { supervisor: 'anil', admin: 'farah' } as Record<string, string>
  for (const e of rows.ticketEvents.filter((x) => x.kind === 'escalated')) {
    const t = rows.tickets.find((x) => x.id === e.ticketId && x.societyId === soc.id && isOpen(x.status!))
    const who = told[(e.data as { tell: string }).tell]
    if (t && who) letter({ to: [id(who)], kind: 'ticket_late', params: { ...jobOf(t), why: e.note! }, link: `/complaints/${t.id}`, at: e.createdAt! })
  }

  // ── The office ─────────────────────────────────────────────────────
  const labels = new Map(soc.flats.map((u) => [u.id, u.label]))
  for (const r of rows.residents.filter((x) => x.societyId === soc.id && x.status === 'pending')) letter({ to: [id('pooja'), id('farah')], kind: 'resident_waiting', params: { name: r.name, unit: labels.get(r.unitId)! }, link: '/people/requests', at: r.createdAt! })
  const { hall } = found
  const asked = fmtDate(hall.startsAt, { weekday: true, year: false })
  letter({ to: [id('pooja'), id('farah')], kind: 'booking_asked', params: { unit: 'A-1203', amenity: 'Party hall', when: asked, whenHi: dateHi(asked) }, link: `/bookings?id=${hall.id}`, at: hall.createdAt!, data: { bookingId: hall.id } })
  for (const p of rows.payments.filter((x) => x.societyId === soc.id && x.status === 'submitted')) letter({ to: [id('vikram'), id('farah')], kind: 'payment_to_check', params: { amount: p.amountPaise, unit: labels.get(p.unitId)! }, link: `/payments?id=${p.id}`, at: p.createdAt!, data: { paymentId: p.id } })
  for (const e of rows.expenses.filter((x) => x.societyId === soc.id && x.status === 'pending')) letter({ to: [id('farah')], kind: 'expense_waiting', params: { title: e.title, amount: e.amountPaise }, link: `/expenses?id=${e.id}`, at: e.createdAt!, data: { expenseId: e.id } })
  const { title: licence } = rows.compliances.find((c) => c.societyId === soc.id)!
  letter({ to: [id('farah'), id('anil')], kind: 'licence', params: { title: licence, days: 30 }, link: '/licences?id=lic_gul_1', at: clock.at(-11, '09:00'), read: true })

  // ── The gate ───────────────────────────────────────────────────────
  letter({ to: [id('suresh')], kind: 'notice', params: { title: 'Uniforms on Friday', body: 'New uniforms and shoes will be given out in the office from 2 pm to 4 pm.' }, link: '/notices/ntc_gul_7', at: clock.at(-6, '12:20'), read: true })
}

/** People whose bill is long overdue have been reminded, and the desk can see when. */
export function remindLate(soc: Soc): void {
  const { rows, clock } = soc
  if (!soc.p.bills.months) return
  const owed = new Map<string, number>()
  for (const i of rows.invoices) if (i.societyId === soc.id && i.status !== 'paid' && i.dueOn < clock.day(-8)) owed.set(i.unitId, (owed.get(i.unitId) ?? 0) + i.totalPaise + i.latePaise! - i.paidPaise!)
  const at = clock.at(-3, '11:05')
  for (const flat of soc.flats) {
    const amount = owed.get(flat.id)
    const people = flat.people.flatMap((x) => (x.userId && !x.child ? [x.userId] : []))
    if (amount && people.length) send(soc, rows, { to: people.slice(0, 1), kind: 'bill_reminder', params: { amount, unit: flat.label }, link: '/resident/bills', at, data: { unitId: flat.id } })
  }
}

/** What reached head office. */
export function tellHeadOffice(rows: { notifications: Row<'notifications'>[]; users: Row<'users'>[] }, soc: Soc, licence: string): void {
  const { clock } = soc
  send(soc, rows, { to: ['usr_arjun'], kind: 'licence', params: { title: licence, days: -1 }, link: `/hq/society/${soc.id}/licences`, at: clock.at(-5, '09:00') })
  void ORG_ID
}
