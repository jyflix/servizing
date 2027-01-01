import { expect, newPhone, ringFlat, test } from './people'

test('a new family asks for its flat, is let in by the office, answers its first ring, and is gone when it has moved out', async ({ as, stranger }) => {
  const helpdesk = await as('helpdesk')
  const guard = await as('guard')
  const family = await stranger()
  const [desk, gate, phone] = [helpdesk.page, guard.page, family.page]
  // Any flat that is empty and that nobody else has asked for.
  const flats = await helpdesk.read<{ label: string; occupancy: string; primary: unknown }[]>('people.flats')
  const asked = (await helpdesk.read<{ items: { unit: string }[] }>('people.requests')).items.map((r) => r.unit)
  const flat = flats.findLast((f) => f.occupancy === 'vacant' && !f.primary && !asked.includes(f.label))!.label
  await helpdesk.open('/desk/requests')

  await phone.goto('/login')
  await phone.getByLabel('Mobile number').fill(newPhone())
  await phone.getByRole('button', { name: 'Send me a code' }).click()
  await phone.getByRole('button', { name: /Your code is \d{6}/ }).click()
  await phone.getByRole('searchbox', { name: 'Society name' }).fill('Gulmohar')
  await phone.getByRole('button', { name: /^Gulmohar Greens/ }).click()
  await phone.getByLabel('Flat number').fill(flat)
  await phone.getByLabel('Your name').fill('Ishita Rao')
  await phone.getByRole('radio', { name: 'Tenant' }).click()
  await phone.getByRole('button', { name: 'Ask to join' }).click()
  await expect(phone.getByRole('heading', { name: 'You are in the queue' })).toBeVisible()

  // Until the office agrees they can call for help and see to their own account, and nothing else. The signal may have gone since.
  await family.signal(false)
  await phone.getByRole('link', { name: 'SOS: call for help' }).click()
  await expect(phone.getByRole('button', { name: 'SOS: press and hold to call for help' })).toBeVisible()
  await family.signal(true)
  await phone.goBack()
  await phone.getByRole('button', { name: 'Your account' }).click()
  await expect(phone.getByRole('dialog').getByRole('button', { name: 'Sign out' })).toBeVisible()
  await phone.keyboard.press('Escape')

  // The office has it at once, and saying yes opens the app in the family's hand.
  const request = desk.getByRole('article', { name: `Ishita Rao, for ${flat}` })
  await request.getByRole('button', { name: 'Approve' }).click()
  await expect(request.getByText('Ishita is home')).toBeVisible()
  await expect(phone.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await expect(phone.getByRole('main')).toContainText(flat)

  await guard.open('/guard')
  await ringFlat(gate, flat, 'Zomato')
  await phone.getByRole('dialog', { name: 'Someone is at the gate' }).getByRole('button', { name: 'Let in' }).click()
  const answer = gate.getByRole('dialog', { name: 'Let in' })
  await expect(answer).toContainText('Ishita')
  await answer.getByRole('button', { name: 'Open the gate' }).click()

  await desk.getByRole('link', { name: 'Flats' }).click()
  await desk.getByRole('button', { name: `${flat}, Ishita Rao` }).click()
  await desk.getByRole('button', { name: 'Moving out', exact: true }).click()
  const leaving = desk.getByRole('dialog', { name: `Moving out of ${flat}` })
  await expect(leaving.getByRole('checkbox', { name: /^Ishita Rao/ })).toBeChecked()
  await leaving.getByRole('button', { name: `Record that ${flat} is empty` }).click()
  await expect(desk.getByRole('heading', { name: 'Nobody lives here' })).toBeVisible()

  // What was open in the family's hand closes, and the gate no longer finds anybody there.
  await expect(phone.getByRole('heading', { name: 'Where do you live?' })).toBeVisible()
  await gate.getByRole('button', { name: 'Delivery', exact: true }).click()
  await gate.getByRole('button', { name: 'Zomato' }).click()
  await gate.getByRole('tab', { name: flat.split('-')[0]!, exact: true }).click()
  await expect(gate.getByRole('button', { name: `${flat}, empty` })).toBeVisible()
})
