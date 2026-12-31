import { allocate } from '@shared/billing'
import type { Paise } from '@shared/money'
import type { Bill } from './words'

/** A sum, and the last day for it. */
export interface Part {
  paise: Paise
  dueOn: string
  /** Days since that last day, or nought. */
  daysLate: number
  bills: number
}

/**
 * What is still to pay, and by when. At the end of a month two bills are often open with a month between them, and nobody should read
 * that all of it is due today. What is late comes first, as one sum. Payments the office is checking count as paid, oldest bill first.
 */
export function toPayBy({ bills, checkingPaise, toPayPaise }: { bills: readonly Pick<Bill, 'id' | 'dueOn' | 'daysLate' | 'outstandingPaise'>[]; checkingPaise: Paise; toPayPaise: Paise }): Part[] {
  const open = bills.filter((b) => b.outstandingPaise > 0).sort((a, b) => a.dueOn.localeCompare(b.dueOn))
  const covered = new Map(allocate(checkingPaise, open).applied.map((x) => [x.invoiceId, x.amountPaise]))
  const parts: Part[] = []
  for (const b of open) {
    const paise = b.outstandingPaise - (covered.get(b.id) ?? 0)
    if (paise <= 0) continue
    const last = parts.at(-1)
    if (last && (b.daysLate > 0 || b.dueOn === last.dueOn)) {
      last.paise += paise
      last.bills++
    } else parts.push({ paise, dueOn: b.dueOn, daysLate: b.daysLate, bills: 1 })
  }
  // The server's sum is the true one: a payment being checked also stops the interest from the day it was made. The oldest takes the difference.
  let over = parts.reduce((n, p) => n + p.paise, 0) - toPayPaise
  for (const p of parts) {
    const off = Math.min(over, p.paise)
    p.paise -= off
    over -= off
  }
  return parts.filter((p) => p.paise > 0)
}
