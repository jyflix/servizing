import { Car, Confetti, HandWaving, Moped, Wrench, Student, type Icon } from '@phosphor-icons/react'
import { istMinutes } from '@shared/time'
import type { PassKind, VisitKind, VisitStatus } from '@shared/visits'
import type { Out } from '@/lib/api'
import type { Tone } from '@/ui/Lamp'

type Visit = Out['gate']['history']['items'][number]
type Say = (en: string, hi: string) => string

export const kindFace: Record<VisitKind, { icon: Icon; en: string; hi: string }> = {
  guest: { icon: HandWaving, en: 'Guest', hi: 'मेहमान' },
  delivery: { icon: Moped, en: 'Delivery', hi: 'डिलीवरी' },
  cab: { icon: Car, en: 'Cab', hi: 'कैब' },
  service: { icon: Wrench, en: 'Service', hi: 'सर्विस' },
  child_exit: { icon: Student, en: 'Child going out', hi: 'बच्चा बाहर जा रहा' },
}
export const passFace = { ...kindFace, party: { icon: Confetti, en: 'Party', hi: 'पार्टी' } }

interface Word { tone: Tone; live?: boolean; en: string; hi: string }
const visitWords: Record<VisitStatus, Word> = {
  waiting: { tone: 'bay', live: true, en: 'Ringing the flat', hi: 'घंटी बज रही है' },
  approved: { tone: 'go', live: true, en: 'Allowed in', hi: 'इजाज़त मिल गई' },
  denied: { tone: 'stop', en: 'Not allowed', hi: 'मना किया' },
  no_reply: { tone: 'bay', en: 'No answer', hi: 'जवाब नहीं मिला' },
  leave_at_gate: { tone: 'off', en: 'Kept at the gate', hi: 'गेट पर रखा' },
  inside: { tone: 'go', en: 'Inside', hi: 'अंदर' },
  left: { tone: 'off', en: 'Left', hi: 'चले गए' },
  cancelled: { tone: 'off', en: 'Went away', hi: 'वापस गए' },
}

/** A child who goes out alone passes the gate the other way: once let through they are out, and when they leave the list they are back. */
const childWords: Partial<Record<VisitStatus, Word>> = {
  approved: { tone: 'go', live: true, en: 'May go out', hi: 'जाने की इजाज़त' },
  inside: { tone: 'go', en: 'Out', hi: 'बाहर' },
  left: { tone: 'off', en: 'Back', hi: 'वापस आ गए' },
  cancelled: { tone: 'off', en: 'Did not go', hi: 'नहीं गए' },
}
/** Where a visit stands, in words. Of what the night has closed they say no more than that nobody saw it: least of all that a child is back. */
export function visitWord(v: Pick<Visit, 'kind' | 'status' | 'dropAt' | 'leftAt' | 'leftVia'>): Word {
  const child = v.kind === 'child_exit'
  const unseen = v.leftVia === 'system'
  if (unseen && v.status === 'cancelled') {
    if (v.dropAt === 'gate') return { tone: 'off', en: 'No parcel written down', hi: 'पार्सल दर्ज नहीं हुआ' }
    return child ? { tone: 'off', en: 'Not seen going out', hi: 'जाते नहीं दिखे' } : { tone: 'off', en: 'Not seen coming in', hi: 'आते नहीं दिखे' }
  }
  if (unseen && v.status === 'left') return child ? { tone: 'off', en: 'Not seen coming back', hi: 'लौटते नहीं दिखे' } : { tone: 'off', en: 'Not seen leaving', hi: 'जाते नहीं दिखे' }
  // The rider is on the way to the guard with it, or has taken it along again. It is kept once it has been written down.
  if (v.status === 'leave_at_gate' && !v.leftAt) return { tone: 'enamel', en: 'To be kept at the gate', hi: 'गेट पर रखा जाएगा' }
  return (child && childWords[v.status]) || visitWords[v.status]
}

/** `Until tomorrow, 4:50 am`. A pass that runs to the end of a day only names the day. */
export function passUntil(at: Date, { t, day, time }: { t: Say; day: (at: Date) => string; time: (at: Date) => string }): string {
  const on = day(at).replace(/^(Today|Tomorrow)/, (w) => w.toLowerCase())
  const when = istMinutes(at) === 24 * 60 - 1 ? on : `${on}, ${time(at)}`
  return t(`Until ${when}`, `${when} तक`)
}

/** What has come of a pass that is for more than one person or day. One tap at the gate may be for a car full of people, so a party is counted in heads. */
export function soFar(p: { kind: PassKind; uses: number; came: number; maxUses: number }, t: Say): string | null {
  if (p.maxUses < 2) return null
  if (p.kind === 'party') return t(`${p.came} of ${p.maxUses} have come`, `${p.maxUses} में से ${p.came} आए`)
  return p.uses === 0 ? t('Not used yet', 'अभी इस्तेमाल नहीं हुआ') : p.uses === 1 ? t('Used once', 'एक बार इस्तेमाल हुआ') : t(`Used ${p.uses} times`, `${p.uses} बार इस्तेमाल हुआ`)
}

/** "Swiggy, Rahul" or just a name; never says the same word twice. */
export const visitorName = (v: { name: string; company: string }): string => (v.company && v.company !== v.name ? `${v.company}, ${v.name}` : v.name)

/** Under a visitor who still waits. Somebody with homes in two societies has to know at which gate. */
export const toAnswer = (v: { societyId: string; society: string }, here: string | undefined, t: Say): string => `${v.societyId === here ? '' : `${v.society}. `}${t('Tap to answer', 'जवाब देने के लिए दबाएं')}`

/** What the guard tapped, in Hindi, for whoever reads Hindi. */
const REASONS: Record<string, string> = { 'Resident spoke on the intercom': 'निवासी ने इंटरकॉम पर बताया', 'Resident is with the visitor': 'निवासी मेहमान के साथ हैं', 'Known relative or neighbour': 'जान-पहचान का है', 'Emergency service': 'इमरजेंसी सेवा', 'A grown-up of the family is with them': 'परिवार का कोई बड़ा साथ है' }
/** Why the guard let somebody through without an answer. */
export const reasonOf = (v: Pick<Visit, 'overrideReason'>, t: Say): string => t(v.overrideReason, REASONS[v.overrideReason] ?? v.overrideReason)

/** The guard who let somebody through without an answer, where one did. The flat can have had its say after that, but this is who stood there. */
export const unaskedBy = (v: Pick<Visit, 'overrideReason' | 'decidedVia' | 'decidedBy' | 'guard'>): string | null => (v.overrideReason ? (v.decidedVia === 'override' && v.decidedBy) || v.guard : null)

/** Who let them in, for the history: "Meera, in the app". */
export function decidedLine(v: Pick<Visit, 'kind' | 'status' | 'dropAt' | 'decidedBy' | 'decidedVia'>, t: Say): string | null {
  if (!v.decidedVia) return null
  const no = v.status === 'denied'
  const who = v.decidedBy ?? ''
  if (v.status === 'leave_at_gate' && who && v.decidedVia === 'app') return t(`${who} asked for it`, `${who} ने कहा`)
  if (v.status === 'leave_at_gate' && v.decidedVia === 'call') return t('Asked over the phone', 'फ़ोन पर कहा')
  // Nobody of the flat had sent the rider away, as "asked for it" would say here.
  if (v.status === 'cancelled' && v.dropAt === 'gate' && v.decidedVia !== 'pass') return who ? t(`${who} wanted it kept at the gate`, `${who} ने गेट पर रखने को कहा था`) : t('Was to be kept at the gate', 'गेट पर रखना था')
  if (v.decidedVia === 'app') return no ? t(`Refused by ${who}`, `${who} ने मना किया`) : t(`Allowed by ${who}`, `${who} ने इजाज़त दी`)
  if (v.decidedVia === 'call') return no ? t('Refused over the phone', 'फ़ोन पर मना किया') : t('Allowed over the phone', 'फ़ोन पर इजाज़त दी')
  if (v.decidedVia === 'override') return v.kind === 'child_exit' ? t(`Let out by the guard, ${who}`, `गार्ड ${who} ने जाने दिया`) : t(`Let in by the guard, ${who}`, `गार्ड ${who} ने आने दिया`)
  return who ? t(`Pass from ${who}`, `${who} का पास`) : t('Standing rule', 'स्थायी नियम')
}
