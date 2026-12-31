import { expect, test } from './people'

test('an SOS sounds on every phone on duty, the first to answer is named, and it ends with what happened', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  const supervisor = await as('supervisor')
  await guard.open('/guard')
  await supervisor.open('/supervisor')
  await resident.open('/resident/sos')

  const hold = resident.page.getByRole('button', { name: 'Press and hold to call for help' })
  const box = (await hold.boundingBox())!
  await resident.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  // A tap is not enough: it must be meant.
  await resident.page.mouse.down()
  await resident.page.waitForTimeout(200)
  await resident.page.mouse.up()
  await expect(resident.page.getByText('Calling for help in')).toBeHidden()
  await resident.page.mouse.down()
  await expect(resident.page.getByText('Calling for help in')).toBeVisible()
  await resident.page.mouse.up()
  await resident.page.getByRole('radio', { name: 'Medical' }).click()
  await expect(resident.page.getByRole('heading', { name: 'Help has been called' })).toBeVisible({ timeout: 12_000 })

  const alarm = (page: typeof guard.page) => page.getByRole('dialog', { name: 'SOS' })
  await expect(alarm(guard.page)).toContainText('Medical')
  await expect(alarm(guard.page)).toContainText('B-904')
  await expect(alarm(supervisor.page)).toBeVisible()
  await alarm(guard.page).getByRole('button', { name: 'I am going' }).click()
  await expect(resident.page.getByRole('heading', { name: 'is coming' })).toBeVisible()
  await expect(alarm(supervisor.page)).toBeHidden()

  await guard.page.getByRole('button', { name: 'It is over' }).click()
  await guard.page.getByRole('button', { name: 'Person is safe' }).click()
  await guard.page.getByRole('button', { name: 'Close this alert' }).click()
  await expect(resident.page.getByRole('button', { name: 'Press and hold to call for help' })).toBeVisible()
  await expect(guard.page.getByRole('button', { name: 'It is over' })).toBeHidden()
})
