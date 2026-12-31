import { expect, settled, test } from './people'

test('whoever signs out has signed out in every tab of that browser', async ({ as }) => {
  const resident = await as('resident', 'desk')
  const { page, context } = resident
  const other = await context.newPage()
  await other.goto('/resident/bills')
  await settled(other)
  await expect(other.getByRole('main')).toContainText('₹')
  await resident.open('/resident')

  await page.getByRole('button', { name: 'Your account' }).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByLabel('Mobile number')).toBeVisible()
  // The page was still asking for things as it closed, and nobody was signed in any more.
  await resident.refused('all')
  // Nobody has touched the other tab, and it no longer shows what the family owes.
  await expect(other.getByRole('heading', { name: 'One society, everyone in it' })).toBeVisible()
  await expect(other.getByText('₹')).toBeHidden()
})
