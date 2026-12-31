import { Car, HandWaving, Moped, Package, Wrench, Student, type Icon } from '@phosphor-icons/react'
import type { VisitKind, VisitStatus } from '@shared/visits'
import type { Tone } from '@/ui/Lamp'

export const kindFace: Record<VisitKind, { icon: Icon; en: string; hi: string }> = {
  guest: { icon: HandWaving, en: 'Guest', hi: 'मेहमान' },
  delivery: { icon: Moped, en: 'Delivery', hi: 'डिलीवरी' },
  cab: { icon: Car, en: 'Cab', hi: 'कैब' },
  service: { icon: Wrench, en: 'Service', hi: 'सर्विस' },
  child_exit: { icon: Student, en: 'Child going out', hi: 'बच्चा बाहर जा रहा' },
}
export const passFace = { ...kindFace, party: { icon: Package, en: 'Party', hi: 'पार्टी' } }

export const visitWords: Record<VisitStatus, { tone: Tone; live?: boolean; en: string; hi: string }> = {
  waiting: { tone: 'bay', live: true, en: 'Ringing the flat', hi: 'घंटी बज रही है' },
  approved: { tone: 'go', live: true, en: 'Allowed in', hi: 'आने दें' },
  denied: { tone: 'stop', en: 'Not allowed', hi: 'मना किया' },
  no_reply: { tone: 'bay', en: 'No answer', hi: 'जवाब नहीं मिला' },
  leave_at_gate: { tone: 'enamel', en: 'Keep at the gate', hi: 'गेट पर रखें' },
  inside: { tone: 'go', en: 'Inside', hi: 'अंदर' },
  left: { tone: 'off', en: 'Left', hi: 'चले गए' },
  cancelled: { tone: 'off', en: 'Went away', hi: 'वापस गए' },
}

/** "Swiggy, Rahul" or just a name; never says the same word twice. */
export const visitorName = (v: { name: string; company: string }): string => (v.company && v.company !== v.name ? `${v.company}, ${v.name}` : v.name)

/** Who let them in, for the history: "Meera, in the app". */
export function decidedLine(v: { decidedBy: string | null; decidedVia: string | null; status: VisitStatus }, t: (en: string, hi: string) => string): string | null {
  if (!v.decidedVia) return null
  const no = v.status === 'denied'
  const who = v.decidedBy ?? ''
  if (v.decidedVia === 'app') return no ? t(`Refused by ${who}`, `${who} ने मना किया`) : t(`Allowed by ${who}`, `${who} ने अनुमति दी`)
  if (v.decidedVia === 'call') return no ? t('Refused over the phone', 'फ़ोन पर मना किया') : t('Allowed over the phone', 'फ़ोन पर अनुमति दी')
  if (v.decidedVia === 'override') return t(`Let in by the guard, ${who}`, `गार्ड ${who} ने आने दिया`)
  return who ? t(`Pass from ${who}`, `${who} का पास`) : t('Standing rule', 'स्थायी नियम')
}
