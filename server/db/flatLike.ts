import { or, sql, type SQL } from 'drizzle-orm'
import { labelParts } from '@shared/flats'
import { schema } from './client'

/** What may stand between the parts of a flat's name. People leave it out, or write something else there. */
const BETWEEN = ' -–—‑/\\.,:;_\'’"()[]&+#*'

/** Flats whose label contains what was typed, with or without its hyphen. Matches nothing when nothing useful was typed. */
export function flatLike(text: string): SQL {
  const label = sql`translate(upper(${schema.units.label}), ${BETWEEN}, '')`
  return or(...labelParts(text).map((part) => sql`${label} like ${`%${part}%`}`)) ?? sql`false`
}
