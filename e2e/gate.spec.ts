import type { Page } from '@playwright/test'
import { expect, test } from './people'

const FLAT = 'B-904'

/** The guard's way of choosing a flat: the tower, then its window. */
async function pickFlat(page: Page, label: string) {
  await page.getByRole('tab', { name: label.split('-')[0]!, exact: true }).click()
  await page.getByRole('button', { name: new RegExp(`^${label},`) }).click()
}
async function delivery(page: Page, company: string) {
  await page.getByRole('button', { name: 'Delivery' }).click()
  await page.getByRole('button', { name: company }).click()
  await pickFlat(page, FLAT)
  await page.getByRole('button', { name: `Ring ${FLAT}` }).click()
}

test('a delivery rings the flat, the resident says yes, and the barrier opens', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  await delivery(guard.page, 'Swiggy')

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

test('a refusal cannot be missed at the gate', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  await delivery(guard.page, 'Blinkit')
  await resident.page.getByRole('dialog', { name: 'Someone is at the gate' }).getByRole('button', { name: 'No', exact: true }).click()
  const verdict = guard.page.getByRole('dialog', { name: 'Do not let in' })
  await expect(verdict).toBeVisible()
  await guard.page.keyboard.press('Escape')
  await expect(verdict).toBeVisible()
  await verdict.getByRole('button', { name: 'I have sent them back' }).click()
  await expect(verdict).toBeHidden()
})

test('a guest with a pass walks in with six digits, and the pass is then used up', async ({ as }) => {
  const resident = await as('resident')
  await resident.open('/resident')
  await resident.page.getByRole('button', { name: 'Invite' }).click()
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
