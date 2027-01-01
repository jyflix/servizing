import { Crown, HandHeart, UsersThree, type Icon } from '@phosphor-icons/react'
import { fmtAgo, fmtDate } from '@shared/time'
import type { Society } from './measures'

/** The kinds of living the server knows, and what each brings with it from the first day. */
export const kinds: Record<Society['kind'], { label: string; short: string; about: string; icon: Icon }> = {
  family: { label: 'Family living', short: 'Family', about: 'Pool, gym, courts and a party hall. Children need a parent to say yes at the gate.', icon: UsersThree },
  senior: { label: 'Senior living', short: 'Senior', about: 'A good-morning check-in every day, a yoga hall, a library and a guest room.', icon: HandHeart },
  premium: { label: 'Premium living', short: 'Premium', about: 'Pool, tennis, squash, a mini theatre and a guest room.', icon: Crown },
}

/** `10 min ago`, `yesterday, 4:30 pm`, `on 12 Dec` */
export const seen = (at: Date, now: number): string => {
  const words = fmtAgo(at, now)
  return /^\d+ [A-Z]/.test(words) && words === fmtDate(at) ? `on ${words}` : words.charAt(0).toLowerCase() + words.slice(1)
}
