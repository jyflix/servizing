import { Armchair, ArrowUUpLeft, BoxArrowDown, BoxArrowUp, CarProfile, Detective, DotsThreeCircle, Drop, Fire, FirstAid, HandFist, HandGrabbing, Handshake, Hammer, House, Key, NotePencil, PaintRoller, Truck, type Icon } from '@phosphor-icons/react'
import { fmtVehicle } from '@shared/format'
import { count } from '@shared/money'
import type { IncidentKind, LogKind, PermitKind } from '@shared/security'
import type { Out } from '@/lib/api'
import { dateHi } from '@/lib/i18n'
import type { Tone } from '@/ui/Lamp'

export type Say = (en: string, hi: string) => string
export const first = (name: string): string => name.split(' ')[0] ?? name
/** A date from `fmtDate` in the reader's language, kept on one line. */
export const dated = (text: string, t: Say): string => t(text, dateHi(text)).replace(/ /g, '\u00a0')

/** `12:07`, or `1:12:07` after an hour. */
export const clock = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
}

/**
 * Words people tap instead of typing. The English is what goes on record, because the office reads English; a Hindi reader
 * sees the Hindi again wherever the record is shown.
 */
type Phrase = readonly [en: string, hi: string]
export const PROBLEMS: readonly Phrase[] = [
  ['Light is off', 'लाइट बंद है'],
  ['Door is open', 'दरवाज़ा खुला है'],
  ['Water is leaking', 'पानी टपक रहा है'],
  ['Something is broken', 'कुछ टूटा है'],
  ['A person I do not know', 'कोई अनजान आदमी'],
  ['A vehicle I do not know', 'कोई अनजान गाड़ी'],
]
export const WHY_MISSED: readonly Phrase[] = [
  ['Called back to the gate', 'गेट पर वापस बुलाया'],
  ['The way was locked', 'रास्ता बंद था'],
  ['Sticker is torn or gone', 'स्टिकर फटा है या नहीं है'],
  ['Emergency', 'इमरजेंसी'],
  ['Started by mistake', 'गलती से शुरू हुई'],
]
/** What a report says when the guard sends no words of their own. */
export const WHAT_HAPPENED: Record<IncidentKind, Phrase> = {
  theft: ['Something was stolen', 'कुछ चोरी हुआ है'],
  dispute: ['People are fighting', 'लोग झगड़ रहे हैं'],
  damage: ['Something was damaged', 'कुछ टूट-फूट हुई है'],
  trespass: ['A stranger got in', 'कोई अनजान अंदर आया'],
  parking: ['A vehicle is in the way', 'गाड़ी गलत जगह खड़ी है'],
  fire: ['Fire or smoke', 'आग या धुआं'],
  accident: ['Someone is hurt', 'किसी को चोट लगी है'],
  other: ['Something else happened', 'कुछ और हुआ है'],
}
const known = new Map<string, string>([...PROBLEMS, ...WHY_MISSED, ...Object.values(WHAT_HAPPENED)])
/** Says a tapped phrase in the reader's language, and leaves anything typed by hand as it is. */
export const sayAgain = (text: string, t: Say): string => t(text, known.get(text) ?? text)
/** The server answers a scan in English. These are its answers for a guard who reads Hindi. */
export function sayNo(why: string, t: Say): string {
  const hi = /already checked/.test(why) ? 'यह पॉइंट इस गश्त में देख लिया है।' : /no longer on the round/.test(why) ? 'यह पॉइंट अब गश्त में नहीं है। अगले पर जाएं।' : /no round going/.test(why) ? 'कोई गश्त चालू नहीं है। पहले शुरू करें।' : /not one of our/.test(why) ? 'यह हमारा पॉइंट नहीं है। स्टिकर देखकर फिर स्कैन करें।' : why
  return t(why, hi)
}

export const incidentFace: Record<IncidentKind, { icon: Icon; usual: Severity }> = {
  theft: { icon: HandGrabbing, usual: 'medium' },
  dispute: { icon: HandFist, usual: 'medium' },
  damage: { icon: Hammer, usual: 'low' },
  trespass: { icon: Detective, usual: 'medium' },
  parking: { icon: CarProfile, usual: 'low' },
  fire: { icon: Fire, usual: 'high' },
  accident: { icon: FirstAid, usual: 'high' },
  other: { icon: DotsThreeCircle, usual: 'low' },
}
/** What cannot wait stands first. */
export const incidentKinds: IncidentKind[] = ['fire', 'accident', 'theft', 'dispute', 'trespass', 'parking', 'damage', 'other']

export type Severity = Out['security']['incidents']['items'][number]['severity']
export const severityWords: Record<Severity, { en: string; hi: string; tone: Tone; rank: number }> = {
  high: { en: 'Someone must come now', hi: 'अभी किसी को आना होगा', tone: 'stop', rank: 0 },
  medium: { en: 'To be looked at today', hi: 'आज देखना है', tone: 'bay', rank: 1 },
  low: { en: 'Can wait', hi: 'रुक सकता है', tone: 'off', rank: 2 },
}

export const logFace: Record<LogKind, Icon> = { note: NotePencil, handover: Handshake, key_out: Key, key_in: ArrowUUpLeft, material_in: BoxArrowDown, material_out: BoxArrowUp, tanker: Drop }
/** In the order people look things up: the tanker bill first. */
export const logKinds: LogKind[] = ['tanker', 'material_in', 'material_out', 'key_out', 'key_in', 'note', 'handover']

export type LogEntry = Out['security']['log']['items'][number]
/** An entry as the paper register would have it: one plain sentence, and what else was noted under it. */
export function logLine(e: Pick<LogEntry, 'kind' | 'note' | 'detail'>, t: Say): { text: string; more: string[] } {
  const d = e.detail ?? {}
  const vehicle = d.vehicle ? fmtVehicle(d.vehicle) : ''
  const more = [vehicle, e.note].filter(Boolean)
  switch (e.kind) {
    case 'tanker': {
      const litres = count(Number(d.litres ?? 0))
      return { text: t(`Water tanker, ${litres} litres`, `पानी का टैंकर, ${litres} लीटर`), more }
    }
    case 'material_in':
      return { text: t(`${d.item} came in`, `${d.item} अंदर आया`), more }
    case 'material_out':
      return { text: t(`${d.item} went out`, `${d.item} बाहर गया`), more }
    case 'key_out':
      return { text: t(`${d.key} key given to ${d.person}`, `${d.key} की चाबी ${d.person} को दी`), more }
    case 'key_in':
      return { text: d.person ? t(`${d.key} key back from ${d.person}`, `${d.key} की चाबी ${d.person} से वापस आई`) : t(`${d.key} key is back`, `${d.key} की चाबी वापस आई`), more }
    default:
      return { text: e.note, more: [] }
  }
}

export const permitFace: Record<PermitKind, Icon> = { move_in: House, move_out: Truck, renovation: PaintRoller, goods_out: Armchair }
