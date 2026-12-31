import { customType, text, timestamp } from 'drizzle-orm/pg-core'

export const id = () => text().primaryKey()
export const at = () => timestamp({ withTimezone: true, mode: 'date' })
/** An IST calendar day, `YYYY-MM-DD`. Kept as text so no driver can shift it across a time zone. */
export const day = () => text()
export const createdAt = () => at().notNull().defaultNow()

export const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (v) => (v instanceof Uint8Array ? v : new Uint8Array(v as ArrayBufferLike)),
})
