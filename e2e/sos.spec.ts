import type { Page } from '@playwright/test'
import { expect, test } from './people'

const button = (page: Page) => page.getByRole('button', { name: 'Press and hold to call for help' })
const alarm = (page: Page) => page.getByRole('dialog', { name: 'SOS' })
/** Holds the button until the seconds begin to run. */
async function press(page: Page): Promise<void> {
  await expect(button(page)).toBeVisible()
  const box = (await button(page).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect(page.getByText('Calling for help in')).toBeVisible()
  await page.mouse.up()
}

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

test('an SOS whose answer gets lost is one alarm, stays taken back, and the next one is heard again', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  // No page is so much about SOS that one could stay silent on it.
  await guard.open('/guard/sos')
  await resident.open('/resident/sos')
  const lost = await resident.loseAnswer('care.raiseSos')
  await press(resident.page)
  await lost()
  await expect(alarm(guard.page)).toBeVisible()
  await expect(resident.page.getByRole('heading', { name: 'Help has been called' })).toBeVisible({ timeout: 12_000 })
  await resident.page.getByRole('button', { name: /It was a mistake/ }).click()
  await expect(alarm(guard.page)).toBeHidden()
  await expect(button(resident.page)).toBeVisible()

  // The phone was still trying a moment ago. It does not go on with something that is over.
  await resident.page.waitForTimeout(6500)
  await expect(button(resident.page)).toBeVisible()
  expect((await guard.read<{ alerts: unknown[] }>('care.active')).alerts).toHaveLength(0)
  // And this is another emergency, not the first one once more.
  await press(resident.page)
  await expect(alarm(guard.page)).toBeVisible({ timeout: 12_000 })
  // Taken back, and with the answer the line goes dead. The page must not go on saying that somebody is on the way.
  await resident.page.route(/care\.mySos/, (route) => route.abort('connectionfailed'))
  await resident.page.getByRole('button', { name: /It was a mistake/ }).click()
  await expect(alarm(guard.page)).toBeHidden()
  await expect(button(resident.page)).toBeVisible()
  await resident.page.unroute(/care\.mySos/)
  expect(resident.trouble.splice(0).filter((t) => !/ERR_CONNECTION_FAILED/.test(t))).toEqual([])
})

test('an SOS without a signal says that nobody knows, on every page, and goes out by itself when the signal is back', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  await guard.open('/guard')
  await resident.open('/resident/sos')
  await resident.signal(false)
  await press(resident.page)
  await expect(resident.page.getByRole('heading', { name: 'Nobody has been told yet' })).toBeVisible({ timeout: 14_000 })
  await resident.page.getByRole('link', { name: 'Home' }).click()
  const strip = resident.page.getByRole('link', { name: /SOS: nobody has been told yet/ })
  await expect(strip).toBeVisible()
  await resident.signal(true)
  await expect(alarm(guard.page)).toBeVisible({ timeout: 12_000 })
  await expect(alarm(guard.page)).toContainText('B-904')
  await expect(strip).toBeHidden()
  await resident.open('/resident/sos')
  await resident.page.getByRole('button', { name: /It was a mistake/ }).click()
  await expect(alarm(guard.page)).toBeHidden()

  // Wanted no more before it got out, it never goes out.
  await resident.signal(false)
  await press(resident.page)
  await expect(resident.page.getByRole('heading', { name: 'Nobody has been told yet' })).toBeVisible({ timeout: 14_000 })
  await resident.page.getByRole('button', { name: 'I am safe now' }).click()
  await resident.signal(true)
  await expect(button(resident.page)).toBeVisible()
  await resident.page.waitForTimeout(6500)
  await expect(button(resident.page)).toBeVisible()
  expect((await guard.read<{ alerts: unknown[] }>('care.active')).alerts).toHaveLength(0)
})

test('an SOS outlives the page: loaded again without a signal it says so, has the numbers, and still goes out', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  await guard.open('/guard')
  await resident.open('/resident/sos')
  // From the second visit on, the app opens without a signal.
  await resident.page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await resident.open('/resident/sos')
  await resident.signal(false)
  await press(resident.page)
  const nobody = resident.page.getByRole('heading', { name: 'Nobody has been told yet' })
  await expect(nobody).toBeVisible({ timeout: 14_000 })
  await resident.page.reload()
  await expect(nobody).toBeVisible()
  await expect(resident.page.getByRole('link', { name: /Main gate/ })).toHaveAttribute('href', /^tel:/)
  await expect(alarm(guard.page)).toBeHidden()
  await resident.signal(true)
  await expect(alarm(guard.page)).toContainText('B-904', { timeout: 14_000 })
  await expect(resident.page.getByRole('heading', { name: 'Help has been called' })).toBeVisible({ timeout: 14_000 })
  // It stands big on this page, so it is not said a second time above it.
  await expect(resident.page.getByText('SOS, nobody has answered')).toBeHidden()
  await resident.page.getByRole('button', { name: /It was a mistake/ }).click()
  await expect(alarm(guard.page)).toBeHidden()
  expect((await guard.read<{ alerts: unknown[] }>('care.active')).alerts).toHaveLength(0)
})
