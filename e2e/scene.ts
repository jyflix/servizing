import { istDay } from '../shared/time'
import type { Person } from './people'

/**
 * Puts the sample society back the way a journey needs it. All tests share one society, and a test that is tried again meets what
 * its first try has left behind. This is what the API is for in these tests: what a journey shows is done on the screens.
 */
const reason = 'Left by an earlier test'

/** Meera has one bill to pay, her oldest. What has been paid today is taken back, and so is every bill after that one. */
export async function oneBillToPay(resident: Person, accountant: Person): Promise<{ unitId: string }> {
  type Mine = { unitId: string; bills: { id: string; month: string; status: string }[]; payments: { id: string; status: string; paidOn: string }[]; claims: { id: string }[] }
  const mine = () => resident.read<Mine>('billing.myBills', {})
  const { unitId, payments, claims } = await mine()
  for (const { id: paymentId } of claims) await accountant.call('billing.decide', { paymentId, decision: 'reject', reason })
  for (const p of payments) if (p.status === 'confirmed' && p.paidOn >= istDay()) await accountant.call('billing.cancelPayment', { paymentId: p.id, reason })
  const [, ...later] = (await mine()).bills.filter((b) => b.status !== 'void' && b.status !== 'paid').sort((x, y) => x.month.localeCompare(y.month))
  for (const { id: invoiceId } of later) await accountant.call('billing.voidInvoice', { invoiceId, reason })
  return { unitId }
}

/** The flat has not used its one evening in the hall. */
export async function hallIsFree(resident: Person): Promise<void> {
  const { upcoming } = await resident.read<{ upcoming: { id: string; amenity: string }[] }>('amenities.mine')
  for (const b of upcoming) if (b.amenity === 'Party hall') await resident.call('amenities.cancel', { bookingId: b.id })
}
