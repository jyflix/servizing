import { subOf } from '@shared/catalog'
import { raisedHi } from '@/features/upkeep/hindi'
import { titleOf, type Named, type T } from './words'

/**
 * For the people who do the work. Most complaints are written in English and most of the crew read Hindi, so they get the kind of
 * problem in Hindi first, and what the resident wrote below it. What a check of a machine has written is known word for word, and
 * comes in Hindi as well. Residents' pages do without this, because the list of those words is long.
 */
export function jobTitle(x: Named, t: T): { main: string; more: string | null } {
  const s = x.sub ? subOf(x.category, x.sub) : undefined
  const hindi = t('', 'hi') !== ''
  if (!hindi || !s || s.id === 'other' || /[\u0900-\u097f]/.test(x.title)) return { main: titleOf(x, t), more: null }
  return { main: s.hi, more: s.en === x.title ? null : raisedHi(x.title) }
}
/** A title or a text as it was written, and in Hindi where a check of a machine wrote it. */
export const asWritten = (text: string, t: T): string => t(text, raisedHi(text))
