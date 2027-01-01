import { expect, ringFlat, test } from './people'

const FLAT = 'B-904'

test('a delivery rings the flat, the resident says yes, and the barrier opens', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  await ringFlat(guard.page, FLAT, 'Swiggy')

  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  await expect(ring).toContainText('Swiggy')
  await expect(ring).toContainText(FLAT)
  await expect(guard.page.getByText('is looking at it').first()).toBeVisible()
  await ring.getByRole('button', { name: 'Let in' }).click()

  const verdict = guard.page.getByRole('dialog', { name: 'Let in' })
  await expect(verdict).toContainText('answered')
  await verdict.getByRole('button', { name: 'Open the gate' }).click()
  await expect(verdict).toBeHidden()
  await expect(ring).toBeHidden()
  await guard.open('/guard/inside')
  await expect(guard.page.locator('main')).toContainText('Swiggy')
  await resident.open('/resident/gate')
  await expect(resident.page.locator('main')).toContainText('Swiggy')
})

test('a refusal cannot be missed at the gate, whatever page is open by then', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  await ringFlat(guard.page, FLAT, 'Blinkit')
  // Meanwhile the guard looks for somebody's parcel.
  await guard.page.getByRole('link', { name: 'Parcels' }).click()
  await expect(guard.page.getByRole('heading', { level: 1, name: 'Parcels' })).toBeVisible()
  await resident.page.getByRole('dialog', { name: 'Someone is at the gate' }).getByRole('button', { name: 'No', exact: true }).click()
  const verdict = guard.page.getByRole('dialog', { name: 'Do not let in' })
  await expect(verdict).toBeVisible()
  // The Back gesture of a phone asks the same as Escape. A browser lets a page say no to it only so many times.
  for (let i = 0; i < 4; i++) {
    await guard.page.keyboard.press('Escape')
    await expect(verdict).toBeVisible()
  }
  await verdict.getByRole('button', { name: 'I have sent them back' }).click()
  await expect(verdict).toBeHidden()
  // Nor does it stand in the list any more.
  await guard.page.getByRole('link', { name: 'Gate' }).click()
  await expect(guard.page.getByRole('button', { name: 'Delivery', exact: true })).toBeVisible()
  await expect(guard.page.getByText('Blinkit')).toBeHidden()
})

test('a guest with a pass walks in with six digits, and the pass is then used up', async ({ as }) => {
  const resident = await as('resident')
  await resident.open('/resident')
  await resident.page.getByRole('button', { name: 'Invite', exact: true }).click()
  const invite = resident.page.getByRole('dialog')
  await invite.getByLabel('Their name').fill('Rohan Bhatia')
  await invite.getByRole('button', { name: 'Make the pass' }).click()
  await expect(invite).toContainText('Rohan Bhatia')
  const code = (await resident.read<{ name: string; code: string }[]>('gate.passes')).find((p) => p.name === 'Rohan Bhatia')!.code

  const guard = await as('guard')
  await guard.open('/guard')
  const enter = async () => {
    await guard.page.getByRole('button', { name: 'Pass code' }).click()
    for (const digit of code) await guard.page.getByRole('dialog').getByRole('button', { name: digit, exact: true }).click()
  }
  await enter()
  const box = guard.page.getByRole('dialog')
  await expect(box).toContainText('Rohan Bhatia')
  await box.getByRole('button', { name: /^Let in/ }).click()
  await expect(box).toBeHidden()
  await enter()
  await expect(guard.page.getByRole('dialog')).toContainText(/already|used/i)
})
