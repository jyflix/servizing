import { Broom, Car, HandWaving, Moped, Student, Wrench, type Icon } from '@phosphor-icons/react'

/** One solid colour per kind of arrival, so a guard learns the pad by colour within a day. */
export const pad: { id: 'guest' | 'delivery' | 'cab' | 'service' | 'helper' | 'child_exit'; icon: Icon; en: string; hi: string; bg: string; fg: string }[] = [
  { id: 'delivery', icon: Moped, en: 'Delivery', hi: 'डिलीवरी', bg: '#f5b51b', fg: '#2a1f00' },
  { id: 'guest', icon: HandWaving, en: 'Guest', hi: 'मेहमान', bg: '#1d3ba8', fg: '#ffffff' },
  { id: 'cab', icon: Car, en: 'Cab', hi: 'कैब', bg: '#16703f', fg: '#ffffff' },
  { id: 'service', icon: Wrench, en: 'Service', hi: 'सर्विस', bg: '#0f6076', fg: '#ffffff' },
  { id: 'helper', icon: Broom, en: 'House help', hi: 'घरेलू सहायक', bg: '#7a3b72', fg: '#ffffff' },
  { id: 'child_exit', icon: Student, en: 'Child going out', hi: 'बच्चा बाहर', bg: '#b04a17', fg: '#ffffff' },
]
export const padOf = (id: string) => pad.find((p) => p.id === id)
