import { addMonths, fmtMonth, istMonth } from '../shared/time'
import { expect, fresh, test } from './people'
import { oneBillToPay } from './scene'

test('next month\'s bills go out once, and a flat finds everything that was waiting on its own', async ({ as }) => {
  const accountant = await as('accountant')
  const resident = await as('resident')
  const [office, phone] = [accountant.page, resident.page]
  const month = addMonths(istMonth(), 1)
  const { unitId } = await oneBillToPay(resident, accountant)
  const extra = `Second gate card ${fresh()}`
  await accountant.call('billing.addCharge', { unitId, label: extra, amountPaise: 150_00 })
  await resident.open('/resident/bills')
  await expect(phone.getByText(extra)).toBeVisible()

  await accountant.open('/accounts/bills')
  await office.getByRole('button', { name: 'Send bills' }).click()
  await office.getByRole('button', { name: 'Next month' }).click()
  await expect(office.getByRole('heading', { name: fmtMonth(month) })).toBeVisible()
  await office.getByRole('button', { name: /^Send \d+ bills?$/ }).click()
  await office.getByRole('dialog').getByRole('button', { name: /^Send \d+ bills?$/ }).click()
  await expect(office.getByRole('link', { name: 'See the bills' })).toBeVisible()
  await office.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(office.getByText('Every flat has its bill')).toBeVisible()

  await phone.getByRole('link', { name: new RegExp(`Bill for ${fmtMonth(month)} Due`) }).click()
  await expect(phone.getByRole('heading', { name: fmtMonth(month) })).toBeVisible()
  await expect(phone.getByRole('row', { name: new RegExp(`^${extra}`) })).toContainText('₹150')
  await expect(phone.getByRole('link', { name: /^Pay ₹/ })).toBeVisible()
})
