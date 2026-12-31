import { expect, fresh, newPhone, test } from './people'

test('head office opens a society, its admin comes in by the link and brings in the first family', async ({ as, stranger }) => {
  const hq = await as('hq')
  const street = hq.page
  const name = `Parijat Court ${fresh()}`
  await hq.open('/hq')

  await street.getByRole('link', { name: 'New society' }).click()
  await street.getByLabel('Name').fill(name)
  await street.getByRole('radio', { name: /^Champa/ }).click()
  await street.getByLabel('City').fill('Udaipur')
  await street.getByLabel('State').selectOption('Rajasthan')
  await street.getByRole('button', { name: 'Now the towers' }).click()
  await street.getByLabel('Floors', { exact: true }).fill('3')
  await street.getByLabel('Flats on a floor', { exact: true }).fill('2')
  await street.getByLabel('Area of a flat').fill('1250')
  await street.getByRole('button', { name: 'Another like A' }).click()
  await street.getByRole('button', { name: 'Now the admin' }).click()
  await street.getByLabel('Mobile number').fill(newPhone())
  await street.getByLabel('Name', { exact: true }).fill('Lavanya Pillai')
  await street.getByRole('button', { name: 'Check it all' }).click()
  await street.getByRole('button', { name: `Create ${name}` }).click()
  await expect(street.getByRole('heading', { name: `${name} is on the map` })).toBeVisible()
  await expect(street.getByText('12 flats in 2 towers, all numbered.')).toBeVisible()
  const link = await street.getByText(/\/join\/\w+$/).innerText()

  // The link knows who it is for, and leads to a list of what is still to do.
  const lavanya = await stranger('desk')
  const admin = lavanya.page
  await admin.goto(link)
  await expect(admin.getByText('Lavanya Pillai')).toBeVisible()
  await admin.getByRole('button', { name: 'Yes, that is me' }).click()
  await expect(admin.getByRole('heading', { name: `8 things left before ${name} can open` })).toBeVisible()

  await admin.getByRole('link', { name: /^Families/ }).click()
  const rows = [['Flat', 'Name', 'Mobile', 'Owner, tenant or family'], ['A-101', 'Devika Menon', newPhone(), 'Owner'], ['C-101', 'Joseph Mathew', newPhone(), 'Tenant']]
  await admin.getByLabel('Paste the cells here').fill(rows.map((r) => r.join('\t')).join('\n'))
  await expect(admin.getByRole('row', { name: /Joseph Mathew .*There is no flat C-101/ })).toBeVisible()
  await admin.getByRole('button', { name: 'Add 1 person' }).click()
  await expect(admin.getByRole('heading', { name: '1 person added to 1 flat' })).toBeVisible()
  await admin.getByRole('link', { name: 'Overview' }).click()
  await expect(admin.getByRole('heading', { name: `7 things left before ${name} can open` })).toBeVisible()

  await street.getByRole('button', { name: 'See it on the street' }).click()
  const card = street.getByRole('article', { name })
  await expect(card.getByRole('link', { name: 'Call Lavanya Pillai' })).toBeVisible()
  await expect(card.getByText('1 of 12 flats lived in.')).toBeVisible()

  // Whoever finds the link later gets nowhere with it.
  const late = await stranger()
  await late.page.goto(link)
  await expect(late.page.getByText('This link has been used')).toBeVisible()
})
