import { holdWords, inWords, reasonIn, type Detail, type StoryEvent } from './words'
import { roleInfo, type Role } from '@shared/roles'
import type { Priority } from '@shared/tickets'
import { partHi } from '@/features/money/lines'
import { priorityWords } from './face'

type T = (en: string, hi: string) => string
interface Times {
  t: T
  day: (at: Date | number | string) => string
  time: (at: Date | number) => string
}
export interface StoryLine {
  text: string
  /** What the person wrote along with it. */
  note?: string
  tone?: 'good' | 'bad' | 'quiet'
  /** Taken back later. */
  struck?: boolean
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '')

/** One step in a complaint's story, as a plain sentence. Comments are not here: they are shown as somebody's own words. */
export function lineOf(e: StoryEvent, x: Pick<Detail, 'source' | 'unitId'>, words: Times): StoryLine {
  const { t } = words
  const who = e.by ?? (e.role === 'system' ? t('The app', 'ऐप') : t(roleInfo[e.role as Role].label, roleInfo[e.role as Role].labelHi))
  const d = e.data ?? {}
  const note = e.note || undefined
  switch (e.kind) {
    case 'created':
      if (e.role === 'system') return { text: t('Found during an upkeep check', 'देखरेख की जांच में मिली') }
      if (x.source === 'phone') return { text: t(`${who} took this over the phone`, `${who} ने फ़ोन पर दर्ज की`) }
      if (x.source === 'walkin') return { text: t(`${who} took this at the desk`, `${who} ने डेस्क पर दर्ज की`) }
      return { text: t(`${who} raised this`, `${who} ने शिकायत दर्ज की`) }
    case 'assigned':
      return { text: d.auto ? t(`Given to ${text(d.to)} by the app`, `ऐप ने ${text(d.to)} को सौंपा`) : t(`${who} gave it to ${text(d.to)}`, `${who} ने ${text(d.to)} को सौंपा`), note: note ?? (reasonIn(text(d.reason), t) || undefined) }
    case 'accepted':
      return { text: t(`${who} said yes`, `${who} ने हां कहा`) }
    case 'declined':
      return { text: t(`${who} could not take it`, `${who} यह काम नहीं ले सके`), note, tone: 'bad' }
    case 'on_the_way':
      return { text: t(`${who} set off`, `${who} निकले`) }
    case 'started':
      return { text: t(`${who} started work`, `${who} ने काम शुरू किया`) }
    case 'held': {
      const h = holdWords(text(d.reason))
      const until = text(d.until) ? new Date(text(d.until)) : null
      return { text: until ? t(`On hold until ${inWords(until, words)}: ${h.en.toLowerCase()}`, `${inWords(until, words)} तक रुका: ${h.hi}`) : t(`On hold: ${h.en.toLowerCase()}`, `रुका: ${h.hi}`), note }
    }
    case 'resumed':
      return { text: t('Work carried on', 'काम फिर शुरू हुआ'), note }
    case 'resolved':
      return { text: t(`${who} finished the work`, `${who} ने काम पूरा किया`), note, tone: 'good' }
    case 'closed':
      if (d.withCode) return { text: t('Closed with the code from the resident', 'निवासी के कोड से बंद हुई'), tone: 'good' }
      if (d.silence) return { text: t('Closed by itself, because nobody said otherwise', 'कोई जवाब न आने पर अपने आप बंद हुई') }
      if (d.byOffice) return { text: t(`${who} closed it for the resident`, `${who} ने निवासी की ओर से बंद की`), note, tone: 'good' }
      return { text: x.unitId ? t(`${who} confirmed it is fixed`, `${who} ने पुष्टि की कि ठीक है`) : t(`${who} checked it and closed it`, `${who} ने जांचकर बंद की`), note, tone: 'good' }
    case 'reopened':
      return { text: t(`${who} opened it again`, `${who} ने दोबारा खोली`), note, tone: 'bad' }
    case 'cancelled':
      return { text: t(`${who} cancelled it`, `${who} ने रद्द की`), note }
    case 'photo':
      return { text: Number(d.count) > 1 ? t(`${who} added ${Number(d.count)} photos`, `${who} ने ${Number(d.count)} फ़ोटो जोड़ीं`) : t(`${who} added a photo`, `${who} ने फ़ोटो जोड़ी`), tone: 'quiet' }
    case 'part':
      if (d.removed) return { text: t(note ?? '', partHi(typeof d.hi === 'string' ? d.hi : (note ?? ''))), tone: 'quiet' }
      return { text: d.labour ? t(`Labour added: ${(note ?? '').replace(/^Labour, /, '')}`, `मज़दूरी जोड़ी: ${(note ?? '').replace(/^Labour, /, '')}`) : t(`Used ${note ?? ''}`, `लगाया: ${partHi(note ?? '')}`), tone: 'quiet', struck: d.undone === true }
    case 'rated':
      return { text: t(`${who} gave ${Number(d.stars)} of 5 stars`, `${who} ने 5 में से ${Number(d.stars)} स्टार दिए`), note, tone: Number(d.stars) >= 4 ? 'good' : undefined }
    case 'priority': {
      const [from, to] = [priorityWords[d.from as Priority], priorityWords[d.to as Priority]]
      return { text: from && to ? t(`${who} changed it from ${from.en.toLowerCase()} to ${to.en.toLowerCase()}`, `${who} ने ${from.hi} से ${to.hi} किया`) : t(`${who} changed the priority`, `${who} ने प्राथमिकता बदली`), note }
    }
    case 'escalated': {
      const told = roleInfo[d.tell as Role]
      return { text: told ? t(`${told.label} told: ${(note ?? '').charAt(0).toLowerCase() + (note ?? '').slice(1)}`, `${told.labelHi} को बताया: समय पर काम नहीं हुआ`) : (note ?? ''), tone: 'bad' }
    }
    case 'reminded':
      return { text: t(`${who} asked when someone will come`, `${who} ने पूछा कि कोई कब आएगा`) }
    default:
      return { text: note ?? '' }
  }
}
