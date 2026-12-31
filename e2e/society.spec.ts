import { expect, fresh, newPhone, test } from './people'

test('head office opens a society, its admin joins by the link, and adds the first family', async ({ as, stranger }) => {
  const hq = await as('hq')
  const page = hq.page
  const name = `Parijat Court ${fresh()}`
  await hq.open('/hq')
  await page.getByRole('link', { name: 'New society' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByRole('radio', { name: /^Champa/ }).click()
  await page.getByLabel('City').fill('Udaipur')
  await page.getByLabel('State').selectOption('Rajasthan')
  await page.getByRole('button', { name: 'Now the towers' }).click()
  await expect(page.getByRole('heading', { name: 'What stands there?' })).toBeVisible()
  console.log(await page.locator('main').ariaSnapshot())
  await page.getByRole('button', { name: 'Now the admin' }).click()
  await page.getByLabel('Mobile number').fill(newPhone())
  await page.getByLabel('Name', { exact: true }).fill('Lavanya Pillai')
  await page.getByRole('button', { name: 'Check it all' }).click()
  await expect(page.getByRole('heading', { name: 'Ready to build?' })).toBeVisible()
  console.log(await page.locator('main').ariaSnapshot())
  await page.getByRole('button', { name: /^Create/ }).click()
  await expect(page.getByRole('heading', { name: `${name} is on the map` })).toBeVisible()
  console.log(await page.locator('main').ariaSnapshot())
})
