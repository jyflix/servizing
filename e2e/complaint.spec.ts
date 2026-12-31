import type { Page } from '@playwright/test'
import { addPhoto, expect, follow, slide, test } from './people'

/** Gives the open complaint to the plumber. Who is named first depends on the hour and on who is on duty. */
async function giveToRamesh(page: Page) {
  await page.getByRole('button', { name: /more people$/ }).click()
  await page.getByRole('button', { name: /^Give it to Ramesh Kumar\./ }).click()
  await expect(page.getByRole('heading', { name: 'Ramesh has this' })).toBeVisible()
}

/** From the new job on the crew's first page to the question for the family's code. */
async function doTheWork(page: Page, did: string) {
  await page.getByRole('button', { name: /^New job B-904/ }).click()
  await slide(page, 'Slide when you set off')
  await slide(page, 'Slide to start work')
  await page.getByRole('button', { name: 'Work is done' }).click()
  await addPhoto(page, 'Take a photo')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: did }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
}

/** The four digits that only the family can see. */
async function closingCode(page: Page): Promise<string> {
  return (await page.getByRole('region', { name: 'Closing code' }).getByText(/^\d \d \d \d$/).innerText()).replaceAll(' ', '')
}
async function enter(page: Page, code: string) {
  for (const digit of code) await page.getByRole('dialog').getByRole('button', { name: digit, exact: true }).click()
}

test('a complaint goes from a photo to the rating, and once back to the office because it was not fixed', async ({ as }) => {
  const resident = await as('resident')
  const supervisor = await as('supervisor')
  const plumber = await as('crew')
  const [mine, office, crew] = [resident.page, supervisor.page, plumber.page]
  await supervisor.open('/supervisor')
  await plumber.open('/crew')
  await resident.open('/resident/complaints')

  await mine.getByRole('link', { name: 'Report a problem' }).click()
  await mine.getByRole('button', { name: 'Inside my flat' }).click()
  await mine.getByRole('button', { name: 'Plumbing' }).click()
  await mine.getByRole('button', { name: /^Leaking tap or pipe/ }).click()
  await addPhoto(mine, 'Add a photo')
  await mine.getByLabel('A few words').fill('It is the tap in the guest bathroom.')
  await mine.getByRole('button', { name: 'Send', exact: true }).click()
  const heading = mine.getByRole('heading', { name: /^Complaint #\d+$/ })
  await expect(heading).toBeVisible()
  const number = (await heading.innerText()).replace(/\D/g, '')
  await expect(mine.getByRole('heading', { name: 'Finding someone' })).toBeVisible()

  await office.getByRole('button', { name: `#${number}, B-904, Leaking tap or pipe, Waiting to be assigned` }).click()
  await giveToRamesh(office)
  await expect(mine.getByRole('heading', { name: 'Ramesh has this' })).toBeVisible()
  const oldCode = await closingCode(mine)

  await doTheWork(crew, 'Tightened the joint')
  await crew.getByRole('button', { name: 'Nobody at home, finish without it' }).click()
  await crew.getByRole('button', { name: 'Back to my jobs' }).click()
  await expect(crew.getByRole('button', { name: /finished today$/ })).toBeVisible()

  // Only the family can say that it is done, and they say it is not.
  await expect(mine.getByRole('heading', { name: 'Is it fixed?' })).toBeVisible()
  await expect(mine.getByText('Ramesh: Tightened the joint')).toBeVisible()
  await mine.getByRole('button', { name: 'Not yet' }).click()
  await mine.getByLabel('Tell us in a line').fill('It still drips at night.')
  await mine.getByRole('button', { name: 'Send it back' }).click()
  await expect(mine.getByRole('heading', { name: 'Opened again' })).toBeVisible()
  await expect(heading).toHaveText(`Complaint #${number}`)

  await office.getByRole('button', { name: 'Back', exact: true }).click()
  await follow(office, new RegExp(`^Reopened: Leaking tap or pipe.*#${number}\\.`))
  await expect(office.getByText('It still drips at night.')).toBeVisible()
  await giveToRamesh(office)
  await expect(mine.getByRole('heading', { name: 'Ramesh has this' })).toBeVisible()

  await doTheWork(crew, 'Changed the washer')
  // The crew may have heard the first code. It does not work a second time.
  await enter(crew, oldCode)
  await expect(crew.getByRole('alert')).toHaveText('That code is not right. Ask them to read it out again.')
  await plumber.refused()
  await enter(crew, await closingCode(mine))
  await expect(crew.getByText('Signed by the resident')).toBeVisible()

  await expect(mine.getByText('Ramesh fixed it')).toBeVisible()
  await mine.getByRole('radio', { name: '5 / 5' }).click()
  await mine.getByRole('button', { name: 'Quick work' }).click()
  await mine.getByRole('button', { name: 'Send stars and card' }).click()
  await expect(mine.getByText('Your card is with Ramesh')).toBeVisible()
  await expect(mine.getByRole('img', { name: '5 of 5 stars' })).toBeVisible()
})

test('the office sees who was told that a complaint is late, and the admin hears at once what has become an emergency', async ({ as }) => {
  const helpdesk = await as('helpdesk')
  const admin = await as('admin')
  await admin.open('/admin')
  await helpdesk.open('/desk/complaints')
  const desk = helpdesk.page

  // One complaint in the sample society is always past its promise.
  await desk.getByRole('button', { name: /^#\d+, C-803, Damp patch on the bedroom ceiling/ }).click()
  const late = desk.getByRole('complementary', { name: 'Complaint' })
  await expect(late.getByText(/^Late by /)).toBeVisible()
  await expect(late.getByText(/^Society admin was told /)).toBeVisible()
  await expect(late.getByText('Society admin told: it is past its deadline')).toBeVisible()

  // Somebody rings the office.
  await desk.getByRole('link', { name: 'New complaint' }).click()
  await desk.getByRole('searchbox', { name: 'Flat, name or phone' }).fill('D-204')
  await desk.getByRole('button', { name: /^D-204/ }).click()
  await desk.getByRole('searchbox', { name: /^Tap, fan/ }).fill('blocked')
  await desk.getByRole('button', { name: /^Drain or toilet blocked/ }).click()
  await desk.getByRole('button', { name: 'Send and print the slip' }).click()
  await expect(desk.getByText(/took this over the phone$/)).toBeVisible()
  const number = (await desk.getByRole('heading', { name: /^Complaint #\d+$/ }).innerText()).replace(/\D/g, '')

  await desk.getByRole('button', { name: /^Priority High/ }).click()
  await desk.getByRole('radio', { name: /^Emergency/ }).click()
  await desk.getByRole('button', { name: 'Change it' }).click()
  await expect(desk.getByRole('button', { name: /^Priority Emergency/ })).toBeVisible()
  await follow(admin.page, `Now an emergency: #${number}`)
  await expect(admin.page.getByRole('heading', { name: `Complaint #${number}` })).toBeVisible()
  await expect(admin.page.getByRole('heading', { name: 'Drain or toilet blocked' })).toBeVisible()
})
