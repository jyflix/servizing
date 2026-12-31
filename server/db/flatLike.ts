import { sql, type SQL } from 'drizzle-orm'
import { plainLabel } from '@shared/flats'
import { schema } from './client'

/** Flats whose label contains what was typed, with or without its hyphen. Matches nothing when nothing useful was typed. */
export function flatLike(text: string): SQL {
  const plain = plainLabel(text)
  return plain ? sql`regexp_replace(upper(${schema.units.label}), '[^A-Z0-9]', '', 'g') like ${`%${plain}%`}` : sql`false`
}
