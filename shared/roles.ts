/** Every hat a person can wear. One person may hold several, in several societies. */
export const ROLES = ['resident', 'guard', 'technician', 'supervisor', 'helpdesk', 'accountant', 'admin', 'hq'] as const
export type Role = (typeof ROLES)[number]

/** Four groups that meet in the app. Used for tone, not for access. */
export type Crew = 'residents' | 'gate' | 'service' | 'office'

export const roleInfo: Record<Role, { label: string; labelHi: string; short: string; group: Crew; home: string; about: string }> = {
  resident: { label: 'Resident', labelHi: 'निवासी', short: 'Resident', group: 'residents', home: '/resident', about: 'Gate approvals, complaints, bills and bookings' },
  guard: { label: 'Security guard', labelHi: 'सुरक्षा गार्ड', short: 'Guard', group: 'gate', home: '/guard', about: 'Gate entry, passes, parcels, patrol and SOS' },
  technician: { label: 'Maintenance crew', labelHi: 'मेंटेनेंस टीम', short: 'Crew', group: 'service', home: '/crew', about: 'Jobs, checklists, parts and attendance' },
  supervisor: { label: 'Supervisor', labelHi: 'सुपरवाइज़र', short: 'Supervisor', group: 'service', home: '/supervisor', about: 'Assign work, watch SLAs, run the shift' },
  helpdesk: { label: 'Helpdesk', labelHi: 'हेल्पडेस्क', short: 'Helpdesk', group: 'office', home: '/desk', about: 'Calls, walk-ins, complaints and bookings' },
  accountant: { label: 'Accounts', labelHi: 'लेखा', short: 'Accounts', group: 'office', home: '/accounts', about: 'Bills, collections, receipts and expenses' },
  admin: { label: 'Society admin', labelHi: 'सोसाइटी एडमिन', short: 'Admin', group: 'office', home: '/admin', about: 'Everything in one society' },
  hq: { label: 'Head office', labelHi: 'मुख्यालय', short: 'Head office', group: 'office', home: '/hq', about: 'Every society the builder runs' },
}

export const STAFF_ROLES = ['guard', 'technician', 'supervisor', 'helpdesk', 'accountant', 'admin'] as const satisfies readonly Role[]
export type StaffRole = (typeof STAFF_ROLES)[number]
export const isStaff = (role: Role): role is StaffRole => (STAFF_ROLES as readonly Role[]).includes(role)

/**
 * What each role may do. The server enforces this on every call; the client only uses it to decide what to show.
 * `own` permissions are further limited to the caller's flats, jobs or records inside each procedure.
 */
export const PERMISSIONS = {
  // gate
  'gate.operate': ['guard', 'admin'],
  'gate.log': ['guard', 'supervisor', 'helpdesk', 'admin', 'hq'],
  'gate.approve': ['resident'],
  'gate.setup': ['admin', 'hq'],
  'helper.manage': ['guard', 'helpdesk', 'admin'],
  'patrol.walk': ['guard'],
  'patrol.review': ['supervisor', 'admin', 'hq'],
  'incident.report': ['guard', 'technician', 'supervisor', 'helpdesk', 'admin'],
  'incident.manage': ['supervisor', 'admin', 'hq'],
  'sos.raise': ['resident', 'guard', 'technician', 'supervisor', 'helpdesk', 'accountant', 'admin'],
  'sos.respond': ['guard', 'supervisor', 'helpdesk', 'admin', 'hq'],
  // service
  'ticket.raise': ['resident', 'guard', 'technician', 'supervisor', 'helpdesk', 'admin'],
  'ticket.raiseForOthers': ['supervisor', 'helpdesk', 'admin'],
  'ticket.triage': ['supervisor', 'helpdesk', 'admin'],
  'ticket.work': ['technician', 'supervisor'],
  'ticket.viewAll': ['supervisor', 'helpdesk', 'admin', 'hq'],
  'stock.use': ['technician', 'supervisor', 'admin'],
  'stock.manage': ['supervisor', 'admin'],
  'asset.view': ['technician', 'supervisor', 'helpdesk', 'admin', 'hq'],
  'asset.manage': ['supervisor', 'admin'],
  'upkeep.work': ['technician', 'supervisor'],
  // people
  'people.view': ['guard', 'supervisor', 'helpdesk', 'accountant', 'admin', 'hq'],
  'people.manage': ['helpdesk', 'admin', 'hq'],
  'staff.view': ['supervisor', 'helpdesk', 'admin', 'hq'],
  'staff.manage': ['admin', 'hq'],
  'attendance.mark': ['guard', 'technician', 'supervisor', 'helpdesk', 'accountant', 'admin'],
  'attendance.manage': ['supervisor', 'admin'],
  'leave.decide': ['supervisor', 'admin', 'hq'],
  'wellbeing.watch': ['helpdesk', 'admin', 'hq'],
  // money
  'bill.own': ['resident'],
  'bill.view': ['accountant', 'admin', 'hq'],
  'bill.manage': ['accountant', 'admin'],
  'payment.record': ['accountant', 'helpdesk', 'admin'],
  'expense.view': ['accountant', 'admin', 'hq'],
  'expense.create': ['accountant', 'supervisor', 'admin'],
  'expense.approve': ['admin', 'hq'],
  // community
  'notice.publish': ['helpdesk', 'admin', 'hq'],
  'poll.manage': ['admin'],
  'poll.vote': ['resident'],
  'amenity.manage': ['admin'],
  'booking.own': ['resident'],
  'booking.manage': ['helpdesk', 'admin'],
  'document.manage': ['helpdesk', 'admin'],
  // running the place
  'society.dashboard': ['supervisor', 'helpdesk', 'accountant', 'admin', 'hq'],
  'society.settings': ['admin', 'hq'],
  'audit.view': ['admin', 'hq'],
  'org.view': ['hq'],
  'org.manage': ['hq'],
} as const satisfies Record<string, readonly Role[]>

export type Permission = keyof typeof PERMISSIONS

/** What a resident on the managing committee can additionally see and do. */
export const COMMITTEE_PERMISSIONS: readonly Permission[] = ['bill.view', 'expense.view', 'expense.approve', 'society.dashboard', 'ticket.viewAll', 'asset.view']

export const can = (role: Role, permission: Permission, committee = false): boolean =>
  (PERMISSIONS[permission] as readonly Role[]).includes(role) || (committee && role === 'resident' && COMMITTEE_PERMISSIONS.includes(permission))

/** Whom a supervisor leads. */
export const LED: readonly Role[] = ['technician', 'guard']
/** The leave of supervisors and of the office is for the admin, and an admin's for a second one or for head office. Nobody decides their own. */
export function mayDecideLeave(me: { userId: string; role: Role }, asker: { userId: string; role: Role | null | undefined }): boolean {
  if (asker.userId === me.userId || !can(me.role, 'leave.decide')) return false
  if (me.role === 'admin') return true
  return asker.role != null && (me.role === 'hq' ? asker.role === 'admin' : LED.includes(asker.role))
}
