import { expect, fresh, test } from './people'

test('a notice stays on the home page until it is confirmed, and the office sees who has', async ({ as }) => {
  const helpdesk = await as('helpdesk')
  const resident = await as('resident')
  const [desk, phone] = [helpdesk.page, resident.page]
  const title = `Tank cleaning ${fresh()}`
  await resident.open('/resident')

  await helpdesk.open('/desk/notices')
  await desk.getByRole('button', { name: 'Write a notice' }).click()
  await desk.getByLabel('Title').fill(title)
  await desk.getByRole('textbox', { name: 'The notice' }).fill('The taps will be dry from ten to twelve. Please store what you need.')
  await desk.getByRole('switch', { name: /^Ask people to confirm/ }).click()
  await desk.getByRole('button', { name: 'Publish for residents' }).click()
  await desk.getByRole('dialog', { name: 'Publish it now?' }).getByRole('button', { name: 'Publish' }).click()
  await expect(desk.getByText(/^0of \d+ have confirmed$/)).toBeVisible()

  const card = phone.getByRole('button', { name: `${title} Please confirm you have read this` })
  await card.click()
  await expect(phone.getByRole('heading', { name: title })).toBeVisible()
  await expect(phone.getByRole('button', { name: 'I have read this' })).toBeVisible()
  // Reading it is not confirming it.
  await phone.getByRole('link', { name: 'Home' }).click()
  await card.click()
  await phone.getByRole('button', { name: 'I have read this' }).click()
  await expect(phone.getByText('You confirmed this today. The office can see it.')).toBeVisible()
  await expect(desk.getByText(/^1of \d+ have confirmed$/)).toBeVisible()
  await desk.getByRole('tab', { name: /^Confirmed/ }).click()
  await expect(desk.getByRole('listitem').filter({ hasText: 'Confirmed just now' })).toContainText('B-904')
  await phone.getByRole('link', { name: 'Home' }).click()
  await expect(phone.getByRole('heading', { name: 'Notice board' })).toBeVisible()
  await expect(card).toBeHidden()
})

test('the admin asks every flat a question, one flat answers, changes its mind, and the count is there for both', async ({ as }) => {
  const admin = await as('admin')
  const resident = await as('resident')
  const [office, phone] = [admin.page, resident.page]
  const question = `Should the gym stay open till eleven? (${fresh()})`
  await resident.open('/resident/society/polls')

  await admin.open('/admin/polls')
  await office.getByRole('button', { name: 'Ask a question' }).click()
  await office.getByLabel('The question').fill(question)
  await office.getByRole('button', { name: 'Send it to the flats' }).click()
  await office.getByRole('dialog', { name: question }).getByRole('button', { name: 'Send it' }).click()
  const asked = office.getByRole('article', { name: question })
  await expect(asked).toContainText('0 flats have voted')

  const poll = phone.getByRole('article', { name: question })
  await expect(poll.getByText('Nobody has voted yet. Tap an answer to be the first.')).toBeVisible()
  await poll.getByRole('radio', { name: 'No' }).click()
  await expect(poll.getByRole('radio', { name: 'No 1 flat B-904 chose this 100%' })).toBeChecked()
  await expect(asked).toContainText('1 flat has voted, out of')
  await poll.getByRole('radio', { name: 'Yes' }).click()
  await expect(poll.getByRole('radio', { name: 'Yes 1 flat B-904 chose this 100%' })).toBeChecked()
  await expect(asked.getByRole('listitem').filter({ hasText: 'Yes' })).toContainText('100%')

  await asked.getByRole('button', { name: 'Close it now' }).click()
  await office.getByRole('dialog', { name: 'Close this poll now?' }).getByRole('button', { name: 'Close it' }).click()
  await expect(phone.getByRole('button', { name: `${question} Yes, with 100%` })).toBeVisible()
  await expect(poll).toBeHidden()
})
