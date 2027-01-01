import { describe, expect, it } from 'vitest'
import { CATEGORIES, HOLD_REASONS, troubleHi } from './catalog'
import { messages } from './messages'

/** A word of English that nobody who only reads Hindi would know. What is printed on the thing itself stays. */
const english = (s: string) => /[a-z]{3,}/i.test(s.replace(/\b(LED|MCB|SOS|EV|UPI)\b/g, ''))
const both = (m: { title: string; body: string }) => `${m.title} ${m.body}`

describe('messages in Hindi', () => {
  it('call every kind of complaint by its Hindi name', () => {
    const left = new Set<string>()
    for (const c of CATEGORIES)
      for (const s of c.subs) {
        const job = { number: 104, title: s.en, where: 'Tower A lobby', kind: troubleHi(c.id, s.id) }
        const said = [
          messages.ticket_new(job), messages.ticket_assigned(job), messages.ticket_nobody(job), messages.ticket_urgent(job), messages.ticket_reopened(job), messages.ticket_resumed(job),
          messages.ticket_reminder({ ...job, name: 'मीरा' }), messages.ticket_declined({ ...job, name: 'रमेश', note: '' }), messages.ticket_released({ ...job, to: 'दीपक' }), messages.ticket_released({ ...job, to: '' }),
          messages.ticket_owner({ title: s.en, name: 'रमेश' }), messages.ticket_on_the_way({ title: s.en, name: 'रमेश' }), messages.ticket_resolved({ title: s.en, name: 'रमेश' }), messages.ticket_comment({ title: s.en, name: 'मीरा', note: 'शाम को आएं' }),
          messages.ticket_closed({ title: s.en, how: 'code', days: 3 }), messages.ticket_cancelled({ title: s.en, note: 'दो बार लिखी गई' }), messages.ticket_fixed({ title: s.en, where: 'Lobby' }),
          ...HOLD_REASONS.map((r) => messages.ticket_held({ title: s.en, reason: `${r.en}.`, reasonHi: `${r.hi}।` })),
        ]
        for (const { hi } of said) if (english(both(hi))) left.add(both(hi))
      }
    expect([...left]).toEqual([])
  })

  it('tell the crew what kind of trouble it is, and keep what the resident wrote', () => {
    const job = { number: 104, title: 'Water everywhere under the sink', where: 'B-904', kind: troubleHi('plumbing', 'leak') }
    expect(messages.ticket_assigned(job)).toEqual({
      en: { title: 'New job: Water everywhere under the sink', body: '#104 at B-904' },
      hi: { title: `नया काम: ${job.kind}`, body: '#104, B-904. "Water everywhere under the sink"' },
    })
    expect(messages.ticket_nobody(job).hi.body).toBe(`${job.kind}, B-904. कृपया अभी किसी को भेजें। "Water everywhere under the sink"`)
    // Written in Hindi, or of no known kind: those words are all there is to say.
    expect(messages.ticket_assigned({ ...job, title: 'सिंक के नीचे पानी' }).hi).toEqual({ title: 'नया काम: सिंक के नीचे पानी', body: '#104, B-904.' })
    expect(troubleHi('other', 'other')).toBeUndefined()
    expect(messages.ticket_assigned({ ...job, kind: undefined }).hi.title).toBe('नया काम: Water everywhere under the sink')
    // Whoever raised it knows what they wrote.
    expect(messages.ticket_owner({ title: job.title, name: 'Ramesh' }).hi.body).toBe(job.title)
  })

  it('say what a check of a machine has found in Hindi', () => {
    const job = { number: 9, title: 'Borewell pump: 2 problems found', where: 'Pump room', kind: troubleHi('plumbing', 'leak') }
    expect(messages.ticket_assigned(job).hi).toEqual({ title: 'नया काम: बोरवेल पंप: 2 चीज़ें ठीक नहीं', body: '#9, पंप रूम.' })
  })

  it('name days, months and places in Hindi', () => {
    const when = { when: 'Thu, 31 Dec, 7:00 am to 8:00 am', whenHi: 'गुरु, 31 दिसंबर, 7:00 am से 8:00 am' }
    const said = [
      messages.bill_new({ month: 'January 2027', amount: 508000, due: '10 Jan 2027' }), messages.bill_covered({ month: 'March 2027', amount: 508000 }), messages.bill_cancelled({ month: 'May 2027', amount: 508000, reason: 'गलत बिल' }),
      messages.rate_change({ month: 'April 2027', before: '₹2.05', after: '₹2.25', reason: 'बिजली महंगी हुई' }),
      messages.booking({ amenity: 'Party hall', ...when, state: 'confirmed', note: '' }), messages.booking({ amenity: 'Party hall', ...when, state: 'rejected', note: 'मरम्मत है' }), messages.booking_asked({ unit: 'A-1203', amenity: 'Party hall', ...when }),
      messages.leave_asked({ name: 'रफ़ीक़', ...when, reason: 'घर पर काम' }), messages.leave_decided({ ok: true, ...when, note: '' }),
      messages.permit_asked({ what: 'Moving in', whatHi: 'घर में आना', unit: 'A-101', ...when }), messages.permit_decided({ what: 'Moving in', whatHi: 'घर में आना', ok: true, ...when, code: '4821', note: '' }),
      messages.attendance_marked({ by: 'अनिल', day: 'Thu, 31 Dec', status: 'absent', statusHi: 'गैरहाज़िर' }),
      messages.asset_down({ name: 'Water pump 2', place: 'Pump room', by: 'रमेश', note: '' }), messages.patrol_problem({ place: 'Clubhouse', note: 'ताला खुला था', by: 'सुरेश' }),
      messages.upkeep_back({ by: 'रमेश', machine: 'Lift 1', check: 'Monthly check', place: 'Lobby', reason: 'The room is locked' }), messages.upkeep_given({ by: 'अनिल', machine: '', check: 'Daily round', place: 'Pump room', again: true, on: 'Mon, 4 Jan' }),
    ]
    expect(said.map(({ hi }) => both(hi).replace(/\d (am|pm)/g, '')).filter(english)).toEqual([])
    expect(messages.bill_new({ month: 'January 2027', amount: 508000, due: '10 Jan 2027' }).hi).toEqual({ title: 'जनवरी 2027 का बिल: ₹5,080', body: 'अंतिम तारीख 10 जनवरी 2027.' })
  })
})
