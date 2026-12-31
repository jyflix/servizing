import { addPhoto, expect, fresh, test } from './people'

test('a cook gets a card at the gate, the flat adds her by its code, and sees her come and go', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  const [gate, phone] = [guard.page, resident.page]
  const name = `Kamala ${fresh()}`
  await guard.open('/guard/helpers')
  await resident.open('/resident/helpers')

  await gate.getByRole('button', { name: 'New', exact: true }).click()
  const form = gate.getByRole('dialog', { name: 'Register a helper' })
  await addPhoto(gate, 'Take a photo of their face')
  await form.getByLabel('Full name').fill(name)
  await form.getByRole('button', { name: 'Cook' }).click()
  await form.getByRole('button', { name: 'Make the card' }).click()
  const card = gate.getByRole('dialog', { name: 'The card for Kamala' })
  const code = (await card.getByText(/^\d{3} \d{3}$/).innerText()).replace(' ', '')
  await card.getByRole('button', { name: 'Done' }).click()

  await phone.getByRole('button', { name: /^Add a helper/ }).click()
  await phone.getByLabel('Code on their card').fill(code)
  await phone.getByRole('button', { name: 'Add to my list' }).click()
  await phone.getByRole('dialog', { name: 'On your list' }).getByRole('button', { name: 'Done' }).click()
  const hers = phone.getByRole('article').filter({ hasText: name })
  await expect(hers).toContainText('Not in yet today')

  // Six digits, a look at the face, one tap.
  for (const digit of code) await gate.getByRole('button', { name: digit, exact: true }).click()
  const counter = gate.getByRole('article', { name })
  await expect(counter).toContainText('B-904')
  await counter.getByRole('button', { name: 'Let in' }).click()
  await expect(gate.getByText('is in', { exact: true })).toBeVisible()
  await expect(hers).toContainText(/In since \d/)

  await gate.getByRole('tab', { name: /^Inside/ }).click()
  await gate.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Out', exact: true }).click()
  await expect(hers).toContainText(/Left at \d/)
})
