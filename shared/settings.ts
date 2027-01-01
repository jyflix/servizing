import type { BillingRules } from './billing'
import type { Role } from './roles'

export interface HelpLine {
  label: string
  phone: string
}
/** As many as somebody in trouble can take in. */
const HELP_LINES = 6
/** Whom to phone when somebody needs help, in the office's own order. The gate comes first, except for the guard, who answers there. */
export const helpLines = (s: { gatePhone: string; emergency: readonly HelpLine[] }, role: Role | undefined): HelpLine[] =>
  [...(s.gatePhone && role !== 'guard' ? [{ label: 'Main gate', phone: s.gatePhone }] : []), ...s.emergency].slice(0, HELP_LINES)

/** Everything an admin can tune for one society. Stored as JSON beside the society. */
export interface SocietySettings {
  gate: {
    /** How long a resident's phone rings before the guard is offered other ways to reach them. */
    ringSeconds: number
    gates: string[]
    /** The phone at the main gate, for residents who want to talk to the guard. */
    phone: string
    /** Minutes before a visitor still inside is flagged. */
    overstay: { delivery: number; cab: number; service: number }
  }
  helpdesk: {
    phone: string
    hours: string
    /** A fixed job closes itself if the resident says nothing for this long. */
    autoCloseHours: number
    /** Minutes to respond and resolve, where the society differs from the catalogue. */
    sla: Record<string, { respond: number; resolve: number }>
    /** Days a closed complaint can still be reopened. */
    reopenDays: number
  }
  billing: BillingRules
  emergency: HelpLine[]
  /** Where the society is, for the attendance check. Zero radius turns the check off. */
  site: { lat: number; lng: number; radiusMetres: number }
  features: {
    /** Morning check-in for residents living alone. */
    wellbeing: boolean
    /** Guard asks a parent before a child leaves alone. */
    childExit: boolean
  }
  retention: { visitorPhotoDays: number; visitorLogDays: number }
  /** Days overdue before a flat's optional bookings pause. Zero never pauses. Gate, water, power and SOS are never affected. */
  holdBookingsAfterDays: number
}

/** `ask` rings the flat. `allow` lets them in and tells the flat. `gate` keeps deliveries at the gate. */
export interface GateRules {
  delivery: 'ask' | 'allow' | 'gate'
  cab: 'ask' | 'allow'
}

export interface CheckItem {
  id: string
  label: string
  kind: 'tick' | 'number'
  unit?: string
  /** Readings outside this range mark the asset for attention. */
  min?: number
  max?: number
}

export interface CheckResult {
  id: string
  ok: boolean
  value?: number
  note?: string
  /** What it looked like. */
  photoId?: string
}

/** Gate requests and SOS always come through; people can only quieten the rest. */
export const MUTABLE_TOPICS = ['tickets', 'bills', 'notices', 'helpers', 'parcels'] as const
export type MutableTopic = (typeof MUTABLE_TOPICS)[number]
export interface NotifyPrefs {
  muted: MutableTopic[]
}

export const defaultSettings = (): SocietySettings => ({
  gate: { ringSeconds: 60, gates: ['Main gate'], phone: '', overstay: { delivery: 30, cab: 30, service: 120 } },
  helpdesk: { phone: '', hours: '8 am to 8 pm', autoCloseHours: 48, reopenDays: 7, sla: {} },
  billing: {
    fixedPaisePerSqft: 200,
    servicePct: 25,
    capitalPaisePerSqft: 40,
    commonPowerPaise: 450_00,
    waterPaise: 200_00,
    gst: 'always',
    issueDay: 1,
    dueDays: 10,
    lateMonthlyPct: 1.5,
    prefix: 'INV',
    upiId: '',
    payee: '',
  },
  emergency: [
    { label: 'Police', phone: '112' },
    { label: 'Ambulance', phone: '108' },
    { label: 'Fire', phone: '101' },
  ],
  site: { lat: 0, lng: 0, radiusMetres: 0 },
  features: { wellbeing: false, childExit: true },
  retention: { visitorPhotoDays: 90, visitorLogDays: 180 },
  holdBookingsAfterDays: 60,
})
