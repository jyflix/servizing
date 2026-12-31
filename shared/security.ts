/** Permission for something bigger than a visit. The notice gives the office time to plan the lift, the guard and the parking. */
export const PERMIT_KINDS = {
  move_in: { en: 'Moving in', hi: 'घर में शिफ्ट होना', noticeDays: 1, maxDays: 7 },
  move_out: { en: 'Moving out', hi: 'घर खाली करना', noticeDays: 1, maxDays: 7 },
  renovation: { en: 'Renovation', hi: 'घर में मरम्मत का काम', noticeDays: 1, maxDays: 92 },
  goods_out: { en: 'Taking goods out', hi: 'सामान बाहर ले जाना', noticeDays: 0, maxDays: 7 },
} as const
export type PermitKind = keyof typeof PERMIT_KINDS

export const INCIDENT_KINDS = {
  theft: { en: 'Theft', hi: 'चोरी' },
  dispute: { en: 'Dispute', hi: 'झगड़ा' },
  damage: { en: 'Damage', hi: 'नुकसान' },
  trespass: { en: 'Trespass', hi: 'बिना इजाज़त घुसना' },
  parking: { en: 'Parking', hi: 'पार्किंग' },
  fire: { en: 'Fire', hi: 'आग' },
  accident: { en: 'Accident', hi: 'दुर्घटना' },
  other: { en: 'Other', hi: 'अन्य' },
} as const
export type IncidentKind = keyof typeof INCIDENT_KINDS

/** What the log book asks for besides the note. */
export const LOG_FIELDS = {
  key: { en: 'Key', hi: 'चाबी' },
  person: { en: 'Person', hi: 'किसका नाम' },
  item: { en: 'Item', hi: 'सामान' },
  litres: { en: 'Litres', hi: 'लीटर' },
  vehicle: { en: 'Vehicle number', hi: 'गाड़ी नंबर' },
} as const
export type LogField = keyof typeof LOG_FIELDS

/** Kinds of entry in the guard post's log book, with the fields each one shows. A kind without fields needs a note. */
export const LOG_KINDS: Record<LogKind, { en: string; hi: string; fields: readonly LogField[]; required: readonly LogField[] }> = {
  note: { en: 'Note', hi: 'नोट', fields: [], required: [] },
  handover: { en: 'For the next shift', hi: 'अगली शिफ्ट के लिए', fields: [], required: [] },
  key_out: { en: 'Key given', hi: 'चाबी दी', fields: ['key', 'person'], required: ['key', 'person'] },
  key_in: { en: 'Key returned', hi: 'चाबी वापस आई', fields: ['key', 'person'], required: ['key'] },
  material_in: { en: 'Material in', hi: 'सामान अंदर आया', fields: ['item', 'vehicle'], required: ['item'] },
  material_out: { en: 'Material out', hi: 'सामान बाहर गया', fields: ['item', 'vehicle'], required: ['item'] },
  tanker: { en: 'Water tanker', hi: 'पानी का टैंकर', fields: ['litres', 'vehicle'], required: ['litres'] },
}
export type LogKind = 'note' | 'handover' | 'key_out' | 'key_in' | 'material_in' | 'material_out' | 'tanker'
