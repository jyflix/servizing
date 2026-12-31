import type { Role } from './roles'

/** The people a visitor can become in the demo. The seed creates them with these phone numbers. */
export interface Persona {
  id: string
  role: Role
  name: string
  title: string
  /** Starts with 5, which no Indian mobile does, so a demo number can never reach a real person. */
  phone: string
  blurb: string
}

export const PERSONAS: Persona[] = [
  { id: 'resident', role: 'resident', name: 'Meera Krishnan', title: 'Resident, B-904', phone: '5000000001', blurb: 'Answer the gate, report a leak, pay the bill, book the court' },
  { id: 'guard', role: 'guard', name: 'Suresh Yadav', title: 'Guard, main gate', phone: '5000000002', blurb: 'Ring a flat, check a pass, hand over a parcel, walk the rounds' },
  { id: 'crew', role: 'technician', name: 'Ramesh Kumar', title: 'Plumber', phone: '5000000003', blurb: "See today's jobs, start work, add photos and parts, get the code" },
  { id: 'supervisor', role: 'supervisor', name: 'Anil Sharma', title: 'Maintenance supervisor', phone: '5000000004', blurb: 'Assign jobs, watch the clock, run the shift' },
  { id: 'helpdesk', role: 'helpdesk', name: 'Pooja Nair', title: 'Helpdesk', phone: '5000000005', blurb: 'Take calls and walk-ins, book the hall, welcome new families' },
  { id: 'accountant', role: 'accountant', name: 'Vikram Joshi', title: 'Accounts', phone: '5000000006', blurb: 'Raise bills, match payments, chase dues, log spending' },
  { id: 'admin', role: 'admin', name: 'Farah Siddiqui', title: 'Society admin', phone: '5000000007', blurb: 'The whole society on one façade, and every setting behind it' },
  { id: 'hq', role: 'hq', name: 'Arjun Mehta', title: 'Head office', phone: '5000000008', blurb: 'Eight societies, one skyline, and which one needs you today' },
]
export const personaById = (id: string): Persona | undefined => PERSONAS.find((p) => p.id === id)
