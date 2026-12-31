import { Elevator, Fire, FirstAid, ShieldWarning, Siren, type Icon } from '@phosphor-icons/react'
import type { SosKind } from '@shared/visits'

export const sosFace: Record<SosKind, { icon: Icon; en: string; hi: string }> = {
  medical: { icon: FirstAid, en: 'Medical', hi: 'मेडिकल' },
  fire: { icon: Fire, en: 'Fire', hi: 'आग' },
  security: { icon: ShieldWarning, en: 'Security', hi: 'सुरक्षा' },
  lift: { icon: Elevator, en: 'Stuck in lift', hi: 'लिफ्ट में फंसे' },
  other: { icon: Siren, en: 'Help', hi: 'मदद' },
}
/** `2:07` */
export const clock = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
