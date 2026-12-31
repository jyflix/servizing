/** One sentence in both languages, in the order `t('Let in', 'अंदर आने दें')` has them on the pages. */
export type Pair = readonly [en: string, hi: string]

const hindi = new Map<string, string>()
const english = new Map<string, string>()

/**
 * For a sentence that can only travel as one text: the message of a rule for a field, or a note the app writes into its records by
 * itself. It goes in English, and whoever puts it before somebody who reads Hindi finds that here.
 */
export function say(en: string, hi: string): string {
  hindi.set(en, hi)
  english.set(hi, en)
  return en
}
/** What `say` was told about this sentence. Nothing for what people wrote themselves. */
export const inHindi = (en: string): string | undefined => hindi.get(en)
/** The other way round, for a form that sends back the words it was filled with: on record they are English again. */
export const inEnglish = (hi: string): string | undefined => english.get(hi)
