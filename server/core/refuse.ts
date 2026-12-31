import { TRPCError, type TRPC_ERROR_CODE_KEY } from '@trpc/server'
import type { Pair } from '@shared/say'

/** A no in words people can act on. Its message is the English; whoever reads Hindi gets the other one (see the formatter in trpc.ts). */
export class Refusal extends TRPCError {
  readonly words: Pair
  constructor(code: TRPC_ERROR_CODE_KEY, en: string, hi: string, cause?: unknown) {
    super({ code, message: en, cause })
    this.words = [en, hi]
  }
}

export const refuse = (en: string, hi = en): Refusal => new Refusal('BAD_REQUEST', en, hi)
export const conflict = (en: string, hi = en): Refusal => new Refusal('CONFLICT', en, hi)
export const forbid = (en = 'Your role does not allow this.', hi = en): Refusal => new Refusal('FORBIDDEN', en, hi)
export const notAllowed = (): Refusal => forbid('Your role does not allow this.', 'आपको यह करने की अनुमति नहीं है।')
export const tooMany = (en: string, hi: string): Refusal => new Refusal('TOO_MANY_REQUESTS', en, hi)

export const SIGNED_OUT: Pair = ['Please sign in again.', 'कृपया फिर से साइन इन करें।']
export const UNCONFIRMED: Pair = ['The office has to confirm your flat first.', 'पहले ऑफिस को आपका फ्लैट मंज़ूर करना होगा।']
export const BROKEN: Pair = ['Something went wrong on our side. Please try again.', 'हमारी तरफ़ से कुछ गड़बड़ हुई। फिर कोशिश करें।']

/** What somebody may ask for that is not there. The verb goes with its noun: a flat is `मिला`, a vehicle `मिली`. */
const NOT_THERE = {
  alert: 'अलर्ट नहीं मिला',
  answer: 'जवाब अब यहां नहीं है',
  bill: 'बिल नहीं मिला',
  'bill photo': 'बिल की फ़ोटो नहीं मिली',
  booking: 'बुकिंग नहीं मिली',
  charge: 'रकम नहीं मिली',
  checkpoint: 'पॉइंट नहीं मिला',
  complaint: 'शिकायत नहीं मिली',
  'crew member': 'टीम का सदस्य नहीं मिला',
  document: 'दस्तावेज़ नहीं मिला',
  equipment: 'मशीन नहीं मिली',
  expense: 'खर्च नहीं मिला',
  file: 'फ़ाइल नहीं मिली',
  flat: 'फ्लैट नहीं मिला',
  handover: 'हैंडओवर नहीं मिला',
  'handover note': 'नोट नहीं मिला',
  helper: 'सहायक नहीं मिला',
  incident: 'घटना नहीं मिली',
  item: 'सामान नहीं मिला',
  'joining link': 'जुड़ने का लिंक नहीं मिला',
  'leave request': 'छुट्टी की अर्ज़ी नहीं मिली',
  licence: 'लाइसेंस नहीं मिला',
  notice: 'सूचना नहीं मिली',
  parcel: 'पार्सल नहीं मिला',
  part: 'पुर्ज़ा नहीं मिला',
  pass: 'पास नहीं मिला',
  payment: 'भुगतान नहीं मिला',
  permit: 'परमिट नहीं मिला',
  person: 'व्यक्ति नहीं मिला',
  place: 'जगह नहीं मिली',
  poll: 'वोटिंग नहीं मिली',
  'request. Someone may have answered it already': 'अर्ज़ी नहीं मिली। शायद कोई पहले ही जवाब दे चुका है',
  resident: 'निवासी नहीं मिला',
  society: 'सोसाइटी नहीं मिली',
  tower: 'टावर नहीं मिला',
  'upkeep plan': 'जांच का प्लान नहीं मिला',
  vehicle: 'गाड़ी नहीं मिली',
  vendor: 'कंपनी नहीं मिली',
  visit: 'एंट्री नहीं मिली',
  work: 'जांच नहीं मिली',
} as const
export const notFound = (what: keyof typeof NOT_THERE): Refusal => new Refusal('NOT_FOUND', `We could not find that ${what}.`, `यह ${NOT_THERE[what]}।`)
