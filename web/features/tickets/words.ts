import { HandsPraying, Lightning, RoadHorizon, Sparkle, type Icon } from '@phosphor-icons/react'
import { HOLD_REASONS, SKILLS, subOf, type Skill } from '@shared/catalog'
import type { Out } from '@/lib/api'

export type Detail = Out['tickets']['get']
export type Item = Out['tickets']['board']['items'][number]
export type Job = Out['tickets']['jobs']['open'][number]
export type StoryEvent = Detail['events'][number]
type Both = { en: string; hi: string }
type T = (en: string, hi: string) => string

/** `Ramesh Kumar` to `Ramesh`, and `Md. Imran Khan` to `Md. Imran`. */
export const firstOf = (name: string): string => /^((md|mohd|dr|smt|shri|mr|mrs|ms)\.?\s+)?\S+/i.exec(name)?.[0] ?? name

type Named = { title: string; category: string; sub?: string }
/** The name of a complaint. One that was never given its own is called after its kind, in the reader's language. */
export const titleOf = (x: Named, t: T): string => {
  const s = x.sub ? subOf(x.category, x.sub) : undefined
  return s && s.en === x.title ? t(s.en, s.hi) : x.title
}
/**
 * For the people who do the work. Most complaints are written in English and most of the crew read Hindi, so they get the kind of
 * problem in Hindi first, and what the resident wrote below it.
 */
export function jobTitle(x: Named, t: T): { main: string; more: string | null } {
  const s = x.sub ? subOf(x.category, x.sub) : undefined
  const hindi = t('', 'hi') !== ''
  if (!hindi || !s || s.id === 'other' || /[\u0900-\u097f]/.test(x.title)) return { main: titleOf(x, t), more: null }
  return { main: s.hi, more: s.en === x.title ? null : x.title }
}

interface Times {
  t: T
  day: (at: Date | number | string) => string
  time: (at: Date | number) => string
}
const soft = (day: string) => day.replace(/^(Today|Tomorrow|Yesterday)/, (w) => w.toLowerCase())
/** `4:40 pm` that never leaves its `pm` behind at the end of a line. */
const clock = (at: Date, w: Pick<Times, 'time'>): string => w.time(at).replace(' ', '\u00a0')
/** `today, 4:40 pm`, for the middle of a sentence. */
export const inWords = (at: Date, w: Pick<Times, 'day' | 'time'>): string => `${soft(w.day(at))}, ${clock(at, w)}`
/** `tomorrow, 4:40 pm` or `on Sat, 2 Jan, 4:40 pm`. */
export const onWhen = (at: Date, w: Times): string => {
  const day = w.day(at)
  return w.t(`${/^(Today|Tomorrow|Yesterday)/.test(day) ? soft(day) : `on ${day}`}, ${clock(at, w)}`, `${day}, ${clock(at, w)}`)
}

/** Who we promise to send, as part of a sentence. */
export const crewWords: Record<Skill, Both> = {
  electrician: { en: 'An electrician', hi: 'इलेक्ट्रीशियन' },
  plumber: { en: 'A plumber', hi: 'प्लंबर' },
  carpenter: { en: 'A carpenter', hi: 'बढ़ई' },
  mason: { en: 'A mason', hi: 'राजमिस्त्री' },
  lift: { en: 'The lift technician', hi: 'लिफ्ट तकनीशियन' },
  housekeeping: { en: 'The cleaning team', hi: 'सफ़ाई टीम' },
  gardener: { en: 'The gardener', hi: 'माली' },
  plant: { en: 'The plant operator', hi: 'प्लांट ऑपरेटर' },
  pest: { en: 'The pest control team', hi: 'पेस्ट कंट्रोल टीम' },
  multi_skill: { en: 'The maintenance team', hi: 'मेंटेनेंस टीम' },
}

const dutyHi: Record<string, string> = { 'here now': 'अभी यहां', 'shift not started': 'शिफ्ट शुरू नहीं हुई', 'not in yet': 'अभी नहीं आए', 'gone for the day': 'घर जा चुके', 'on leave today': 'आज छुट्टी पर', 'absent today': 'आज ग़ैरहाज़िर', 'day off today': 'आज साप्ताहिक छुट्टी', 'no open jobs': 'कोई काम नहीं', 'No trade recorded': 'हुनर दर्ज नहीं' }
/** Why somebody is where they are in the list of who could go: `Plumber, here now, 3 open jobs`. The server says it in English only. */
export const reasonIn = (reason: string, t: T): string =>
  t(reason, reason.split(', ').map((part) => dutyHi[part] ?? Object.values(SKILLS).find((s) => s.en === part.replace(/ by trade$/, ''))?.hi ?? part.replace(/^(\d+) open jobs?$/, '$1 काम हाथ में')).join(', '))

export type Thanks = 'quick' | 'polite' | 'neat' | 'extra_mile'
/** A thank-you card has its own colours, the same wherever it is seen. */
export const thanksFace: Record<Thanks, Both & { icon: Icon; line: Both; sky: string; ink: string; dot: string }> = {
  quick: { icon: Lightning, en: 'Quick work', hi: 'फटाफट काम', line: { en: 'Done before the tea got cold', hi: 'चाय ठंडी होने से पहले काम पूरा' }, sky: '#ffd66b', ink: '#5b3b00', dot: '#e2452b' },
  polite: { icon: HandsPraying, en: 'Very polite', hi: 'अच्छा व्यवहार', line: { en: 'Welcome at our door any day', hi: 'हमारे घर हमेशा स्वागत है' }, sky: '#f7c4d2', ink: '#6d1f44', dot: '#1d3ba8' },
  neat: { icon: Sparkle, en: 'Neat work', hi: 'साफ़-सुथरा काम', line: { en: 'Left the place cleaner than before', hi: 'जगह पहले से भी साफ़ छोड़ी' }, sky: '#bfe6dc', ink: '#0e4b43', dot: '#f2b61c' },
  extra_mile: { icon: RoadHorizon, en: 'Went the extra mile', hi: 'उम्मीद से बढ़कर', line: { en: 'Did more than was asked', hi: 'जितना कहा, उससे ज़्यादा किया' }, sky: '#cdd8ff', ink: '#1a2c78', dot: '#ee6a1f' },
}

export const holdWords = (id: string): Both => HOLD_REASONS.find((r) => r.id === id) ?? { en: 'On hold', hi: 'रुका हुआ' }
/** The same reasons as part of a sentence: "on hold, waiting for a part". */
export const holdLine = (id: string, t: T): string => {
  const h = holdWords(id)
  return t(h.en.charAt(0).toLowerCase() + h.en.slice(1), h.hi)
}

/** What is happening, the way one person would tell another. */
export function saysNow(x: Pick<Detail, 'status' | 'assignee' | 'holdReason' | 'reopens' | 'unitId'>, t: T): string {
  const who = x.assignee ? firstOf(x.assignee.name) : ''
  switch (x.status) {
    case 'new':
      return x.reopens ? t('Opened again', 'दोबारा खुली') : t('Finding someone', 'किसी को ढूंढ रहे हैं')
    case 'assigned':
      return t(`${who} has this`, `यह ${who} के पास है`)
    case 'accepted':
      return t(`${who} will come`, `${who} आएंगे`)
    case 'on_the_way':
      return t(`${who} is on the way`, `${who} रास्ते में हैं`)
    case 'in_progress':
      return t(`${who} is working on it`, `${who} काम कर रहे हैं`)
    case 'on_hold':
      return t(`On hold, ${holdLine(x.holdReason, t)}`, `रुका हुआ, ${holdLine(x.holdReason, t)}`)
    case 'resolved':
      return who ? t(`${who} says it is done`, `${who} के अनुसार काम हो गया`) : t('The work is done', 'काम हो गया')
    case 'closed':
      return t('Fixed and closed', 'ठीक होकर बंद हुई')
    case 'cancelled':
      return t('Cancelled', 'रद्द')
  }
}

/** While help is on its way. Short enough to read with shaking hands. */
export const safety: Record<string, Both[]> = {
  'electrical.sparking': [
    { en: 'Switch off the main MCB if you can reach it safely.', hi: 'सुरक्षित हो तो मेन एमसीबी बंद करें।' },
    { en: 'Do not touch the spot. Keep water away.', hi: 'उस जगह को न छुएं। पानी दूर रखें।' },
  ],
  'plumbing.burst': [
    { en: 'Close the main valve, near the kitchen or the bathroom door.', hi: 'मेन वॉल्व बंद करें, रसोई या बाथरूम के पास।' },
    { en: 'If water is near a socket, switch off the power.', hi: 'पानी सॉकेट के पास हो तो बिजली बंद करें।' },
  ],
  'lift.trapped': [
    { en: 'Talk to them. Say that help is coming.', hi: 'उनसे बात करें। कहें कि मदद आ रही है।' },
    { en: 'Do not force the doors open.', hi: 'दरवाज़े ज़बरदस्ती न खोलें।' },
  ],
  'common_power.wires': [
    { en: 'Keep everyone away, children first.', hi: 'सबको दूर रखें, पहले बच्चों को।' },
    { en: 'Do not touch or move the wires.', hi: 'तार को न छुएं, न हटाएं।' },
  ],
}

export const starWords: Both[] = [
  { en: 'Not good', hi: 'अच्छा नहीं' },
  { en: 'Could be better', hi: 'बेहतर हो सकता था' },
  { en: 'All right', hi: 'ठीक-ठाक' },
  { en: 'Good', hi: 'अच्छा' },
  { en: 'Excellent', hi: 'बहुत बढ़िया' },
]

/** The labels on a bill carry the complaint's number. On the complaint itself that is noise. */
export const plainLabel = (label: string): string => label.replace(/, complaint #\d+$/, '').replace(/ × /, ' at ')
