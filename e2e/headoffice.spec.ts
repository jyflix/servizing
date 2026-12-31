import { expect, fresh, test } from './people'

test('head office goes into a society, what it does there stays there, and it comes out again', async ({ as }) => {
  const hq = await as('hq')
  const resident = await as('resident')
  const page = hq.page
  await resident.open('/resident/society/notices')
  await hq.open('/hq')
  const out = page.getByRole('button', { name: /^All societies/ })
  const board = page.getByRole('link', { name: 'Notices' })

  await page.getByRole('button', { name: /^Gulmohar Greens, Jaipur/ }).click()
  await page.getByRole('article', { name: 'Gulmohar Greens' }).getByRole('link', { name: 'Go inside' }).click()
  await expect(out).toContainText('You are in Gulmohar Greens')
  const title = `Visit from head office ${fresh()}`
  await board.click()
  await page.getByRole('button', { name: 'Write a notice' }).click()
  await page.getByLabel('Title').fill(title)
  await page.getByRole('textbox', { name: 'The notice' }).fill('We are here on Tuesday from ten. Come and tell us how it is going.')
  await page.getByRole('button', { name: 'Publish for residents' }).click()
  await page.getByRole('dialog', { name: 'Publish it now?' }).getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByRole('heading', { name: title }).first()).toBeVisible()
  await expect(resident.page.getByRole('link', { name: new RegExp(title) })).toBeVisible()
  await out.click()

  // What needs a decision leads straight to the place, and the count is the same on both sides of the door.
  const late = page.getByRole('region', { name: 'Needs a decision' }).getByRole('link', { name: /Palash Enclave has \d+ complaints past their deadline/ })
  const count = /has (\d+) complaints/.exec(await late.innerText())![1]
  await late.click()
  await expect(out).toContainText('You are in Palash Enclave')
  await expect(page.getByText(`${count} complaints`, { exact: true })).toBeVisible()
  await board.click()
  await expect(page.getByRole('table')).toBeVisible()
  await expect(page.getByText(title)).toBeHidden()
  await out.click()
  await expect(page.getByRole('heading', { name: 'Side by side' })).toBeVisible()
})
