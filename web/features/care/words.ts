import { Elevator, Fire, FirstAid, ShieldWarning, Siren, type Icon } from '@phosphor-icons/react'
import { can } from '@shared/roles'
import type { HelpLine } from '@shared/settings'
import { SOS_STANDS_MS, type SosKind, type SosStatus } from '@shared/visits'
import type { MeNow } from '@/app/me'

export const sosFace: Record<SosKind, { icon: Icon; en: string; hi: string }> = {
  medical: { icon: FirstAid, en: 'Medical', hi: 'मेडिकल' },
  fire: { icon: Fire, en: 'Fire', hi: 'आग' },
  security: { icon: ShieldWarning, en: 'Security', hi: 'सुरक्षा' },
  lift: { icon: Elevator, en: 'Stuck in lift', hi: 'लिफ्ट में फंसे' },
  other: { icon: Siren, en: 'Help', hi: 'मदद' },
}
const NUMBERS_HI: Record<string, string> = { 'main gate': 'मेन गेट', police: 'पुलिस', ambulance: 'एम्बुलेंस', fire: 'फ़ायर ब्रिगेड', 'fire brigade': 'फ़ायर ब्रिगेड', 'lift rescue': 'लिफ्ट कंपनी', hospital: 'अस्पताल', doctor: 'डॉक्टर', electricity: 'बिजली विभाग', gas: 'गैस' }
/** The office writes the emergency numbers in English. The usual ones are said in Hindi to those who read it. */
export const numberHi = (label: string): string => NUMBERS_HI[label.trim().toLowerCase()] ?? label

const FITS: Record<SosKind, RegExp | null> = { medical: /ambul|hospital|doctor|medic|clinic/i, fire: /fire/i, security: /police|security/i, lift: /lift|elevator/i, other: null }
/** The same numbers, with the one that can do something about it first: whoever is stuck in the lift looks for the lift company. */
export const fitting = (lines: readonly HelpLine[], kind: SosKind): HelpLine[] => {
  const fits = FITS[kind]
  return fits ? [...lines.filter((n) => fits.test(n.label)), ...lines.filter((n) => !fits.test(n.label))] : [...lines]
}

/** `2:07` */
export const clock = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** What this person has called for themselves, as long as it says something about now. One that staff passed on for a flat is not theirs. */
export const ownAlert = <A extends { own: boolean; createdAt: Date }>(open: readonly A[] | undefined, now: number): A | undefined => open?.find((a) => a.own && now - a.createdAt.getTime() < SOS_STANDS_MS)

interface Alert {
  id: string
  societyId: string
  status: SosStatus
  drill: boolean
  createdAt: Date
}
/** Nobody has answered before somebody has, and the real thing before practice. The server sorts them the same way. */
const first = (a: Alert, b: Alert) => Number(a.status === 'acknowledged') - Number(b.status === 'acknowledged') || Number(a.drill) - Number(b.drill) || a.createdAt.getTime() - b.createdAt.getTime()

/** The societies in which this person answers calls for help, in whatever role. The app may be on another one just now. */
export const answersIn = (me: Pick<MeNow, 'can' | 'society' | 'hats' | 'viaLink'>): Set<string> =>
  new Set([...(me.society && me.can('sos.respond') ? [me.society.id] : []), ...(me.viaLink ? [] : me.hats.flatMap((h) => (h.societyId && can(h.role, 'sos.respond') ? [h.societyId] : [])))])

/** Everything that is going on, once: what this person can answer, and what they or their family have called for elsewhere. */
export const allAlerts = <A extends Alert, M extends Alert>(toAnswer: readonly A[], concerning: readonly M[], mine: ReadonlySet<string>): (A | M)[] => [...toAnswer, ...concerning.filter((a) => !mine.has(a.societyId))].sort(first)
