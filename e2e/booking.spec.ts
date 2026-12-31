import { expect, test } from './people'

test('the hall is asked for, confirmed by the office and put on the next bill, and comes off it when it is cancelled', async ({ as }) => {
  const resident = await as('resident')
  const helpdesk = await as('helpdesk')
  const [phone, desk] = [resident.page, helpdesk.page]
  // A flat may have the hall once a week, so whatever an earlier try has left behind goes first.
  const { upcoming } = await resident.read<{ upcoming: { id: string; amenity: string }[] }>('amenities.mine')
  for (const b of upcoming) if (b.amenity === 'Party hall') await resident.call('amenities.cancel', { bookingId: b.id })
  await helpdesk.open('/desk/bookings')
  await resident.open('/resident/society/bookings')

  await phone.getByRole('link', { name: /Party hall/ }).click()
  // Some days ahead, because today may be nearly over.
  await phone.getByRole('radiogroup', { name: 'Day' }).getByRole('radio').nth(5).click()
  await phone.getByRole('button', { name: /, Free$/ }).first().click()
  await phone.getByRole('button', { name: 'Next' }).click()
  await phone.getByRole('button', { name: '40', exact: true }).click()
  await phone.getByLabel('What is it for?').fill('My father turns seventy')
  await phone.getByRole('button', { name: 'Ask the office' }).click()
  await expect(phone.getByRole('dialog', { name: 'Your request' })).toContainText('Asked for')
  await phone.getByRole('button', { name: 'Done' }).click()
  const ticket = phone.getByRole('button', { name: /^Party hall B-904/ })
  await expect(ticket).toContainText('Waiting for the office')

  await desk.getByRole('listitem').filter({ hasText: 'My father turns seventy' }).getByRole('button', { name: 'Confirm' }).click()
  await expect(ticket).not.toContainText('Waiting for the office')
  await phone.getByRole('link', { name: 'Bills' }).click()
  const charge = phone.getByRole('listitem').filter({ hasText: /^Party hall, / })
  await expect(charge).toContainText('₹2,500')

  await phone.goBack()
  await ticket.click()
  await phone.getByRole('dialog', { name: 'Your booking' }).getByRole('button', { name: 'Cancel it' }).click()
  const sure = phone.getByRole('dialog', { name: 'Cancel Party hall?' })
  await expect(sure).toContainText('The ₹2,500 comes off your next bill.')
  await sure.getByRole('button', { name: 'Cancel it' }).click()
  await expect(ticket).toBeHidden()
  await phone.getByRole('link', { name: 'Bills' }).click()
  await expect(phone.getByRole('heading', { name: 'Coming on the next bill' })).toBeVisible()
  await expect(charge).toBeHidden()
})
