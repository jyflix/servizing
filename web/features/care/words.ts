import { Elevator, Fire, FirstAid, ShieldWarning, Siren, type Icon } from '@phosphor-icons/react'
import type { Role } from '@shared/roles'
import { SOS_STANDS_MS, type SosKind } from '@shared/visits'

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
/** `2:07` */
export const clock = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** What this person has called for themselves, as long as it says something about now. One that staff passed on for a flat is not theirs. */
export const ownAlert = <A extends { mine: boolean; unitId: string | null; createdAt: Date }>(open: readonly A[] | undefined, role: Role, now: number): A | undefined =>
  open?.find((a) => a.mine && (role === 'resident' || !a.unitId) && now - a.createdAt.getTime() < SOS_STANDS_MS)
