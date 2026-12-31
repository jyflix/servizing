import { expect, fresh, test } from './people'
import { oneBillToPay } from './scene'

test('a bill is paid by UPI, checked by accounts, and gets its stamp and its receipt', async ({ as }) => {
  const resident = await as('resident')
  const accountant = await as('accountant')
  const [phone, desk] = [resident.page, accountant.page]
  await oneBillToPay(resident, accountant)
  await accountant.open('/accounts/payments')
  await resident.open('/resident/bills')

  await phone.getByRole('button', { name: 'Pay', exact: true }).click()
  await phone.getByRole('button', { name: 'I have paid' }).click()
  const reference = `40000${fresh()}`
  await phone.getByLabel('UPI reference').fill(reference)
  await phone.getByRole('button', { name: 'Tell the office' }).click()
  await expect(phone.getByText('The office is checking your payment')).toBeVisible()

  const claim = desk.getByRole('button', { name: /^B-904 ₹[\d,]+ just now/ })
  await claim.click()
  const [amount] = /₹[\d,]+/.exec(await claim.innerText())!
  await expect(desk.getByRole('button', { name: `Copy ${reference}` })).toBeVisible()
  await desk.getByRole('button', { name: /^In the bank/ }).click()

  await expect(phone.getByText(`Vikram confirmed ${amount} just now.`)).toBeVisible()
  await phone.getByRole('button', { name: 'See the receipt' }).click()
  const receipt = phone.getByRole('dialog', { name: 'Receipt' })
  await expect(receipt.getByText('Paid', { exact: true })).toBeVisible()
  await expect(receipt).toContainText(amount)
  await expect(receipt).toContainText(/GUL-R\/\d\d-\d\d\/\d{5}/)
  await expect(receipt).toContainText('Confirmed by Vikram Joshi')
})

test('a cheque is taken at the desk, comes back from the bank, and the bill is open again', async ({ as }) => {
  const resident = await as('resident')
  const accountant = await as('accountant')
  const helpdesk = await as('helpdesk')
  const [phone, accounts, desk] = [resident.page, accountant.page, helpdesk.page]
  await oneBillToPay(resident, accountant)
  await resident.open('/resident/bills')
  await accountant.open('/accounts/payments')
  await helpdesk.open('/desk/take-payment')

  await desk.getByRole('combobox', { name: /^Find a flat/ }).fill('B-904')
  await desk.getByRole('option', { name: /^B-904/ }).click()
  await desk.getByRole('radio', { name: 'Cheque' }).click()
  const number = fresh()
  await desk.getByLabel('Cheque number').fill(number)
  const take = desk.getByRole('button', { name: /^Take ₹[\d,]+ by cheque$/ })
  const [amount] = /₹[\d,]+/.exec(await take.innerText())!
  await take.click()
  await expect(desk.getByRole('status').filter({ hasText: 'Received' })).toContainText(amount)
  await expect(phone.getByText(`Pooja confirmed ${amount} just now.`)).toBeVisible()

  await accounts.getByRole('row', { name: new RegExp(`B-904 .* Cheque ${number}`) }).click()
  await accounts.getByRole('button', { name: 'The cheque came back' }).click()
  const back = accounts.getByRole('dialog', { name: 'The cheque came back?' })
  await back.getByRole('button', { name: 'Not enough money in the account' }).click()
  await back.getByLabel(/^Bank charge to pass on/).fill('350')
  await back.getByRole('button', { name: 'Take it back' }).click()
  await expect(phone.getByText(`Your cheque for ${amount} came back`)).toBeVisible()
  await expect(phone.getByRole('button', { name: 'Pay', exact: true })).toBeVisible()
  await expect(phone.getByRole('listitem').filter({ hasText: `Bank charge for returned cheque ${number}` })).toContainText('₹350')
})
