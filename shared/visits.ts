import { HOUR, MINUTE } from './time'

/** The life of one person or vehicle at the gate. */
export const VISIT_KINDS = ['guest', 'delivery', 'cab', 'service', 'child_exit'] as const
export type VisitKind = (typeof VISIT_KINDS)[number]

export const VISIT_STATUSES = ['waiting', 'approved', 'denied', 'no_reply', 'leave_at_gate', 'inside', 'left', 'cancelled'] as const
export type VisitStatus = (typeof VISIT_STATUSES)[number]

export type VisitAction = 'approve' | 'deny' | 'leave_at_gate' | 'time_out' | 'let_in' | 'override' | 'check_out' | 'cancel' | 'ask_again'

const VISIT_FLOW: Record<VisitAction, { from: readonly VisitStatus[]; to: VisitStatus }> = {
  approve: { from: ['waiting', 'no_reply'], to: 'approved' },
  deny: { from: ['waiting', 'no_reply', 'approved'], to: 'denied' },
  leave_at_gate: { from: ['waiting', 'no_reply', 'approved'], to: 'leave_at_gate' },
  time_out: { from: ['waiting'], to: 'no_reply' },
  // Never after a "no", however close the two come together: the flat has answered.
  ask_again: { from: ['no_reply'], to: 'waiting' },
  let_in: { from: ['approved'], to: 'inside' },
  // Straight through: nobody has said yes, and a "no" that comes later must not find them still at the gate on paper.
  override: { from: ['waiting', 'no_reply'], to: 'inside' },
  check_out: { from: ['inside'], to: 'left' },
  // What was to be kept here as well: some riders do not leave it. Once the parcel is written down it is too late, see `cancel` in gate.ts.
  cancel: { from: ['waiting', 'no_reply', 'approved', 'leave_at_gate'], to: 'cancelled' },
}
/** So long after the last ring somebody the flat was asked about stays on the guard's list. Whoever has not come through by then has gone. */
export const AT_GATE_MS = 6 * HOUR

/** The next status, or null when the action makes no sense from here. */
export const nextVisitStatus = (from: VisitStatus, action: VisitAction): VisitStatus | null =>
  VISIT_FLOW[action].from.includes(from) ? VISIT_FLOW[action].to : null

export const PASS_KINDS = ['guest', 'delivery', 'cab', 'service', 'party'] as const
export type PassKind = (typeof PASS_KINDS)[number]

export const HELPER_KINDS = ['maid', 'cook', 'driver', 'nanny', 'car_cleaner', 'milk', 'newspaper', 'tutor', 'nurse', 'gardener', 'other'] as const
export type HelperKind = (typeof HELPER_KINDS)[number]
export const helperLabels: Record<HelperKind, string> = {
  maid: 'House help', cook: 'Cook', driver: 'Driver', nanny: 'Nanny', car_cleaner: 'Car cleaner', milk: 'Milk', newspaper: 'Newspaper', tutor: 'Tutor', nurse: 'Nurse', gardener: 'Gardener', other: 'Other',
}

export const SOS_KINDS = ['medical', 'fire', 'security', 'lift', 'other'] as const
export type SosKind = (typeof SOS_KINDS)[number]
/** How a call for help usually ends, one tap each. The English goes on record. */
export const SOS_OUTCOMES: readonly (readonly [en: string, hi: string])[] = [
  ['Person is safe', 'व्यक्ति ठीक है'],
  ['Taken to hospital', 'अस्पताल ले गए'],
  ['Freed from the lift', 'लिफ्ट से निकाला'],
  ['Fire put out', 'आग बुझाई'],
  ['Pressed by mistake', 'गलती से दबा था'],
]
/** An alert nobody has answered rings again every minute for this long. */
export const SOS_RINGS_MS = 10 * MINUTE
/** So long an alert says something about now. What is still open after that has been forgotten. */
export const SOS_STANDS_MS = 30 * MINUTE
export const SOS_STATUSES = ['active', 'acknowledged', 'resolved', 'false_alarm'] as const
export type SosStatus = (typeof SOS_STATUSES)[number]
/** Whether pressing again is still the same emergency: as long as it rings, and for a minute after somebody has answered. */
export const sosGoesOn = (a: { status: SosStatus; createdAt: Date; ackAt: Date | null }, now: number): boolean => now - (a.ackAt ?? a.createdAt).getTime() <= (a.status === 'active' ? SOS_RINGS_MS : MINUTE)
