import { istDay, istMonth } from '../shared/time'
import type { Person } from './people'

/**
 * Puts the sample society back the way a journey needs it. All tests share one society, and a test that is tried again meets what
 * its first try has left behind. This is what the API is for in these tests: what a journey shows is done on the screens.
 */
const reason = 'Left by an earlier test'

/** Meera has one bill to pay, the one for this month. Whatever has been paid or billed since is taken back. */
export async function oneBillToPay(resident: Person, accountant: Person): Promise<{ unitId: string }> {
  type Mine = { unitId: string; bills: { id: string; month: string; status: string }[]; payments: { id: string; status: string; paidOn: string }[]; claims: { id: string }[] }
  const { unitId, bills, payments, claims } = await resident.read<Mine>('billing.myBills', {})
  for (const { id: paymentId } of claims) await accountant.call('billing.decide', { paymentId, decision: 'reject', reason })
  for (const p of payments) if (p.status === 'confirmed' && p.paidOn >= istDay()) await accountant.call('billing.cancelPayment', { paymentId: p.id, reason })
  for (const b of bills) if (b.month > istMonth() && b.status !== 'void') await accountant.call('billing.voidInvoice', { invoiceId: b.id, reason })
  return { unitId }
}

/** The flat has not used its one evening in the hall. */
export async function hallIsFree(resident: Person): Promise<void> {
  const { upcoming } = await resident.read<{ upcoming: { id: string; amenity: string }[] }>('amenities.mine')
  for (const b of upcoming) if (b.amenity === 'Party hall') await resident.call('amenities.cancel', { bookingId: b.id })
}
