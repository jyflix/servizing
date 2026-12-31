import type { HelperKind } from '@shared/visits'
import type { Gate } from './gate'
import type { Flat, Soc } from './people'
import type { Rota } from './shifts'
import { later } from './tools'

interface HelperSpec {
  name: string
  kind: HelperKind
  /** Usual arrival, and minutes until they leave. */
  at: string
  stay: number
  flats: number
  /** No police check on record yet. */
  unchecked?: boolean
}
const HELPERS: HelperSpec[] = [
  { name: 'Lata Bai', kind: 'maid', at: '07:30', stay: 95, flats: 7 },
  { name: 'Savita Devi', kind: 'cook', at: '18:15', stay: 80, flats: 5 },
  { name: 'Bablu Nath', kind: 'car_cleaner', at: '06:10', stay: 55, flats: 14 },
  { name: 'Rekha Kumari', kind: 'maid', at: '08:00', stay: 150, flats: 5 }, { name: 'Munni Devi', kind: 'maid', at: '07:10', stay: 210, flats: 6 }, { name: 'Anita Rawat', kind: 'maid', at: '09:15', stay: 120, flats: 3 },
  { name: 'Shabana Begum', kind: 'cook', at: '07:45', stay: 70, flats: 3 }, { name: 'Poonam Yadav', kind: 'cook', at: '17:40', stay: 110, flats: 4 }, { name: 'Lalita Meena', kind: 'maid', at: '10:00', stay: 95, flats: 3, unchecked: true },
  { name: 'Hari Prasad', kind: 'driver', at: '08:20', stay: 610, flats: 1 }, { name: 'Vinod Kumar', kind: 'driver', at: '08:45', stay: 580, flats: 1 }, { name: 'Salim Beg', kind: 'driver', at: '09:00', stay: 540, flats: 1 }, { name: 'Prem Singh', kind: 'driver', at: '07:50', stay: 640, flats: 1 },
  { name: 'Ganga Ram', kind: 'milk', at: '05:40', stay: 45, flats: 22 }, { name: 'Dinesh Saini', kind: 'newspaper', at: '05:55', stay: 40, flats: 26 }, { name: 'Sister Mercy', kind: 'nurse', at: '20:00', stay: 720, flats: 1 }, { name: 'Radha Gurung', kind: 'nanny', at: '08:30', stay: 570, flats: 1 },
  { name: 'Kusum Lata', kind: 'nanny', at: '09:10', stay: 500, flats: 1 }, { name: 'Sona Devi', kind: 'maid', at: '08:40', stay: 130, flats: 4 }, { name: 'Champa Kumari', kind: 'maid', at: '11:10', stay: 75, flats: 2, unchecked: true }, { name: 'Farida Bano', kind: 'cook', at: '10:45', stay: 90, flats: 3 },
  { name: 'Mr. Deshmukh', kind: 'tutor', at: '16:30', stay: 125, flats: 3 }, { name: 'Neelam Joshi', kind: 'tutor', at: '17:15', stay: 90, flats: 2 }, { name: 'Shyam Lal', kind: 'gardener', at: '07:20', stay: 160, flats: 5 }, { name: 'Raj Bahadur', kind: 'car_cleaner', at: '05:50', stay: 130, flats: 17 },
  { name: 'Guddi Kumari', kind: 'maid', at: '07:55', stay: 185, flats: 5 }, { name: 'Meenu Rawat', kind: 'cook', at: '18:40', stay: 75, flats: 2, unchecked: true },
]
/** The first three work for Meera. */
const HERS = 3
const REVIEWS = ['Never late.', 'Very clean work.', 'The children love her.', 'Good, but takes long phone calls.', 'Honest and careful.', '']

/** House help, cooks and drivers: one person, many flats, and a line in the book for every day they came. */
export function employ(soc: Soc, rota: Rota, gate: Gate): void {
  const { rows, clock, d, p } = soc
  const main = p.code === 'GUL'
  const list = main ? HELPERS : d.some(HELPERS.slice(HERS), 4)
  const homes = soc.livedIn.filter((u) => u.label !== 'B-904')
  for (const [i, h] of list.entries()) {
    const hers = main && i < HERS
    const id = soc.newId('hlp')
    const since = clock.at(-d.int(110, 170), '11:30')
    rows.helpers.push({ id, societyId: soc.id, name: h.name, phone: soc.phones.next(), kind: h.kind, code: gate.code(), verifiedOn: h.unchecked ? null : clock.day(-d.int(120, 700)), idLast4: d.digits(4), createdAt: since })
    const flats: Flat[] = [...(hers ? [soc.flat('B-904')] : []), ...d.some(homes, hers ? h.flats - 1 : main ? h.flats : Math.min(3, h.flats))]
    for (const flat of flats) {
      const rated = hers || d.chance(0.6)
      const stars = hers && flat.label === 'B-904' && h.kind === 'cook' ? null : d.draw([[5, 5], [4, 4], [3, 1]])
      rows.helperUnits.push({ id: soc.newId('hun'), helperId: id, unitId: flat.id, usualAt: h.at, rating: rated ? stars : null, review: rated && stars ? d.pick(REVIEWS) : '', createdAt: since })
    }
    const back = main ? 61 : 29
    const restDay = d.int(0, 6)
    for (let day = -back; day <= 0; day++) {
      const isResting = h.kind !== 'milk' && h.kind !== 'newspaper' && (day - restDay) % 7 === 0 && day !== 0
      if (isResting || (day < 0 && d.chance(0.05))) continue
      const inAt = later(clock.at(day, h.at), d.int(-9, 14))
      if (inAt > clock.now) continue
      const outAt = later(inAt, h.stay + d.int(-6, 12))
      // Now and then nobody notes that somebody has gone home.
      const forgotten = day < 0 && !hers && d.chance(0.05)
      rows.helperLogs.push({ id: soc.newId('hlg'), societyId: soc.id, helperId: id, day: clock.day(day), inAt, outAt: outAt > clock.now || forgotten ? null : outAt, guardId: rota.guardAt(inAt).userId })
    }
  }
  if (!main) return
  const reason = 'Took scrap from the basement without asking'
  const id = soc.newId('hlp')
  rows.helpers.push({ id, societyId: soc.id, name: 'Pappu Rathi', phone: soc.phones.next(), kind: 'other', code: gate.code(), status: 'blocked', blockedReason: reason, createdAt: clock.at(-90, '12:00') })
  soc.audit(clock.at(-16, '18:05'), soc.worker('balwant'), 'helper.block', 'helper', id, `Balwant Singh stopped Pappu Rathi from coming in: ${reason}`)
}
