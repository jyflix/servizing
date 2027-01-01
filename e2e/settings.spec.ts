import { expect, test } from './people'

test('what the admin has typed is still there when the tablet is turned, and leaving it unsaved asks first', async ({ as }) => {
  const { page, open } = await as('admin')
  await page.setViewportSize({ width: 1180, height: 820 })
  await open('/admin/settings')
  const hours = page.getByLabel('When somebody answers it')
  const before = await hours.inputValue()
  const typed = `${before}, not on Sundays`
  // Key by key and without a click before it, so that the first one counts too.
  await hours.focus()
  await page.keyboard.press('End')
  await page.keyboard.type(', not on Sundays')
  await expect(hours).toHaveValue(typed)
  // Upright there is no room for the list beside the form.
  const list = page.getByRole('navigation', { name: 'Settings' })
  await page.setViewportSize({ width: 820, height: 1180 })
  await expect(page.getByRole('heading', { level: 1, name: 'Phone numbers' })).toBeVisible()
  await expect(list).toBeHidden()
  await expect(hours).toHaveValue(typed)
  await page.setViewportSize({ width: 1180, height: 820 })
  await expect(list).toBeVisible()
  await expect(hours).toHaveValue(typed)

  await list.getByRole('button', { name: /^The gate/ }).click()
  const ask = page.getByRole('dialog', { name: 'Leave without saving?' })
  await ask.getByRole('button', { name: 'Go back' }).click()
  await expect(hours).toHaveValue(typed)
  await list.getByRole('button', { name: /^The gate/ }).click()
  await ask.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByRole('heading', { name: 'The gate' })).toBeVisible()
  await list.getByRole('button', { name: /^Phone numbers/ }).click()
  await expect(hours).toHaveValue(before)
})
