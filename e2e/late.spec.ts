import { addPhoto, closeAll, expect, movesIn, press, ringFlat, test, type Person } from './people'

/*
 * On a slow line the answer to a tap can take half a minute, and whoever tapped has gone on to something else by then. It says what has become
 * of it, and takes nobody away from what they have opened since. Least of all from the SOS button.
 */

const called = (p: Person) => expect(p.page.getByRole('heading', { name: 'Help has been called' })).toBeVisible({ timeout: 12_000 })

test('a guard who has rung a flat and then needs help is not taken away from the SOS button', async ({ as }) => {
  const guard = await as('guard')
  await closeAll(guard)
  await guard.open('/guard')
  const arrive = await guard.holdAnswer('gate.askFlat')
  await ringFlat(guard.page, 'B-904', 'Zomato')
  await guard.page.getByRole('button', { name: 'More', exact: true }).click()
  await guard.page.getByRole('link', { name: 'SOS', exact: true }).click()
  // No thumb is as fast as this: the menu is still sliding away.
  await expect(guard.page.getByRole('dialog', { name: 'More' })).toBeHidden()
  await press(guard.page)
  await arrive()
  await expect(guard.page.getByText('B-904: the bell is ringing')).toBeVisible()
  await expect(guard.page).toHaveURL(/\/guard\/sos$/)
  await called(guard)
  await closeAll(guard)
  const { waiting } = await guard.read<{ waiting: { id: string; unit: string; company: string; status: string }[] }>('gate.board')
  for (const v of waiting.filter((x) => x.unit === 'B-904' && x.company === 'Zomato' && x.status !== 'denied')) await guard.call('gate.cancel', { visitId: v.id })
})

test('a resident who has sent a complaint about a leak and then calls for help is not taken to the complaint', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  await closeAll(guard)
  await resident.open('/resident/complaints')
  const mine = resident.page
  await mine.getByRole('link', { name: 'Report a problem' }).click()
  await mine.getByRole('button', { name: 'Inside my flat' }).click()
  await mine.getByRole('button', { name: 'Plumbing' }).click()
  await mine.getByRole('button', { name: /^Leaking tap or pipe/ }).click()
  await addPhoto(mine, 'Add a photo')
  const arrive = await resident.holdAnswer('tickets.raise')
  await mine.getByRole('button', { name: 'Send', exact: true }).click()
  await mine.getByRole('link', { name: 'Home' }).click()
  await mine.getByRole('button', { name: 'SOS' }).click()
  await press(mine)
  await arrive()
  const said = mine.getByText(/^Complaint #\d+ has been sent\.$/)
  await expect(said).toBeVisible()
  await expect(mine).toHaveURL(/\/resident\/sos$/)
  const number = (await said.innerText()).replace(/\D/g, '')
  await called(resident)
  await closeAll(guard)
  const { items } = await resident.read<{ items: { id: string; number: number }[] }>('tickets.mine', {})
  await resident.call('tickets.act', { ticketId: items.find((x) => x.number === Number(number))!.id, action: 'cancel' })
})

test('the form for the next parcel stays open when the answer about the one before comes', async ({ as }) => {
  const guard = await as('guard')
  await guard.open('/guard/parcels')
  const form = guard.page.getByRole('dialog', { name: 'Keep a parcel' })
  const fill = async (company: string, flat: string) => {
    await guard.page.getByRole('button', { name: 'Keep a parcel' }).click()
    await form.getByRole('button', { name: company, exact: true }).click()
    await form.getByRole('tab', { name: flat.split('-')[0]!, exact: true }).click()
    await form.getByRole('button', { name: new RegExp(`^${flat},`) }).click()
  }
  const arrive = await guard.holdAnswer('gate.keepParcel')
  await fill('Amazon', 'B-904')
  await form.getByRole('button', { name: 'Keep for B-904' }).click()
  await form.getByRole('button', { name: 'Close' }).click()
  await expect(form).toBeHidden()
  await fill('Flipkart', 'A-101')
  await arrive()
  await expect(guard.page.getByText('Kept. B-904 has been told.')).toBeVisible()
  await form.getByRole('button', { name: 'Keep for A-101' }).click()
  await expect(guard.page.getByText('Kept. A-101 has been told.')).toBeVisible()
  await expect(form).toBeHidden()
})

test('a role that is changed in another window waits until the call for help is out', async ({ as }) => {
  const admin = await as('admin')
  const desk = await as('helpdesk')
  const guard = await as('guard')
  await closeAll(guard)
  const { home, leave } = await movesIn(admin, desk)
  await desk.open('/desk/sos')
  await press(desk.page)
  await desk.call('me.switchTo', { membershipId: home })
  await called(desk)
  // The same button, in the other role.
  await expect(desk.page).toHaveURL(/\/resident\/sos$/)
  await called(desk)
  await closeAll(guard)
  await leave()
})
